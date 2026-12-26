import importlib.util
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).with_name("herdr-simbox.py")
SPEC = importlib.util.spec_from_file_location("herdr_simbox", SCRIPT)
simbox = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(simbox)


STUB = r'''#!/usr/bin/env python3
import fcntl, json, os, sys
from pathlib import Path
root = Path(os.environ["SIMBOX_HOME"])
root.mkdir(parents=True, exist_ok=True)
state, lock = root / "stub.json", root / "stub.lock"
a = sys.argv[1:]
log = os.environ.get("STUB_LOG")
if log:
    with open(log, "a") as f: f.write(json.dumps(a) + "\n")
with open(lock, "w") as l:
    fcntl.flock(l, fcntl.LOCK_EX)
    rows = json.loads(state.read_text()) if state.exists() else []
    if a == ["--version"]: print("simbox 0.1.1")
    elif a[:3] == ["native", "devices", "--json"]:
        print("{}" if os.environ.get("STUB_BAD_DEVICES") else json.dumps(rows))
    elif a[:2] == ["native", "create"]:
        name = a[2]; model = a[a.index("--model") + 1]
        row = {"name": name, "id": "id-" + name, "model": model, "state": "Created",
               "home": False, "responsive": True, "path": str(root / "devices" / name)}
        rows.append(row); state.write_text(json.dumps(rows))
        if os.environ.get("STUB_BAD_CREATE"):
            print(json.dumps({"ok": True, "name": "wrong", "model": model, "path": row["path"]}))
        elif os.environ.get("STUB_FAIL_CREATE_AFTER_WRITE"):
            sys.exit(7)
        else: print(json.dumps({"ok": True, "name": name, "model": model, "path": row["path"]}))
    elif a[:2] == ["native", "boot"]:
        rows[0]["state"] = "Booted"; rows[0]["home"] = True; state.write_text(json.dumps(rows))
        if os.environ.get("STUB_BOOT_SLEEP"): import time; time.sleep(2)
        if os.environ.get("STUB_BOOT_FAIL"): sys.exit(9)
        print(json.dumps({"ok": True}))
    elif a[:2] == ["native", "stop"]:
        rows[0]["state"] = "Stopped"; state.write_text(json.dumps(rows)); print(json.dumps({"ok": True}))
    else: sys.exit("unexpected argv: " + repr(a))
'''


class SimboxCliTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.binary = self.root / "simbox-stub"
        self.binary.write_text(STUB)
        self.binary.chmod(0o755)
        self.home = self.root / "herdr-data"
        self.log = self.root / "commands.jsonl"

    def tearDown(self):
        self.temp.cleanup()

    def cli(self, *args, extra_env=None):
        env = {**os.environ, "SIMBOX_HOME": "/pilot/data", "STUB_LOG": str(self.log), **(extra_env or {})}
        return subprocess.run([sys.executable, str(SCRIPT), "--binary", str(self.binary),
                               "--home", str(self.home), *args], capture_output=True,
                              text=True, timeout=15, env=env)

    def commands(self):
        return [json.loads(line) for line in self.log.read_text().splitlines()] if self.log.exists() else []

    def test_start_stop_owned_and_home_state_is_not_identity(self):
        started = self.cli("start", "--confirm")
        self.assertEqual(started.returncode, 0, started.stderr)
        device = json.loads(started.stdout)["device"]
        records = simbox.owned(self.home)
        record = records[device["name"]]
        self.assertEqual((record["id"], record["path"], record["status"]),
                         (device["id"], device["path"], "started"))
        # `home` is a changing SpringBoard state flag, not storage identity.
        self.assertTrue(json.loads((self.home / "data" / "stub.json").read_text())[0]["home"])
        stopped = self.cli("stop", device["id"], "--confirm")
        self.assertEqual(stopped.returncode, 0, stopped.stderr)
        self.assertEqual(simbox.owned(self.home), {})

    def test_unconfirmed_or_external_session_never_reaches_simbox(self):
        unconfirmed = self.cli("start")
        self.assertEqual(unconfirmed.returncode, 2)
        external = self.cli("stop", "outside-id", "--confirm")
        self.assertEqual(external.returncode, 2)
        self.assertIn("ownership", external.stderr)
        self.assertEqual(self.commands(), [])

    def test_stop_refuses_id_or_storage_path_divergence(self):
        name, device_id = "herdr-owned", "owned-id"
        for actual_id, actual_path in (("foreign-id", "/expected/home/device"),
                                       (device_id, "/other/home/device")):
            row = {"name": name, "id": actual_id, "model": "iPhone 18 Pro Max", "state": "Booted",
                   "home": True, "responsive": True, "path": actual_path}
            data = self.home / "data"
            data.mkdir(parents=True, exist_ok=True)
            (data / "stub.json").write_text(json.dumps([row]))
            simbox.save_owned(self.home, {name: {"name": name, "model": row["model"],
                                                "requested_model": row["model"], "id": device_id,
                                                "path": "/expected/home/device", "status": "started"}})
            result = self.cli("stop", device_id, "--confirm")
            self.assertEqual(result.returncode, 2)
            self.assertTrue("divergem" in result.stderr or "não encontrada" in result.stderr)
        self.assertFalse(any(call[:2] == ["native", "stop"] for call in self.commands()))

    def test_bad_devices_json_shape_fails_closed(self):
        result = self.cli("list", extra_env={"STUB_BAD_DEVICES": "1"})
        self.assertEqual(result.returncode, 2)
        self.assertIn("array", result.stderr)

    def test_start_with_unexpected_devices_json_does_not_create(self):
        result = self.cli("start", "--confirm", extra_env={"STUB_BAD_DEVICES": "1"})
        self.assertEqual(result.returncode, 2)
        self.assertEqual(simbox.owned(self.home), {})
        self.assertFalse(any(call[:2] == ["native", "create"] for call in self.commands()))

    def test_bad_create_json_reconciles_unique_reservation(self):
        result = self.cli("start", "--confirm", extra_env={"STUB_BAD_CREATE": "1"})
        self.assertEqual(result.returncode, 2)
        self.assertIn("reconciliado", result.stderr)
        record = next(iter(simbox.owned(self.home).values()))
        self.assertEqual(record["status"], "created")
        self.assertTrue(record["id"] and record["path"])

    def test_create_error_after_commit_is_reconciled(self):
        result = self.cli("start", "--confirm", extra_env={"STUB_FAIL_CREATE_AFTER_WRITE": "1"})
        self.assertEqual(result.returncode, 2)
        self.assertIn("reconciliado", result.stderr)
        record = next(iter(simbox.owned(self.home).values()))
        self.assertEqual(record["status"], "created")
        self.assertTrue(record["id"] and record["path"])

    def test_failed_start_keeps_owned_record_for_confirmed_cleanup(self):
        result = self.cli("start", "--confirm", extra_env={"STUB_BOOT_FAIL": "1"})
        self.assertEqual(result.returncode, 2)
        self.assertIn("ownership", result.stderr)
        record = next(iter(simbox.owned(self.home).values()))
        self.assertEqual(record["status"], "starting")
        unconfirmed = self.cli("stop", record["id"])
        self.assertEqual(unconfirmed.returncode, 2)
        self.assertIn("--confirm", unconfirmed.stderr)
        stopped = self.cli("stop", record["id"], "--confirm")
        self.assertEqual(stopped.returncode, 0, stopped.stderr)
        self.assertEqual(simbox.owned(self.home), {})

    def test_create_timeout_reconciles_committed_device(self):
        row = {"name": "", "id": "", "model": "iPhone 18 Pro Max", "state": "Created",
               "home": False, "responsive": True, "path": "/isolated/device"}
        def fake_run(_binary, _home, args, timeout=simbox.TIMEOUT):
            if args[:2] == ["native", "create"]:
                row["name"] = args[2]
                row["id"] = "id-" + args[2]
                raise simbox.SimboxError("timeout após create")
            if args == ["native", "devices", "--json"]:
                return json.dumps([row] if row["name"] else [])
            raise AssertionError(args)
        with patch.object(simbox, "run", side_effect=fake_run):
            with self.assertRaisesRegex(simbox.SimboxError, "reconciliado"):
                simbox.start_device(str(self.binary), self.home, row["model"])
        saved = next(iter(simbox.owned(self.home).values()))
        self.assertEqual((saved["id"], saved["path"], saved["status"]),
                         (row["id"], row["path"], "created"))

    def test_boot_timeout_keeps_id_path_owned(self):
        name = "herdr-timeout"
        row = {"name": name, "id": "timeout-id", "model": "iPhone 18 Pro Max", "state": "Created",
               "home": False, "responsive": True, "path": "/isolated/device"}
        preflight = True
        def fake_run(_binary, _home, args, timeout=simbox.TIMEOUT):
            nonlocal preflight
            if args[:2] == ["native", "create"]:
                row["name"] = args[2]
                row["id"] = "id-" + args[2]
                return json.dumps({"ok": True, "name": args[2], "model": row["model"], "path": row["path"]})
            if args == ["native", "devices", "--json"]:
                if preflight:
                    preflight = False
                    return "[]"
                return json.dumps([row])
            if args[:2] == ["native", "boot"]: raise simbox.SimboxError(f"timeout após {timeout}s")
            raise AssertionError(args)
        with patch.object(simbox, "BOOT_TIMEOUT", 0.01), patch.object(simbox, "run", side_effect=fake_run):
            with self.assertRaisesRegex(simbox.SimboxError, "retido"):
                simbox.start_device(str(self.binary), self.home, row["model"])
        saved = next(iter(simbox.owned(self.home).values()))
        self.assertEqual((saved["id"], saved["path"], saved["status"]),
                         (row["id"], row["path"], "starting"))

    def test_ownership_replace_is_atomic_on_failure(self):
        initial = {"old": {"name": "old", "model": "m", "requested_model": "m", "id": "id", "path": "/p", "status": "started"}}
        simbox.save_owned(self.home, initial)
        with patch.object(simbox.os, "replace", side_effect=OSError("disk full")):
            with self.assertRaisesRegex(simbox.SimboxError, "atomicamente"):
                simbox.save_owned(self.home, {})
        self.assertEqual(simbox.owned(self.home), initial)
        self.assertEqual(list(self.home.glob(".herdr-owned-devices.json.*")), [])

    def test_concurrent_starts_serialize_and_preserve_both_owners(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.cli("start", "--confirm"), range(2)))
        self.assertEqual([r.returncode for r in results], [0, 0], [r.stderr for r in results])
        rows = simbox.owned(self.home)
        self.assertEqual(len(rows), 2)
        self.assertEqual(len({r["id"] for r in rows.values()}), 2)
        self.assertTrue(all(r["status"] == "started" for r in rows.values()))

    def test_concurrent_duplicate_stops_issue_exactly_one_stop(self):
        started = self.cli("start", "--confirm")
        self.assertEqual(started.returncode, 0, started.stderr)
        device_id = json.loads(started.stdout)["device"]["id"]
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.cli("stop", device_id, "--confirm"), range(2)))
        self.assertEqual(sorted(r.returncode for r in results), [0, 2])
        self.assertEqual(sum(call[:2] == ["native", "stop"] for call in self.commands()), 1)

    def test_run_timeout_is_reported(self):
        with self.assertRaisesRegex(simbox.SimboxError, "timeout"):
            simbox.run("/bin/sleep", self.home, ["2"], timeout=0.02)


if __name__ == "__main__":
    unittest.main()
