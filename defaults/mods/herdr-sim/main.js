import { View, div, svg, videoSurface } from "gpui-kit";
import { Button, h_flex, Input, InputState, v_flex } from "gpui-base";
import { appHome, checking, exec, nextCommand, props, readTextFile, setShared, shared, spaces, theme, writeTextFile } from "herdr";
import { start as startVideo } from "android/video";

const HEADER = 40;
const PAD = 12;

function activeSpaceId() {
  return spaces().find((s) => s.active)?.id ?? "local";
}

function serialKey(spaceId = activeSpaceId()) {
  return `panel.serial:${spaceId}`;
}

function isRemoteTarget(target) {
  return typeof target === "string" && target.startsWith("remote:");
}

function bareSerial(target) {
  const s = String(target || "").trim();
  if (s.startsWith("local:")) return s.slice(6);
  if (s.startsWith("remote:")) {
    const parts = s.slice(7).split(":");
    return parts.length >= 2 ? parts.slice(parts.length >= 3 && /^\d+$/.test(parts[1]) ? 2 : 1).join(":") : s;
  }
  return s;
}

const ANDROID_KEY = {
  HOME: 3,
  BACK: 4,
  DPAD_UP: 19,
  DPAD_DOWN: 20,
  DPAD_LEFT: 21,
  DPAD_RIGHT: 22,
  POWER: 26,
  VOLUME_UP: 24,
  VOLUME_DOWN: 25,
  TAB: 61,
  ENTER: 66,
  DEL: 67,
  FORWARD_DEL: 112,
  MOVE_HOME: 122,
  MOVE_END: 123,
  APP_SWITCH: 187,
};

function uiIcon(name, color, size = 14) {
  return svg(`icons/ui/${name}.svg`).size(size).text_color(color);
}

function fitOrcaPhoneFrame(paneWidth, paneHeight, aspectRatio) {
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  if (!(paneWidth > 0 && paneHeight > 0 && aspectRatio > 0)) return null;

  let screenWidth = paneWidth;
  let screenHeight = paneHeight;
  let bezel = 7;
  let outset = 3;
  for (let i = 0; i < 4; i++) {
    const shortSide = Math.min(screenWidth, screenHeight);
    // Keep the compact Orca-like bezel on small panes; larger previews need
    // a little more chassis width to read as a phone rather than a screen rim.
    const largePane = clamp((shortSide - 420) / 580, 0, 1);
    bezel = clamp(shortSide * (0.021 + largePane * 0.05), 7, 36);
    outset = clamp(shortSide * 0.012, 3, 7);
    const maxWidth = paneWidth - 2 * bezel - 2 * outset - 0.5;
    const maxHeight = paneHeight - 2 * bezel - 0.5;
    if (maxWidth <= 0 || maxHeight <= 0) return null;
    screenHeight = Math.min(maxHeight, maxWidth / aspectRatio);
    screenWidth = screenHeight * aspectRatio;
  }

  const shortSide = Math.min(screenWidth, screenHeight);
  const largePane = clamp((shortSide - 420) / 580, 0, 1);
  const outerRadius = clamp(shortSide * (0.135 + largePane * 0.025), 44, 112);
  const innerRadius = clamp(outerRadius - bezel, 34, 82);
  const sideButtonThickness = clamp(shortSide * 0.01, 3, 8);
  const shellWidth = screenWidth + 2 * bezel;
  const shellHeight = screenHeight + 2 * bezel;
  return {
    screenWidth,
    screenHeight,
    bezel,
    outset,
    outerRadius,
    innerRadius,
    sideButtonThickness,
    shellWidth,
    shellHeight,
    frameWidth: shellWidth + 2 * outset,
    frameHeight: shellHeight
  };
}

