#!/usr/bin/env python3
"""Opt-in Simbox CLI; all managed sessions and data stay in a Herdr-owned home."""

import argparse
from contextlib import contextmanager
import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import uuid

TIMEOUT = 15
CREATE_TIMEOUT = 60
BOOT_TIMEOUT = 190
LOCK_TIMEOUT = 300


class SimboxError(Exception):
    pass


def run(binary: str, home: Path, args: list[str], timeout: int = TIMEOUT) -> str:
    env = os.environ.copy()
    for key, folder in (("SIMBOX_HOME", "data"), ("XDG_DATA_HOME", "xdg-data"),
                        ("XDG_CONFIG_HOME", "xdg-config"), ("XDG_CACHE_HOME", "xdg-cache")):
        target = home / folder
        target.mkdir(parents=True, exist_ok=True)
        env[key] = str(target)
    try:
        result = subprocess.run([binary, *args], capture_output=True, text=True,
                                timeout=timeout, env=env, check=False)
    except subprocess.TimeoutExpired as exc:
        raise SimboxError(f"timeout após {timeout}s: {args[0]}") from exc
    except OSError as exc:
        raise SimboxError(f"não foi possível executar Simbox: {exc}") from exc
    if result.returncode:
        detail = result.stderr.strip() or result.stdout.strip() or f"código {result.returncode}"
        raise SimboxError(f"Simbox {args[0]} falhou: {detail[:1000]}")
    return result.stdout


def devices(binary: str, home: Path) -> list[dict]:
    try:
        value = json.loads(run(binary, home, ["native", "devices", "--json"]))
    except json.JSONDecodeError as exc:
        raise SimboxError("native devices --json retornou JSON inválido") from exc
    if not isinstance(value, list) or any(not isinstance(row, dict) for row in value):
        raise SimboxError("native devices --json deve retornar um array de objetos")
    for row in value:
        if not all(k in row for k in ("name", "id", "state", "home", "responsive", "path")):
            raise SimboxError("resposta devices sem name/id/state/home/responsive/path")
        if not isinstance(row["name"], str) or not row["name"] or not isinstance(row["id"], str) or not row["id"]:
            raise SimboxError("devices retornou name/id inválido")
        if not isinstance(row["state"], str) or not isinstance(row["home"], bool):
            raise SimboxError("devices retornou state/home com tipo inesperado")
        if row["responsive"] is not None and not isinstance(row["responsive"], bool):
            raise SimboxError("devices retornou responsive com tipo inesperado")
        if not isinstance(row.get("model"), str) or not row["model"]:
            raise SimboxError("devices retornou model inválido")
        if (not isinstance(row["path"], str) or not row["path"]
                or not Path(row["path"]).is_absolute()):
            raise SimboxError("devices retornou path inválido")
    return value


def registry(home: Path) -> Path:
    return home / "herdr-owned-devices.json"


def owned(home: Path) -> dict[str, dict]:
    path = registry(home)
    try:
        value = json.loads(path.read_text()) if path.exists() else {}
    except (OSError, json.JSONDecodeError) as exc:
        raise SimboxError(f"registro de ownership inválido: {exc}") from exc
    if not isinstance(value, dict):
        raise SimboxError("registro de ownership inválido")
    for name, row in value.items():
        if (not isinstance(name, str) or not isinstance(row, dict) or row.get("name") != name
                or row.get("status") not in {"creating", "created", "starting", "started", "stopping"}
                or not isinstance(row.get("requested_model"), str) or not row["requested_model"]
                or (row.get("model") is not None and (not isinstance(row.get("model"), str) or not row["model"]))
                or (row.get("id") is not None and not isinstance(row["id"], str))
                or (row.get("path") is not None and not isinstance(row["path"], str))):
            raise SimboxError("registro de ownership contém entrada inválida")
    return value


def save_owned(home: Path, value: dict[str, dict]) -> None:
    try:
        home.mkdir(parents=True, exist_ok=True)
        target = registry(home)
        fd, temporary = tempfile.mkstemp(prefix=f".{target.name}.", dir=home)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as stream:
                stream.write(json.dumps(value, indent=2) + "\n")
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, target)
            dir_fd = os.open(home, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0))
            try:
                os.fsync(dir_fd)
            finally:
                os.close(dir_fd)
        finally:
            try:
                os.unlink(temporary)
            except FileNotFoundError:
                pass
    except OSError as exc:
        raise SimboxError(f"falha ao gravar ownership atomicamente: {exc}") from exc