export default class HerdrSim extends View {
  init(_props, cx) {
    this.workspaceBound = Boolean(props()?.pane || props()?.serial);
    this.workspaceId = activeSpaceId();
    this.spaceKey = serialKey(this.workspaceId);
    this.serial = props()?.serial ?? shared(this.spaceKey) ?? "";
    this.devices = []; // [{ id, name, os, booted, avd }]
    this.picking = false;
    this.booting = new Set();
    this.stopping = new Set();
    this.status = "idle"; // idle | starting | ready | disconnected
    this.error = null;
    this.metrics = null;
    this.showMetrics = false;
    this.showTextBar = false;
    this.metricsExported = false;
    this.metricsExportPath = null;
    this.session = null;
    this.aspect = 9 / 19.5;
    this.size = { width: 420, height: 820 };
    this.generation = 0;
    this.selectionGeneration = 0;
    this.deviceRefreshGeneration = 0;
    this.pointerDown = false;
    this.closed = false;
    this.screenFocus = cx.focus_handle();

    this.textInput = InputState.new({ value: "", placeholder: "Digitar texto (Unicode)…" });
    this.textInput.on("submit", (_e, cx) => this.sendTypedText(cx));

    if (checking()) return;
    this.listenCommands(cx);
    this.refreshDevices(true, cx);
    // Retry explicit bindings; workspace switches update panel copies reactively.
    this.retry = cx.timer.every(3000, (timerCx) => {
      if (this.closed || this.picking) return;
      if (this.status === "disconnected" && this.serial && !this.serial.startsWith("avd:")) {
        this.start(timerCx);
      } else if (this.status === "idle") {
        this.refreshDevices(true, timerCx);
      }
    });
  }

  listenCommands(cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        const cmd = await nextCommand().catch(() => null);
        if (!cmd || this.closed) break;
        if (cmd === "reconnect") {
          const bound = shared(this.spaceKey) ?? "";
          if (bound !== this.serial) {
            this.stop(cx);
            this.serial = bound;
          }
          if (this.serial && !this.serial.startsWith("avd:")) {
            this.start(cx);
          } else {
            this.refreshDevices(true, cx);
          }
        } else if (cmd === "disconnect") {
          this.stop(cx);
          this.serial = "";
          cx.notify();
        }
      }
    });
  }

  syncWorkspace(cx) {
    if (this.workspaceBound || this.closed || checking()) return;
    const nextSpaceId = activeSpaceId();
    if (nextSpaceId === this.workspaceId) return;
    this.picking = false;
    this.selectionGeneration++;
    this.deviceRefreshGeneration++;
    this.resetSession();
    this.workspaceId = nextSpaceId;
    this.spaceKey = serialKey(nextSpaceId);
    this.serial = shared(this.spaceKey) ?? "";
    this.refreshDevices(true, cx);
  }

  async runAndroidCli(args, options) {
    return exec("sh", [
      "-c",
      'ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}" ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}" PATH="$HOME/.local/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH" exec herdr-android "$@"',
      "sh",
      ...args,
    ], options);
  }

  async runAdb(args, options) {
    return exec("sh", [
      "-c",
      'ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}" PATH="$ANDROID_HOME/platform-tools:$PATH" exec adb "$@"',
      "sh",
      ...args,
    ], options);
  }

  async getEmulatorAvdName(serial) {
    try {
      const res = await this.runAdb(["-s", serial, "shell", "getprop", "ro.boot.qemu.avd_name"], { timeout: 2000 });
      if (res.code === 0) {
        const name = (res.stdout || "").trim();
        if (name) return name;
      }
    } catch {
      // ignore
    }
    return null;
  }

  async fetchDevices() {
    const out = [];
    try {
      const res = await this.runAndroidCli(["devices", "--json"]);
      if (res.code === 0) {
        const parsed = JSON.parse(res.stdout || "[]");
        const list = Array.isArray(parsed) ? parsed : (parsed.devices ?? []);
        for (const d of list) {
          if (!d.serial) continue;
          const isEmu = d.serial.startsWith("emulator-");
          const avd = isEmu ? (d.avd || (await this.getEmulatorAvdName(d.serial))) : (d.avd || null);
          out.push({
            id: d.serial,
            name: isEmu ? (avd || d.serial) : (d.model || d.serial),
            os: isEmu ? `AVD · ${d.serial}` : `USB · ${d.serial}`,
            booted: d.state ? d.state === "device" : true,
            avd,
          });
        }
      }
    } catch {
      // ignore when herdr-android is mocked in unit tests
    }
    try {
      const res = await this.runAndroidCli(["avds", "--json"]);
      if (res.code === 0) {
        const parsed = JSON.parse(res.stdout || "[]");
        const list = Array.isArray(parsed) ? parsed : (parsed.avds ?? []);
        for (const avd of list) {
          const name = typeof avd === "string" ? avd : (avd.avd || avd.name);
          if (!name || out.some((d) => d.avd === name || d.name === name)) continue;
          out.push({
            id: `avd:${name}`,
            name,
            os: "AVD · desligado",
            booted: false,
            avd: name,
          });
        }
      }
    } catch {
      // optional
    }
    return out;
  }

  refreshDevices(autoConnect, cx) {
    const workspaceId = this.workspaceId;
    const selectionGeneration = this.selectionGeneration;
    const refreshGeneration = ++this.deviceRefreshGeneration;
    cx.spawn(async (cx) => {
      const list = await this.fetchDevices();
      if (this.closed || workspaceId !== this.workspaceId
        || selectionGeneration !== this.selectionGeneration
        || refreshGeneration !== this.deviceRefreshGeneration) return;
      this.devices = list;
      if (this.serial.startsWith("avd:")) {
        const name = this.serial.slice(4);
        const booted = list.find((d) => d.booted && (d.avd === name || d.name === name));
        if (booted) {
          this.serial = booted.id;
          setShared(this.spaceKey, this.serial);
        }
      } else if (autoConnect && this.serial && !this.serial.startsWith("avd:") && this.status === "idle") {
        this.start(cx);
        return;
      }
      cx.notify();
    });
  }

  targetDevice() {
    const bare = bareSerial(this.serial);
    return this.devices.find((d) => d.id === this.serial || (!isRemoteTarget(this.serial) && d.id === bare)) ?? null;
  }

  pickDevice(device, cx) {
    this.picking = false;
    if (!device) return;
    this.selectionGeneration++;
    if (!device.booted && device.avd) {
      this.bootAvd(device, cx, this.selectionGeneration);
      return;
    }
    if (this.serial === device.id && this.status === "ready") {
      cx.notify();
      return;
    }
    this.stop(cx);
    this.serial = device.id;
    setShared(this.spaceKey, this.serial);
    this.start(cx);
  }

  bootAvd(device, cx, selectionGeneration = this.selectionGeneration) {
    if (!device?.avd || this.booting.has(device.id) || this.stopping.has(device.id)) return;
    const workspaceId = this.workspaceId;
    this.serial = device.id;
    setShared(this.spaceKey, this.serial);
    this.booting.add(device.id);
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const res = await this.runAndroidCli(
          ["start", "--avd", device.avd, "--wait-seconds", "180", "--json"],
          { timeout: 190_000 },
        );
        if (res.code !== 0) {
          throw new Error(res.stderr || res.stdout || `exit ${res.code}`);
        }
        const parsed = JSON.parse(res.stdout || "{}");
        const serial = parsed.serial;
        this.booting.delete(device.id);
        if (this.closed || workspaceId !== this.workspaceId
          || selectionGeneration !== this.selectionGeneration || this.serial !== device.id) return;
        this.devices = await this.fetchDevices();
        if (this.closed || workspaceId !== this.workspaceId
          || selectionGeneration !== this.selectionGeneration || this.serial !== device.id) return;
        if (serial) {
          this.serial = serial;
          setShared(this.spaceKey, this.serial);
          this.start(cx);
          return;
        }
      } catch (e) {
        this.booting.delete(device.id);
        if (this.closed || workspaceId !== this.workspaceId
          || selectionGeneration !== this.selectionGeneration) return;
        this.error = `Falha ao iniciar AVD: ${String(e)}`;
      }
      cx.notify();
    });
  }

  start(cx) {
    const serial = this.serial.trim();
    if (!serial || serial.startsWith("avd:") || this.status === "starting" || this.stopping.has(serial)) return;
    const workspaceId = this.workspaceId;
    const generation = ++this.generation;
    this.status = "starting";
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const session = startVideo(serial);
        if (this.closed || workspaceId !== this.workspaceId || generation !== this.generation) {
          session.stop();
          return;
        }
        this.session = session;
        await session.ready();
        if (this.closed || workspaceId !== this.workspaceId || generation !== this.generation) return;
        this.status = "ready";
        this.metrics = session.metrics();
        if (this.metrics?.width && this.metrics?.height) {
          this.aspect = this.metrics.width / this.metrics.height;
        }
        cx.notify();
        while (!this.closed && workspaceId === this.workspaceId && generation === this.generation && session.status === "ready") {
          const hasFrame = await session.waitFrame(250);
          if (this.closed || workspaceId !== this.workspaceId || generation !== this.generation) break;
          this.metrics = session.metrics();
          if (this.metrics?.width && this.metrics?.height) {
            this.aspect = this.metrics.width / this.metrics.height;
          }
          if (hasFrame) {
            cx.notify();
          }
        }
        if (workspaceId === this.workspaceId && generation === this.generation && session.status !== "ready") {
          this.status = session.status;
          this.error = session.status === "disconnected" ? "Stream Android desconectado." : null;
        }
      } catch (error) {
        if (workspaceId === this.workspaceId && generation === this.generation) {
          this.status = "disconnected";
          this.error = String(error);
        }
      } finally {
        if (workspaceId === this.workspaceId && generation === this.generation) {
          this.pointerDown = false;
          cx.notify();
        }
      }
    });
  }

  resetSession() {
    this.generation++;
    this.pointerDown = false;
    this.session?.stop();
    this.session = null;
    this.status = "idle";
    this.error = null;
  }

  stop(cx) {
    this.resetSession();
    cx.notify();
  }

  shutdownAvd(cx) {
    const target = this.serial.trim();
    const serial = bareSerial(target);
    if (!serial || isRemoteTarget(target) || !serial.startsWith("emulator-") || this.stopping.has(target)) return;
    const workspaceId = this.workspaceId;
    const selectionGeneration = ++this.selectionGeneration;
    const avdName = this.targetDevice()?.avd ?? null;
    this.stop(cx);
    this.stopping.add(target);
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const res = await this.runAndroidCli(
          ["stop", "--serial", serial, "--json"],
          { timeout: 30_000 },
        );
        if (res.code !== 0) {
          throw new Error(res.stderr || res.stdout || `exit ${res.code}`);
        }
        this.stopping.delete(target);
        if (this.closed || workspaceId !== this.workspaceId
          || selectionGeneration !== this.selectionGeneration) return;
        this.devices = await this.fetchDevices();
        if (this.closed || workspaceId !== this.workspaceId
          || selectionGeneration !== this.selectionGeneration) return;
        if (this.serial === target) {
          const next = (avdName && this.devices.find((d) => !d.booted && d.avd === avdName))
            || this.devices.find((d) => d.id === serial);
          this.serial = next ? next.id : "";
          setShared(this.spaceKey, this.serial);
        }
      } catch (e) {
        this.stopping.delete(target);
        if (this.closed || workspaceId !== this.workspaceId
          || selectionGeneration !== this.selectionGeneration) return;
        this.error = `Falha ao desligar AVD: ${String(e)}`;
      }
      cx.notify();
    });
  }

  async sendKey(keycode, cx) {
    if (!this.session || this.status !== "ready") return;
    try {
      await this.session.key("down", keycode);
      await this.session.key("up", keycode);
    } catch (error) {
      this.error = String(error);
      cx.notify();
    }
  }

  async sendRotate(cx) {
    if (!this.session || this.status !== "ready") return;
    try {
      await this.session.rotate();
    } catch (error) {
      this.error = String(error);
      cx.notify();
    }
  }

  handleScreenKey(event, cx) {
    if (!this.session || this.status !== "ready") return;
    const mod = event.modifiers || {};
    const ctrlOrCmd = Boolean(mod.control || mod.platform);
    if (ctrlOrCmd && event.key === "v") {
      const clip = cx.read_from_clipboard?.();
      if (clip) {
        this.session.text(clip).catch((error) => {
          this.error = String(error);
          cx.notify();
        });
      }
      return;
    }
    if (ctrlOrCmd || mod.alt) return;
    const special = {
      enter: ANDROID_KEY.ENTER,
      backspace: ANDROID_KEY.DEL,
      delete: ANDROID_KEY.FORWARD_DEL,
      tab: ANDROID_KEY.TAB,
      escape: ANDROID_KEY.BACK,
      up: ANDROID_KEY.DPAD_UP,
      down: ANDROID_KEY.DPAD_DOWN,
      left: ANDROID_KEY.DPAD_LEFT,
      right: ANDROID_KEY.DPAD_RIGHT,
      home: ANDROID_KEY.MOVE_HOME,
      end: ANDROID_KEY.MOVE_END,
    };
    const code = special[event.key];
    if (code !== undefined) {
      this.sendKey(code, cx);
      return;
    }
    if (event.key === "space") {
      this.session.text(" ").catch(() => {});
      return;
    }
    if (event.key_char) {
      this.session.text(event.key_char).catch((error) => {
        this.error = String(error);
        cx.notify();
      });
    }
  }

  sendTypedText(cx) {
    const value = this.textInput.value();
    if (!value || !this.session || this.status !== "ready") return;
    cx.spawn(async (cx) => {
      try {
        await this.session.text(value);
        this.textInput.set_value("");
      } catch (error) {
        this.error = String(error);
      }
      cx.notify();
    });
  }

  exportMetrics(cx) {
    if (!this.metrics || this.metricsExported) return;
    this.metricsExported = true;
    cx.spawn(async (cx) => {
      const path = `${appHome()}/android-video-metrics.json`;
      try {
        const previous = await readTextFile(path);
        const snapshot = JSON.stringify({
          schemaVersion: 1,
          exportedAt: new Date().toISOString(),
          metrics: this.metrics,
        });
        await writeTextFile(path, snapshot, previous);
        this.metricsExportPath = path;
      } catch (error) {
        this.error = String(error);
      } finally {
        this.metricsExported = false;
        cx.notify();
      }
    });
  }

  mapCoords(event, screenW, screenH) {
    const m = this.metrics;
    if (!m?.width || !m?.height || screenW <= 0 || screenH <= 0 || !event.local_position) {
      return null;
    }
    const x = Math.round((event.local_position.x / screenW) * m.width);
    const y = Math.round((event.local_position.y / screenH) * m.height);
    return {
      clampedX: Math.max(0, Math.min(m.width - 1, x)),
      clampedY: Math.max(0, Math.min(m.height - 1, y)),
      inBounds: x >= 0 && y >= 0 && x < m.width && y < m.height,
    };
  }

  sendTouch(event, action, screenW, screenH) {
    if (!this.session) return;
    const mapped = this.mapCoords(event, screenW, screenH);
    if (!mapped) return;
    if (action === "down" && !mapped.inBounds) return;
    this.session.touch(action, mapped.clampedX, mapped.clampedY).catch((error) => {
      this.error = String(error);
    });
  }

  async close() {
    this.closed = true;
    this.retry?.cancel();
    this.generation++;
    this.selectionGeneration++;
    this.deviceRefreshGeneration++;
    this.session?.stop();
    this.session = null;
  }

  toolBtn(t, id, iconName, tip, enabled, onClick) {
    return Button.new(id)
      .h(28).w(28).rounded(6)
      .bg("#00000000")
      .hover((s) => s.bg(t.raised))
      .opacity(enabled ? 1 : 0.4)
      .tooltip(tip)
      .on_click((_e, cx) => { if (enabled) onClick(cx); })
      .child(uiIcon(iconName, t.foreground, 14));
  }

  selector(t) {
    const dev = this.targetDevice();
    const label = dev ? dev.name : (this.serial || "Dispositivo");
    const dot = this.status === "ready" ? t.working : this.status === "disconnected" ? t.blocked : t.dim;
    return h_flex().id("simulator-select").h(HEADER - 8).px(8).gap(6).items_center().rounded(8)
      .border_1().border_color(t.border).bg("#101010").cursor_pointer()
      .hover((el) => el.border_color(t.input))
      .on_click((_e, cx) => {
        this.picking = !this.picking;
        cx.notify();
        if (this.picking) this.refreshDevices(false, cx);
      })
      .child(uiIcon("circle-check", dot, 14))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(dev || this.serial ? t.foreground : t.muted).child(label))
      .child(uiIcon("chevrons-up-down", t.dim, 13));
  }

  menu(t) {
    const rows = this.devices.map((d) =>
      h_flex().id(`device-${d.id}`).mx(4).px(8).py(5).gap(8).items_center().rounded(6).cursor_pointer()
        .when(d.id === this.serial, (el) => el.bg(t.raised))
        .hover((s) => s.bg(t.raised))
        .on_click((_e, cx) => this.pickDevice(d, cx))
        .child(uiIcon(d.avd ? "smartphone" : "usb", t.muted, 14))
        .child(v_flex().flex_1().min_w(0)
          .child(h_flex().gap(6).items_center()
            .child(div().truncate().text_size(12).text_color(t.foreground).child(d.name))
            .when(d.booted, (el) => el.child(div().w(6).h(6).rounded(3).bg(t.working)))
            .when(this.booting.has(d.id), (el) => el.child(div().text_size(10.5).text_color(t.dim).child("iniciando…"))))
          .child(div().text_size(10.5).text_color(t.dim).child(d.os)))
        .when(d.id === this.serial, (el) => el.child(uiIcon("check", t.foreground, 13)))
    );
    return v_flex().id("simulator-menu").absolute().top(HEADER + PAD - 4).left(PAD).w(220).py(4)
      .rounded(8).border_1().border_color(t.border).bg(t.surface).shadow_md()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .children(rows.length ? rows : [
        div().p(10).text_size(11.5).text_color(t.dim).child("Nenhum dispositivo encontrado."),
      ]);
  }

  toolbar(t) {
    const ready = this.status === "ready" && Boolean(this.session);
    const dev = this.targetDevice();
    const isBooting = this.booting.has(this.serial);
    const isStopping = this.stopping.has(this.serial);
    const isEmulator = !isRemoteTarget(this.serial) && bareSerial(this.serial).startsWith("emulator-");
    const canBoot = Boolean(dev && !dev.booted && dev.avd && !isBooting && !isStopping);
    return h_flex().h(HEADER).flex_none().items_center().justify_end().gap(2)
      .child(this.toolBtn(t, "sim-back", "chevron-left", "Voltar (Back)", ready, (cx) => this.sendKey(ANDROID_KEY.BACK, cx)))
      .child(this.toolBtn(t, "sim-home", "home", "Início (Home)", ready, (cx) => this.sendKey(ANDROID_KEY.HOME, cx)))
      .child(this.toolBtn(t, "sim-recents", "layout-grid", "Recentes", ready, (cx) => this.sendKey(ANDROID_KEY.APP_SWITCH, cx)))
      .child(this.toolBtn(t, "sim-rotate", "rotate-cw", "Rotacionar", ready, (cx) => this.sendRotate(cx)))
      .child(this.toolBtn(t, "sim-kbd", "keyboard", "Digitar texto Unicode", ready, (cx) => {
        this.showTextBar = !this.showTextBar;
        cx.notify();
      }))
      .child(this.toolBtn(t, "sim-power", "power", ready ? (isEmulator ? "Desligar AVD" : "Desconectar") : isStopping ? "Desligando AVD…" : isBooting ? "Iniciando AVD…" : canBoot ? "Iniciar AVD" : "Conectar", ready || canBoot || (!isBooting && !isStopping && Boolean(this.serial)), (cx) => {
        if (ready) {
          if (isEmulator) this.shutdownAvd(cx);
          else this.stop(cx);
        } else if (canBoot) this.bootAvd(dev, cx);
        else this.start(cx);
      }))
      .child(this.toolBtn(t, "sim-metrics", "settings", "Telemetria H.264", Boolean(this.metrics), (cx) => {
        this.showMetrics = !this.showMetrics;
        cx.notify();
      }));
  }

  note() {
    if (this.error) return this.error;
    if (this.stopping.has(this.serial)) return "Desligando emulador Android…";
    if (this.booting.has(this.serial)) return "Iniciando emulador Android…";
    switch (this.status) {
      case "ready": return null;
      case "starting": return `Conectando a ${this.serial} (H.264)…`;
      case "disconnected": return "Stream desconectado. Clique em Power para reconectar.";
      default: {
        const dev = this.targetDevice();
        if (dev && !dev.booted) return `${dev.name} está desligado. Clique no seletor ou Power para iniciar.`;
        return this.serial ? `Pronto para conectar em ${this.serial}.` : "Selecione um dispositivo acima.";
      }
    }
  }

  render(cx) {
    this.syncWorkspace(cx);
    const t = theme();
    const ready = this.status === "ready" && Boolean(this.session);
    const note = this.note();

    const availableH = Math.max(180, Math.floor((this.size.height - HEADER - 3 * PAD - (this.showTextBar ? 46 : 0) - (this.showMetrics ? 44 : 0)) * 0.96));
    const frameLayout = fitOrcaPhoneFrame(this.size.width - 2 * PAD, availableH, this.aspect);
    if (!frameLayout) return v_flex().size_full().bg(t.background);
    const {
      screenWidth: screenW, screenHeight: screenH, bezel, outset,
      sideButtonThickness, shellWidth, shellHeight, innerRadius, outerRadius
    } = frameLayout;
    const screenRadius = innerRadius;
    const buttonInset = outset - sideButtonThickness;
    const edgeInset = Math.max(1, Math.min(2, bezel * 0.12));
    const actionHeight = Math.max(18, Math.min(34, shellHeight * 0.04));
    const volumeHeight = Math.max(34, Math.min(64, shellHeight * 0.08));
    const powerHeight = Math.max(42, Math.min(76, shellHeight * 0.095));

    const screen = ready
      ? div().id("sim-video").w(screenW).h(screenH).rounded(screenRadius).overflow_hidden().bg("#000000")
          .track_focus(this.screenFocus)
          .on_key_down((event, cx) => this.handleScreenKey(event, cx))
          .on_mouse_down("left", (event, cx) => {
            cx.stop_propagation();
            this.screenFocus.focus();
            this.pointerDown = true;
            this.sendTouch(event, "down", screenW, screenH);
          })
          .on_window_mouse_move((event) => {
            if (!this.pointerDown) return;
            if (event.pressed_button !== "left") {
              this.pointerDown = false;
              this.sendTouch(event, "cancel", screenW, screenH);
              return;
            }
            this.sendTouch(event, "move", screenW, screenH);
          })
          .on_window_mouse_up("left", (event) => {
            if (!this.pointerDown) return;
            this.pointerDown = false;
            this.sendTouch(event, "up", screenW, screenH);
          })
          .child(videoSurface(this.session).size_full().rounded(screenRadius))
      : v_flex().w(screenW).h(screenH).rounded(screenRadius).bg("#000000").items_center().justify_center().p(24)
          .child(div().text_size(12).text_center().text_color(t.dim).child(note ?? "Conectando…"));

    const phone = div().id("phone-frame").relative().w(shellWidth + 2 * outset).h(shellHeight)
      .child(div().absolute().left(outset).top(0).w(shellWidth).h(shellHeight)
        .rounded(outerRadius).border_1().border_color("#2e2e34").bg("#101012").shadow_lg()
        .child(div().absolute().left(edgeInset).top(edgeInset).w(shellWidth - 2 * edgeInset).h(shellHeight - 2 * edgeInset)
          .rounded(Math.max(1, outerRadius - edgeInset)).bg("#171719")
          .child(div().absolute().left(bezel - edgeInset - 1).top(bezel - edgeInset - 1).w(screenW).h(screenH)
            .rounded(innerRadius).overflow_hidden().bg("#000000").child(screen))))
      .child(div().absolute().left(buttonInset).top(shellHeight * 0.16).w(sideButtonThickness)
        .h(actionHeight).rounded_l_sm().bg("#000000"))
      .child(div().absolute().left(buttonInset).top(shellHeight * 0.24).w(sideButtonThickness)
        .h(volumeHeight).rounded_l_sm().bg("#000000"))
      .child(div().absolute().left(buttonInset).top(shellHeight * 0.33).w(sideButtonThickness)
        .h(volumeHeight).rounded_l_sm().bg("#000000"))
      .child(div().absolute().right(buttonInset).top(shellHeight * 0.24).w(sideButtonThickness)
        .h(powerHeight).rounded_r_sm().bg("#000000"));

    return v_flex().id("herdr-sim").relative().size_full().bg(t.background).p(PAD).gap(PAD)
      .on_size_change((size, cx) => { this.size = size; cx.notify(); })
      .on_mouse_down("left", (_e, cx) => {
        if (this.picking) {
          this.picking = false;
          cx.notify();
        }
      })
      .child(h_flex().h(HEADER).flex_none().items_center().justify_between().gap(8)
        .child(this.selector(t).flex_1().min_w(120).max_w(200))
        .child(this.toolbar(t)))
      .when(this.showMetrics && Boolean(this.metrics), (el) => el.child(
        h_flex().items_center().gap(8).px(8).py(5).rounded(6).bg(t.surface)
          .child(div().flex_1().text_size(10).text_color(t.muted).child(
            `${this.metrics.codec} ${this.metrics.width ?? "?"}×${this.metrics.height ?? "?"} · ${this.metrics.decoder} · ${this.metrics.sourceFps === null ? "FPS n/a" : `${this.metrics.sourceFps.toFixed(1)} FPS`} · dec ${this.metrics.framesDecoded} · pres ${this.metrics.framesPresented ?? 0} · drop ${this.metrics.framesDropped}`
          ))
          .child(Button.new("sim-export").h(22).px(8).rounded(4).bg(t.raised).text_color(t.foreground).text_size(10)
            .on_click((_e, cx) => this.exportMetrics(cx))
            .child(this.metricsExported ? "…" : "Exportar"))
      ))
      .when(Boolean(ready && this.showTextBar), (el) => el.child(
        h_flex().items_center().gap(6)
          .child(div().flex_1().min_w(0).h(30).px(8).flex().items_center().rounded(6)
            .border_1().border_color(t.input).bg(t.background)
            .child(Input.new(this.textInput).h_full().text_size(11.5).text_color(t.foreground)))
          .child(this.toolBtn(t, "sim-send-text", "send", "Enviar texto", true, (cx) => this.sendTypedText(cx)))
      ))
      .child(v_flex().flex_1().min_h(0).overflow_hidden().items_center().justify_center()
        .child(phone))
      .when(this.picking, (el) => el.child(this.menu(t)));
  }
}