@contextmanager
def ownership_lock(home: Path):
    home.mkdir(parents=True, exist_ok=True)
    fd = os.open(home / ".herdr-owned-devices.lock", os.O_CREAT | os.O_RDWR, 0o600)
    deadline = time.monotonic() + LOCK_TIMEOUT
    try:
        while True:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError as exc:
                if time.monotonic() >= deadline:
                    raise SimboxError("timeout aguardando outra operação lifecycle") from exc
                time.sleep(0.05)
        yield
    finally:
        try:
            fcntl.flock(fd, fcntl.LOCK_UN)
        finally:
            os.close(fd)


def matching(rows: list[dict], identity: str) -> dict:
    found = [row for row in rows if identity in (row["id"], row["name"])]
    if len(found) != 1:
        raise SimboxError(f"identidade '{identity}' não encontrada ou ambígua")
    return found[0]


def created_record(output: str, expected_name: str) -> dict:
    try:
        value = json.loads(output)
    except json.JSONDecodeError as exc:
        raise SimboxError("native create --json retornou JSON inválido") from exc
    if (not isinstance(value, dict) or value.get("ok") is not True
            or value.get("name") != expected_name or not isinstance(value.get("model"), str) or not value["model"]
            or not isinstance(value.get("path"), str) or not value["path"]
            or not Path(value["path"]).is_absolute()):
        raise SimboxError("native create --json retornou identidade/modelo/path inesperados")
    return value


def reconcile_created(binary: str, home: Path, name: str, model: str, owners: dict[str, dict]) -> dict | None:
    """Adopt only the UUID-named reservation created under our lifecycle lock."""
    try:
        rows = devices(binary, home)
        row = matching(rows, name)
    except SimboxError:
        return None
    record = owners[name]
    expected = record.get("model") or record["requested_model"]
    if row.get("model") != expected or (record.get("path") and row["path"] != record["path"]):
        return None
    record.update({"model": row["model"], "id": row["id"], "path": row["path"], "status": "created"})
    save_owned(home, owners)
    return row


def start_device(binary: str, home: Path, model: str) -> dict:
    with ownership_lock(home):
        owned_rows = owned(home)
        devices(binary, home)  # fail before create if the read-only contract is unhealthy
        name = f"herdr-{uuid.uuid4().hex}"
        if name in owned_rows:
            raise SimboxError("colisão inesperada no nome de ownership")
        record = {"name": name, "model": None, "requested_model": model,
                  "id": None, "path": None, "status": "creating"}
        owned_rows[name] = record
        save_owned(home, owned_rows)  # durable intent before create
        try:
            output = run(binary, home, ["native", "create", name, "--model", model, "--json"], timeout=CREATE_TIMEOUT)
            created = created_record(output, name)
            record.update({"model": created["model"], "path": created["path"], "status": "created"})
            save_owned(home, owned_rows)
        except SimboxError as exc:
            recovered = reconcile_created(binary, home, name, model, owned_rows)
            suffix = (f"; device reconciliado e registrado como {recovered['id']}" if recovered
                      else "; reserva pendente mantida para reconciliação manual")
            raise SimboxError(f"create não confirmado: {exc}{suffix}") from exc
        try:
            row = matching(devices(binary, home), name)
        except SimboxError as exc:
            raise SimboxError(f"device criado; ownership retido para reconciliação/stop: {exc}") from exc
        if row["model"] != record["model"] or row["path"] != record["path"]:
            raise SimboxError("create/list divergiram; registro mantido, sem boot")
        record.update({"id": row["id"], "path": row["path"], "status": "starting"})
        save_owned(home, owned_rows)
        try:
            run(binary, home, ["native", "boot", name, "--json"], timeout=BOOT_TIMEOUT)
        except SimboxError as exc:
            raise SimboxError(f"boot falhou; ownership {row['id']} retido para stop confirmado: {exc}") from exc
        record["status"] = "started"
        save_owned(home, owned_rows)
        return row


def stop_device(binary: str, home: Path, identity: str) -> dict:
    with ownership_lock(home):
        owned_rows = owned(home)
        candidates = [row for row in owned_rows.values()
                      if identity in (row.get("id"), row.get("name"))]
        if len(candidates) != 1:
            raise SimboxError("recusado: identidade ausente/ambígua no ownership deste helper")
        record = candidates[0]
        if not record.get("id") or not record.get("path"):
            recovered = reconcile_created(binary, home, record["name"], record["model"], owned_rows)
            if not recovered:
                raise SimboxError("recusado: create sem identidade recuperável; ownership pendente mantido")
        if not record.get("id") or not record.get("path"):
            raise SimboxError("recusado: registro não tem ID/path verificados")
        current = matching(devices(binary, home), record["id"])
        if (current["name"] != record["name"] or current["path"] != record["path"]
                or current["model"] != record["model"]):
            raise SimboxError("recusado: ID/nome/path/model atuais divergem do ownership")
        record["status"] = "stopping"
        save_owned(home, owned_rows)
        run(binary, home, ["native", "stop", current["name"], "--json"])
        del owned_rows[record["name"]]
        save_owned(home, owned_rows)
        return current


def diagnose(binary: str) -> dict:
    try:
        result = subprocess.run([binary, "--version"], capture_output=True, text=True,
                                timeout=TIMEOUT, check=False)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise SimboxError(f"consulta de versão falhou: {exc}") from exc
    if result.returncode:
        raise SimboxError(result.stderr.strip() or "consulta de versão falhou")
    return {"simbox": result.stdout.strip(),
            "x86sim": "versão não exposta pela CLI; piloto informou 0.13.0"}


def main() -> int:
    parser = argparse.ArgumentParser(description="controle local e opt-in do Simbox nativo")
    parser.add_argument("--binary", default="simbox", help="executável Simbox")
    parser.add_argument("--x86sim-bin", help="caminho AppImage do runtime x86sim para este processo")
    parser.add_argument("--home", type=Path, default=Path.home() / ".local/share/herdr-simbox",
                        help="diretório isolado de dados e ownership")
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("diagnose", help="consultar versão do Simbox")
    sub.add_parser("list", help="listar dispositivos nativos")
    connect = sub.add_parser("connect", help="selecionar dispositivo existente por id/nome (read-only)")
    connect.add_argument("identity")
    start = sub.add_parser("start", help="criar e iniciar dispositivo isolado")
    start.add_argument("--model", default="iPhone 18 Pro Max")
    start.add_argument("--confirm", action="store_true", help="autoriza criar e iniciar dispositivo")
    stop = sub.add_parser("stop", help="parar somente dispositivo iniciado por este helper")
    stop.add_argument("identity")
    stop.add_argument("--confirm", action="store_true", help="autoriza parar a sessão registrada")
    args = parser.parse_args()
    if args.x86sim_bin:
        os.environ["SIMBOX_X86SIM_BIN"] = str(Path(args.x86sim_bin).expanduser())
    binary = shutil.which(args.binary) if os.path.sep not in args.binary else str(Path(args.binary).expanduser())
    if not binary or not Path(binary).is_file():
        print("simbox não encontrado; use --binary /caminho/para/simbox", file=sys.stderr)
        return 2
    home = args.home.expanduser()
    try:
        if args.action == "diagnose":
            print(json.dumps(diagnose(binary), ensure_ascii=False, indent=2))
        elif args.action == "list":
            print(json.dumps(devices(binary, home), ensure_ascii=False, indent=2))
        elif args.action == "connect":
            row = matching(devices(binary, home), args.identity)
            print(json.dumps({"connected": False, "selected": row,
                              "message": "identidade selecionada; Simbox não expõe attach/stream nesta fase"}, ensure_ascii=False, indent=2))
        elif args.action == "start":
            if not args.confirm:
                raise SimboxError("start exige --confirm; criará e iniciará um novo dispositivo no home isolado")
            result = start_device(binary, home, args.model)
            print(json.dumps({"started": True, "device": result}, ensure_ascii=False, indent=2))
        elif args.action == "stop":
            if not args.confirm:
                raise SimboxError("stop exige --confirm")
            result = stop_device(binary, home, args.identity)
            print(json.dumps({"stopped": True, "device": result}, ensure_ascii=False, indent=2))
    except SimboxError as exc:
        print(f"simbox: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
