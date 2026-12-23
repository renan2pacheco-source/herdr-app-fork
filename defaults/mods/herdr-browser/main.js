import { View, div, svg, shmSurface } from "gpui-kit";
import { Button, h_flex, Input, InputState, v_flex } from "gpui-base";
import { checking, exec, focused, nextCommand, panes, props, run, setShared, shared, spaces, theme, window } from "herdr";
import {
  canPollBrowser,
  PendingRpcDrain,
  withConsumerId,
  shouldPollTabList,
  frameCaptureParams,
  shouldRequestFrameCapture,
  shouldSyncActiveTab,
  ViewportSyncQueue,
} from "./frame-polling.js";
import {
  activeTabForProfile,
  isProfileForSpace,
  profileIdForSpace,
  tabsForProfile,
  workspaceResultIsCurrent,
} from "./workspace.js";

function activeSpaceId() {
  return spaces().find((space) => space.active)?.id || "local";
}

function workspaceProfileName(spaceId) {
  return `Herdr workspace ${spaceId}`;
}

function profileChoiceKey(spaceId) {
  return `browser.profile:${spaceId}`;
}

function activeTabKey(spaceId, profileId) {
  return `browser.active-tab:${spaceId}:${profileId}`;
}

function uiIcon(name, color, size = 14) {
  return svg(`icons/ui/${name}.svg`).size(size).text_color(color);
}

function normalizeBrowserUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "https://www.google.com";
  const lower = s.toLowerCase();
  if (
    lower.startsWith("about:")
    || lower.startsWith("data:")
    || lower.startsWith("javascript:")
    || lower.startsWith("blob:")
  ) {
    return s;
  }
  if (lower.startsWith("file://")) return `file://${s.slice(7)}`;
  if (lower.startsWith("file:/")) return `file:///${s.slice(6).replace(/^\/+/, "")}`;
  if (s.includes("://")) return s;
  const authority = s.split("/")[0] || s;
  const hostOnly = authority.startsWith("[")
    ? (authority.split("]")[0] || authority).replace(/^\[/, "")
    : (authority.split(":")[0] || authority);
  const hostLower = hostOnly.toLowerCase();
  if (
    hostLower === "localhost"
    || hostLower.endsWith(".localhost")
    || hostLower === "127.0.0.1"
    || hostLower.startsWith("127.")
    || hostLower === "0.0.0.0"
    || hostLower === "::1"
    || authority === "::1"
    || hostLower.startsWith("192.168.")
    || hostLower.startsWith("10.")
    || hostLower.endsWith(".local")
    || hostLower.includes(".ts.net")
  ) {
    return `http://${s}`;
  }
  if (s.includes(" ") || (!authority.includes(".") && !authority.includes(":"))) {
    return `https://www.google.com/search?q=${encodeURIComponent(s)}`;
  }
  return `https://${s}`;
}

const VIEWPORT_PRESETS = [
  { id: "desktop", label: "Desktop (1280×800)", w: 1280, h: 800, mobile: false },
  { id: "wide", label: "Desktop Largo (1440×900)", w: 1440, h: 900, mobile: false },
  { id: "iphone", label: "iPhone 15 (390×844)", w: 390, h: 844, mobile: true },
  { id: "pixel", label: "Pixel 8 (412×915)", w: 412, h: 915, mobile: true },
  { id: "ipad", label: "iPad (768×1024)", w: 768, h: 1024, mobile: false },
];

export default class HerdrBrowser extends View {
  init(_props, cx) {
    this.workspaceBound = Boolean(props()?.pane);
    this.workspaceId = activeSpaceId();
    this.workspaceGeneration = 1;
    this.workspaceProfileId = profileIdForSpace(this.workspaceId);
    this.profileChoiceStorageKey = profileChoiceKey(this.workspaceId);
    const savedProfileId = shared(this.profileChoiceStorageKey);
    this.profileId = isProfileForSpace(savedProfileId, this.workspaceProfileId)
      ? savedProfileId
      : this.workspaceProfileId;
    this.activeTabStorageKey = activeTabKey(this.workspaceId, this.profileId);
    this.tabs = [];
    this.workspaceTabs = [];
    this.activeTabId = null;
    this.profiles = [];
    this.zoom = 1.0;
    this.appearance = "system";
    this.viewportLabel = "Desktop";
    this.statusMsg = null;
    this.error = null;
    this.lastSyncedUrl = "";
    this.lastServerActiveId = null;
    this.urlEditing = false;

    this.menuOpen = false;
    this.submenu = null; // "viewport" | "appearance" | null
    this.modal = null;   // "cookies" | "profiles" | "extensions" | "history" | "settings" | null
    this.findOpen = false;
    this.findStatus = null;
    this.drawMode = false;
    this.strokes = [];
    this.activeStroke = null;
    this.pendingPassword = null;
    this.ignoredPasswordEvents = new Set();
    this.pickedElement = null;

    this.cookieSources = [];
    this.selectedCookieSource = null;
    this.historyItems = [];
    this.extensions = [];
    this.settings = { home_page: "https://www.google.com", appearance: "system", engine: "webkit" };

    this.viewportFocus = cx.focus_handle();
    this.pickingElement = false;
    this.lastMouseMoveAt = 0;
    this.lastMousePt = null;
    this.pointerDownInViewport = false;
    this.pointerDownPt = null;
    this.pointerDragged = false;
    this.hidpi = false;
    this.lastInteractionAt = Date.now();
    this.selectMenu = null;
    this.pendingDialog = null;
    this.lastFrameSig = "";
    this.lastFrameSeq = 0;
    this.lastFrameAt = 0;
    this.historySeq = 0;

    this.urlInput = InputState.new({ value: "https://www.google.com", placeholder: "Digite um endereço ou pesquise…" });
    this.urlInput.on("focus", () => { this.urlEditing = true; });
    this.urlInput.on("blur", () => { this.urlEditing = false; });
    this.urlInput.on("submit", (_e, cx) => {
      this.urlEditing = false;
      this.navigate(this.urlInput.value(), cx);
    });

    this.findInput = InputState.new({ value: "", placeholder: "Localizar na página…" });
    this.findInput.on("submit", (_e, cx) => this.runFind(true, cx));

    this.historyQuery = InputState.new({ value: "", placeholder: "Filtrar histórico…" });
    this.historyQuery.on("change", (_e, cx) => {
      const seq = ++this.historySeq;
      cx.timer.after(150, (cx) => {
        if (seq === this.historySeq) this.loadHistory(cx);
      });
    });

    this.dialogInput = InputState.new({ value: "", placeholder: "Resposta…" });
    this.dialogInput.on("submit", (_e, cx) => this.answerDialog(true, cx));

    this.cookieDomain = InputState.new({ value: "", placeholder: "Domínio (ex.: github.com)" });
    this.cookieDomain.on("submit", (_e, cx) => this.importCookies(cx));
    this.cookieFilePath = InputState.new({ value: "", placeholder: "Ou caminho Netscape cookies.txt" });
    this.profileName = InputState.new({ value: "", placeholder: "Nome do novo perfil" });
    this.profileName.on("submit", (_e, cx) => this.createProfile(cx));
    this.extName = InputState.new({ value: "", placeholder: "Nome do script" });
    this.extPath = InputState.new({ value: "", placeholder: "/caminho/script.user.js" });
    this.extPath.on("submit", (_e, cx) => this.addExtension(cx));
    this.homeInput = InputState.new({ value: "https://www.google.com", placeholder: "Página inicial" });
    this.homeInput.on("submit", (_e, cx) => this.saveSettings(cx));

    this.viewSize = { width: 1280, height: 800 };
    this.customViewport = false;
    this.lastViewportSync = "";
    this.browserBin = null;
    this.scrollPending = [];
    this.scrollInFlight = false;
    this.pendingMove = null;
    this.viewportRetry = new Map();
    this.viewportSyncSeq = 0;
    this.viewportQueue = new ViewportSyncQueue(
      (request) => this.fastRpc(
        "tab.viewport",
        {
          tab_id: request.tabId,
          width: request.width,
          height: request.height,
          mobile: request.mobile,
          scale: request.scale,
        },
        [
          "viewport",
          String(request.width),
          String(request.height),
          "--scale",
          String(request.scale),
          ...(request.mobile ? ["--mobile"] : []),
          "--tab",
          request.tabId,
        ],
      ),
      (request, updated, error) => this.finishViewportSync(request, updated, error),
      (request) => !this.closed && (
        !request.automatic
        || (
          !this.customViewport
          && request.tabId === this.activeTabId
          && !this.activeTab()?.mobile
        )
      ),
    );
    this.activateSeq = 0;
    this.inputChain = Promise.resolve();
    this.closed = false;
    this.consumerId = null;
    this.lastConsumerRenewAt = 0;
    this.rpcDrain = new PendingRpcDrain();
    this.focusGen = 0;
    this.desiredFocus = null;
    this.pendingFocusIntent = null;
    this.syncedFocus = null;
    this.focusFlushRunning = false;

    const initialUrl = props()?.url || "https://www.google.com";
    this.pollTick = 0;
    this.pollBusy = false;
    this.eventsPollBusy = false;
    this.lastTabsSig = "";
    this.boot(initialUrl, cx);
    this.startPolling(cx);
    if (!checking?.()) {
      this.listenCommands(cx);
    }
  }

  listenCommands(cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        const cmd = await nextCommand().catch(() => null);
        if (!cmd || this.closed) break;
        if (cmd === "focus") {
          if (activeSpaceId() !== this.workspaceId) continue;
          const workspaceId = this.workspaceId;
          const workspaceGeneration = this.workspaceGeneration;
          const myPaneId = props()?.pane;
          const me = (panes?.() || []).find((p) => (myPaneId ? p.pane === myPaneId : p.mod === "herdr-browser"));
          if (me) {
            run("tab.select", { id: me.tab });
            run("pane.focus", { pane: me.pane });
          }
          this.viewportFocus.focus();
          const list = await this.fastRpc("tab.list", {}, ["tabs"]).catch(() => null);
          if (Array.isArray(list)
            && this.isCurrentWorkspace(workspaceId, workspaceGeneration)
            && activeSpaceId() === workspaceId) {
            this.workspaceTabs = list.filter((tab) => this.profiles.some((profile) => profile.id === tab.profile_id));
            this.tabs = tabsForProfile(this.workspaceTabs, this.profileId);
            this.activeTabId = activeTabForProfile(this.tabs, this.profileId, shared(this.activeTabStorageKey));
            this.lastServerActiveId = this.tabs.find((tab) => tab.active)?.id || this.lastServerActiveId;
            if (this.activeTabId) setShared(this.activeTabStorageKey, this.activeTabId);
            this.syncUrlFromActive(cx, true);
          }
          cx.notify();
        }
      }
    });
  }

  async rpc(cmdArgs) {
    let res;
    if (this.browserBin !== "sh") {
      try {
        res = await exec("herdr-browser", cmdArgs);
        this.browserBin = "direct";
      } catch {
        this.browserBin = "sh";
      }
    }
    if (!res) {
      res = await exec("sh", [
        "-c",
        'PATH="$HOME/.local/bin:$PATH" exec herdr-browser "$@"',
        "sh",
        ...cmdArgs,
      ]);
    }
    if (res.code !== 0) {
      throw new Error(res.stderr || res.stdout || `herdr-browser exit ${res.code}`);
    }
    return res.stdout ? JSON.parse(res.stdout) : null;
  }

  async fastRpc(method, params, cliFallbackArgs) {
    if (this.closed && method !== "consumer.release") {
      throw new Error("browser pane is closed");
    }
    if (!this.consumerId && method !== "consumer.acquire" && method !== "consumer.release") {
      throw new Error("browser consumer lease is missing");
    }
    const boundParams = method === "consumer.acquire" || method === "consumer.release"
      ? (params || {})
      : withConsumerId(params || {}, this.consumerId);
    const cliFallbackAllowed = !method.startsWith("consumer.") && method !== "tab.focus";
    const tracked = method !== "consumer.acquire" && method !== "consumer.release";
    const endRpc = tracked ? this.rpcDrain.begin() : null;
    try {
      if (typeof globalThis.__herdrBrowserRpc === "function") {
        try {
          return await globalThis.__herdrBrowserRpc(method, boundParams);
        } catch (err) {
          const msg = String(err && err.message ? err.message : err);
          if (!msg.includes("daemon_not_running") || !cliFallbackArgs || !cliFallbackAllowed) {
            throw err;
          }
        }
      }
      if (!cliFallbackArgs || !cliFallbackAllowed) {
        throw new Error("daemon_not_running");
      }
      return await this.rpc(cliFallbackArgs);
    } finally {
      endRpc?.();
    }
  }

  enqueueInput(fn) {
    // A new queue entry seals the previous move before a button or key.
    this.pendingMove = null;
    const next = this.inputChain.then(fn, fn);
    this.inputChain = next.catch(() => {});
    return next;
  }

  sendMouse(kind, pt, button, tabId) {
    this.lastInteractionAt = Date.now();
    const x = Math.round(pt.x);
    const y = Math.round(pt.y);
    const b = button ?? 0;
    return this.enqueueInput(() =>
      this.fastRpc(
        "page.mouse",
        { tab_id: tabId, kind, x, y, button: b },
        ["mouse", kind, String(x), String(y), "--button", String(b), "--tab", tabId],
      )
    ).catch(() => {});
  }

  sendMouseMove(pt, tabId) {
    this.lastInteractionAt = Date.now();
    const x = Math.round(pt.x);
    const y = Math.round(pt.y);
    if (this.pendingMove && this.pendingMove.tabId === tabId) {
      this.pendingMove.x = x;
      this.pendingMove.y = y;
      return;
    }
    const move = { x, y, tabId };
    const sent = this.enqueueInput(() => {
      if (this.pendingMove === move) this.pendingMove = null;
      return this.fastRpc(
        "page.mouse",
        { tab_id: tabId, kind: "move", x: move.x, y: move.y, button: 0 },
        ["mouse", "move", String(move.x), String(move.y), "--tab", tabId],
      );
    });
    this.pendingMove = move;
    return sent.catch(() => {});
  }

  sendKey(kind, key, tabId, mods = 0) {
    this.lastInteractionAt = Date.now();
    return this.enqueueInput(() =>
      this.fastRpc(
        "page.key",
        { tab_id: tabId, kind, key, mods },
        ["key", kind, key, "--tab", tabId],
      )
    ).catch(() => {});
  }

  async queueScroll(x, y, dx, dy, tabId) {
    if (this.closed) return;
    this.lastInteractionAt = Date.now();
    const tail = this.scrollPending[this.scrollPending.length - 1];
    if (tail && tail.tabId === tabId) {
      tail.x = x;
      tail.y = y;
      tail.dx += dx;
      tail.dy += dy;
    } else {
      this.scrollPending.push({ x, y, dx, dy, tabId });
    }
    if (this.scrollInFlight) return;
    while (this.scrollPending.length && !this.closed) {
      const s = this.scrollPending.shift();
      if (s.dx === 0 && s.dy === 0) continue;
      this.scrollInFlight = true;
      try {
        await this.fastRpc(
          "page.scroll",
          { tab_id: s.tabId, x: s.x, y: s.y, dx: s.dx, dy: s.dy },
          ["scroll", String(s.x), String(s.y), String(s.dx), String(s.dy), "--tab", s.tabId],
        );
      } catch {
        // Ignore transient scroll RPC errors
      } finally {
        this.scrollInFlight = false;
      }
    }
  }

  boot(initialUrl, cx) {
    const workspaceId = this.workspaceId;
    const workspaceGeneration = this.workspaceGeneration;
    cx.spawn(async (cx) => {
      try {
        if (!this.consumerId) {
          let lease;
          try {
            lease = await this.fastRpc("consumer.acquire", {}, ["consumer", "acquire"]);
          } catch (err) {
            if (!String(err?.message || err).includes("daemon_not_running") || this.closed) throw err;
            await this.rpc(["tabs"]);
            lease = await this.fastRpc("consumer.acquire", {}, ["consumer", "acquire"]);
          }
          this.consumerId = lease?.consumer_id || null;
          if (!this.consumerId) throw new Error("browser consumer lease was not acquired");
          if (this.closed) {
            if (this.consumerId) await this.fastRpc("consumer.release", { consumer_id: this.consumerId }, ["consumer", "release", this.consumerId]).catch(() => {});
            this.consumerId = null;
            return;
          }
        }
        await this.loadWorkspaceState(initialUrl, workspaceId, workspaceGeneration, cx);
      } catch (err) {
        if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        this.error = `Erro ao iniciar herdr-browser: ${String(err)}`;
      }
      cx.notify();
    });
  }

  async loadWorkspaceState(initialUrl, workspaceId, workspaceGeneration, cx) {
    const [cfg, profs, list] = await Promise.all([
      this.fastRpc("settings.get", {}, ["settings"]).catch(() => null),
      this.fastRpc("profile.list", {}, ["profile", "list"]).catch(() => null),
      this.fastRpc("tab.list", {}, ["tabs"]),
    ]);
    if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
    if (cfg) {
      this.settings = cfg;
      this.appearance = cfg.appearance || "system";
      this.homeInput.set_value(cfg.home_page || "https://www.google.com");
    }
    const knownProfiles = Array.isArray(profs) ? profs : [];
    const baseProfile = knownProfiles.find((profile) => profile.id === this.workspaceProfileId);
    const ownerName = workspaceProfileName(workspaceId);
    if (baseProfile && baseProfile.name !== ownerName) {
      throw new Error("ID de perfil do workspace já pertence a outro perfil; falha fechada para evitar compartilhar cookies.");
    }
    if (!baseProfile) {
      await this.fastRpc(
        "profile.create",
        { id: this.workspaceProfileId, name: ownerName },
        ["profile", "create", this.workspaceProfileId, ownerName],
      );
      if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
    }
    const prefix = `${ownerName} / `;
    const ownProfiles = knownProfiles.filter((profile) => isProfileForSpace(profile.id, this.workspaceProfileId));
    if (ownProfiles.some((profile) => profile.id !== this.workspaceProfileId && !profile.name.startsWith(prefix))) {
      throw new Error("Perfil de workspace incompatível; falha fechada para não abrir dados de outro perfil.");
    }
    if (!ownProfiles.some((profile) => profile.id === this.workspaceProfileId)) {
      ownProfiles.unshift({ id: this.workspaceProfileId, name: ownerName });
    }
    this.profiles = ownProfiles;
    if (!ownProfiles.some((profile) => profile.id === this.profileId)) {
      this.profileId = this.workspaceProfileId;
      setShared(this.profileChoiceStorageKey, this.profileId);
    }
    this.activeTabStorageKey = activeTabKey(workspaceId, this.profileId);
    this.workspaceTabs = Array.isArray(list)
      ? list.filter((tab) => this.profiles.some((profile) => profile.id === tab.profile_id))
      : [];
    this.tabs = tabsForProfile(this.workspaceTabs, this.profileId);
    this.activeTabId = activeTabForProfile(this.tabs, this.profileId, shared(this.activeTabStorageKey));
    this.lastServerActiveId = this.tabs.find((tab) => tab.active)?.id || null;
    if (this.activeTabId) {
      setShared(this.activeTabStorageKey, this.activeTabId);
    } else {
      if (this.closed) return;
      const startUrl = initialUrl || cfg?.home_page || "https://www.google.com";
      const tab = await this.fastRpc(
        "tab.create",
        { url: normalizeBrowserUrl(startUrl), profile_id: this.profileId, show: false },
        ["open", startUrl, "--profile", this.profileId],
      );
      if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
      if (tab?.profile_id === this.profileId) {
        this.tabs = [tab];
        this.workspaceTabs = [...this.workspaceTabs, tab];
        this.activeTabId = tab.id;
        this.lastServerActiveId = tab.id;
        setShared(this.activeTabStorageKey, tab.id);
      }
    }
    this.syncUrlFromActive(cx, true);
    this.syncViewportToPane(this.viewSize);
  }

  syncWorkspace(cx) {
    if (this.workspaceBound || this.closed || checking?.()) return;
    const nextSpaceId = activeSpaceId();
    if (nextSpaceId === this.workspaceId) return;
    this.workspaceId = nextSpaceId;
    this.workspaceGeneration++;
    this.activateSeq++;
    this.viewportSyncSeq++;
    this.workspaceProfileId = profileIdForSpace(nextSpaceId);
    this.profileChoiceStorageKey = profileChoiceKey(nextSpaceId);
    const savedProfileId = shared(this.profileChoiceStorageKey);
    this.profileId = isProfileForSpace(savedProfileId, this.workspaceProfileId)
      ? savedProfileId
      : this.workspaceProfileId;
    this.activeTabStorageKey = activeTabKey(nextSpaceId, this.profileId);
    this.tabs = [];
    this.workspaceTabs = [];
    this.activeTabId = null;
    this.lastServerActiveId = null;
    this.lastTabsSig = "";
    this.lastSyncedUrl = "";
    this.error = null;
    this.boot(this.settings?.home_page || "https://www.google.com", cx);
  }

  isCurrentWorkspace(workspaceId, generation) {
    return !this.closed && workspaceResultIsCurrent(
      workspaceId,
      generation,
      this.workspaceId,
      this.workspaceGeneration,
    );
  }

  startPolling(cx) {
    cx.timer.every(16, (cx) => {
      const workspaceId = this.workspaceId;
      const workspaceGeneration = this.workspaceGeneration;
      if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration) ||
          !canPollBrowser({ closed: this.closed, hasConsumer: Boolean(this.consumerId) })) return;
      this.pollTick++;
      if (this.consumerId && Date.now() - this.lastConsumerRenewAt >= 500) {
        this.lastConsumerRenewAt = Date.now();
        const consumerId = this.consumerId;
        this.fastRpc("consumer.renew", { consumer_id: consumerId }, ["consumer", "renew", consumerId])
          .then((result) => {
            if (!result?.renewed && this.consumerId === consumerId) {
              this.consumerId = null;
              this.error = "Lease do navegador expirou; reabra o painel para reconectar.";
              cx.notify();
            }
          })
          .catch(() => {});
      }
      this.syncFocusState(this.activeTab(), this.currentMosaicPane());
      if (window()?.visible === false || activeSpaceId() !== workspaceId) return;
      const overlayOpen = this.menuOpen || Boolean(this.modal);
      const tab = this.activeTab();
      const hasBridge = typeof globalThis.__herdrBrowserRpc === "function";
      const myPaneId = props()?.pane;
      const paneList = panes?.() || [];
      const pane = paneList.find((p) => myPaneId ? p.pane === myPaneId : p.mod === "herdr-browser");
      const frameCaptureVisible = shouldRequestFrameCapture({
        windowVisible: window()?.visible !== false,
        paneTab: pane?.tab,
        focusedTab: focused?.()?.tab,
        paneZoomed: Boolean(pane?.zoomed),
        hasZoomedSibling: paneList.some((p) => p.tab === pane?.tab && p.zoomed),
      });
      const active = frameCaptureVisible && Boolean(
        tab?.is_loading
        || this.drawMode
        || this.pickingElement
        || Boolean(this.pendingDialog)
        || (Date.now() - this.lastInteractionAt < 1500)
        || (Date.now() - this.lastFrameAt < 600)
      );
      const checkTabs = shouldPollTabList({ visible: true, active, hasBridge, pollTick: this.pollTick });
      const checkEvents = this.pickingElement
        || Boolean(this.selectMenu)
        || Boolean(this.pendingDialog)
        || this.pollTick % 6 === 0;
      if (checkTabs && !this.pollBusy) {
        this.pollBusy = true;
        cx.spawn(async (cx) => {
          try {
            const list = await this.fastRpc(
              "tab.list",
              frameCaptureParams({ frameCaptureVisible, active }),
              ["tabs"],
            );
            if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
            if (Array.isArray(list)) {
              this.workspaceTabs = list.filter((tab) => this.profiles.some((profile) => profile.id === tab.profile_id));
              const ownTabs = tabsForProfile(this.workspaceTabs, this.profileId);
              const nextActiveId = activeTabForProfile(ownTabs, this.profileId, shared(this.activeTabStorageKey));
              const selected = ownTabs.find((tab) => tab.id === nextActiveId) || null;
              if (selected?.frame_seq > 0 && selected.frame_seq !== this.lastFrameSeq) {
                this.lastFrameSeq = selected.frame_seq;
                this.lastFrameAt = Date.now();
              }
              const nextFrameSig = selected
                ? `${selected.id}|${selected.frame_seq ?? ""}|${selected.is_loading ? 1 : 0}`
                : "";
              if (nextFrameSig !== this.lastFrameSig) {
                this.lastFrameSig = nextFrameSig;
                const localSelected = ownTabs.find((t) => t.id === selected?.id);
                if (localSelected) localSelected.frame_seq = selected.frame_seq;
                cx.notify();
              }
              const metaSig = ownTabs.map((t) => `${t.id}|${t.url}|${t.title}|${t.is_loading}|${t.can_go_back}|${t.can_go_forward}|${t.active}|${t.width}x${t.height}|${t.scale}|${t.zoom}`).join(";");
              if (metaSig !== this.lastTabsSig) {
                this.lastTabsSig = metaSig;
                this.tabs = ownTabs;
                const serverActive = ownTabs.find((tab) => tab.active)?.id || null;
                const tabChanged = Boolean(nextActiveId && nextActiveId !== this.activeTabId);
                if (tabChanged) {
                  this.lastServerActiveId = serverActive || this.lastServerActiveId;
                  this.activeTabId = nextActiveId;
                  setShared(this.activeTabStorageKey, nextActiveId);
                  if (this.selectMenu && this.selectMenu.tab_id !== nextActiveId) {
                    this.selectMenu = null;
                  }
                  if (this.pendingDialog && this.pendingDialog.tab_id !== nextActiveId) {
                    this.pendingDialog = null;
                  }
                  if (shouldSyncActiveTab({
                    tabChanged,
                    customViewport: this.customViewport,
                    tab: ownTabs.find((t) => t.id === nextActiveId),
                  })) {
                    this.syncViewportToPane(this.viewSize);
                  }
                } else if (this.activeTabId && !ownTabs.some((tab) => tab.id === this.activeTabId)) {
                  this.activeTabId = nextActiveId;
                }
                this.syncUrlFromActive(cx, tabChanged);
                cx.notify();
              }
            }
          } catch {
            // Ignore transient poll errors
          } finally {
            this.pollBusy = false;
          }
        });
      }
      if (checkEvents && !this.eventsPollBusy) {
        this.eventsPollBusy = true;
        cx.spawn(async (cx) => {
          try {
            const ev = await this.fastRpc("page.poll_events", {}, ["events"]).catch(() => null);
            if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration) || activeSpaceId() !== workspaceId) return;
            const tab = this.activeTab();
            const pending = ev?.passwords?.find((p) =>
              p.tab_id === tab?.id && !this.ignoredPasswordEvents.has(`${p.tab_id}:${p.submitted_at}`)
            );
            if (pending && pending.origin === new URL(tab.url).origin && pending.page_url === tab.url && Date.now() - pending.submitted_at <= 120_000) {
              this.pendingPassword = pending;
              cx.notify();
            } else if (this.pendingPassword && (
              this.pendingPassword.tab_id !== tab?.id ||
              this.pendingPassword.origin !== new URL(tab?.url || "about:blank").origin ||
              this.pendingPassword.page_url !== tab?.url ||
              Date.now() - this.pendingPassword.submitted_at > 120_000
            )) {
              this.pendingPassword = null;
              cx.notify();
            }
            const picks = ev?.picks?.filter((pick) => pick.tab_id === tab?.id) || [];
            if (picks.length > 0) {
              const pick = picks[picks.length - 1];
              this.pickingElement = false;
              if (pick.cancelled) {
                this.statusMsg = "Captura cancelada";
              } else {
                this.pickedElement = pick;
                if (pick.selector) cx.write_to_clipboard?.(pick.selector);
                this.statusMsg = `Seletor copiado: ${pick.selector}`;
              }
              cx.notify();
            }
            if (ev?.selects?.length > 0) {
              const tabSelects = ev.selects.filter((s) => s.tab_id === tab?.id);
              if (tabSelects.length > 0) {
                this.selectMenu = tabSelects[tabSelects.length - 1];
                cx.notify();
              }
            }
            if (Array.isArray(ev?.dialogs)) {
              const dlg = ev.dialogs.find((d) => d.tab_id === tab?.id) || null;
              const prev = this.pendingDialog;
              const same = Boolean(dlg && prev && dlg.tab_id === prev.tab_id && dlg.kind === prev.kind && dlg.message === prev.message);
              if (dlg && !same) {
                this.pendingDialog = dlg;
                if (dlg.kind === "prompt") {
                  this.dialogInput.set_value(dlg.default_text || "");
                  this.dialogInput.focus();
                }
                cx.notify();
              } else if (!dlg && prev) {
                this.pendingDialog = null;
                cx.notify();
              }
            }
          } catch {
            // Ignore transient poll errors
          } finally {
            this.eventsPollBusy = false;
          }
        });
      }
    });
  }

  activeTab() {
    return this.tabs.find((t) => t.id === this.activeTabId) || this.tabs[0] || null;
  }

  syncUrlFromActive(cx, force = false) {
    const tab = this.activeTab();
    if (tab && tab.url && (force || (!this.urlEditing && tab.url !== this.lastSyncedUrl))) {
      this.lastSyncedUrl = tab.url;
      this.urlInput.set_value(tab.url);
      this.zoom = tab.zoom || 1.0;
    }
  }

  activateTab(tabId, cx) {
    if (!tabsForProfile(this.tabs, this.profileId).some((tab) => tab.id === tabId)) return;
    const workspaceId = this.workspaceId;
    const workspaceGeneration = this.workspaceGeneration;
    const previousServerId = this.lastServerActiveId;
    const seq = ++this.activateSeq;
    this.activeTabId = tabId;
    setShared(this.activeTabStorageKey, tabId);
    this.lastViewportSync = "";
    this.viewportRetry.clear();
    cx.spawn(async (cx) => {
      try {
        await this.fastRpc("tab.activate", { tab_id: tabId }, ["switch", tabId]);
        if (seq !== this.activateSeq || !this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        this.lastServerActiveId = tabId;
        this.error = null;
      } catch (err) {
        if (seq !== this.activateSeq || !this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        this.activeTabId = previousServerId;
        this.lastServerActiveId = previousServerId;
        setShared(this.activeTabStorageKey, previousServerId);
        this.error = String(err);
        this.syncUrlFromActive(cx, true);
      }
      cx.notify();
    });
  }

  switchTab(tabId, cx) {
    this.activateTab(tabId, cx);
    this.urlEditing = false;
    const nextTab = this.activeTab();
    if (nextTab && typeof nextTab.zoom === "number") {
      this.zoom = nextTab.zoom;
    }
    this.syncUrlFromActive(cx, true);
    this.syncViewportToPane(this.viewSize);
    cx.notify();
  }

  navigate(url, cx) {
    this.lastInteractionAt = Date.now();
    const tab = this.activeTab();
    const target = (url || "").trim();
    if (!target) return;
    const workspaceId = this.workspaceId;
    const workspaceGeneration = this.workspaceGeneration;
    this.error = null;
    cx.spawn(async (cx) => {
      try {
        if (!tab) {
          const created = await this.fastRpc(
            "tab.create",
            { url: normalizeBrowserUrl(target), profile_id: this.profileId, show: false },
            ["open", target, "--profile", this.profileId],
          );
          if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
          if (created) {
            if (created.profile_id !== this.profileId) return;
            this.tabs.push(created);
            this.workspaceTabs.push(created);
            this.activeTabId = created.id;
            setShared(this.activeTabStorageKey, created.id);
          }
        } else {
          await this.fastRpc(
            "tab.goto",
            { tab_id: tab.id, url: normalizeBrowserUrl(target) },
            ["goto", target, "--tab", tab.id],
          );
          if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        }
      } catch (err) {
        if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        this.error = String(err);
      }
      cx.notify();
    });
  }

  newTab(cx) {
    const workspaceId = this.workspaceId;
    const workspaceGeneration = this.workspaceGeneration;
    cx.spawn(async (cx) => {
      try {
        const startUrl = this.settings.home_page || "https://www.google.com";
        const created = await this.fastRpc(
          "tab.create",
          { url: normalizeBrowserUrl(startUrl), profile_id: this.profileId, show: false },
          ["open", startUrl, "--profile", this.profileId],
        );
        if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        if (created) {
          if (created.profile_id !== this.profileId) return;
          this.tabs.push(created);
          this.workspaceTabs.push(created);
          this.activeTabId = created.id;
          this.lastServerActiveId = created.id;
          setShared(this.activeTabStorageKey, created.id);
          this.urlEditing = false;
          this.syncUrlFromActive(cx, true);
          this.syncViewportToPane(this.viewSize);
        }
      } catch (err) {
        if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        this.error = String(err);
      }
      cx.notify();
    });
  }

  closeTab(tabId, cx) {
    if (!tabsForProfile(this.tabs, this.profileId).some((tab) => tab.id === tabId)) return;
    const workspaceId = this.workspaceId;
    const workspaceGeneration = this.workspaceGeneration;
    cx.spawn(async (cx) => {
      await this.fastRpc("tab.close", { tab_id: tabId }, ["close", tabId]).catch(() => {});
      if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
      this.tabs = this.tabs.filter((t) => t.id !== tabId);
      this.workspaceTabs = this.workspaceTabs.filter((t) => t.id !== tabId);
      if (this.activeTabId === tabId) {
        const nextId = this.tabs[this.tabs.length - 1]?.id || null;
        this.activeTabId = nextId;
        this.lastServerActiveId = nextId;
        setShared(this.activeTabStorageKey, nextId);
        this.urlEditing = false;
        this.syncUrlFromActive(cx, true);
      }
      cx.notify();
    });
  }

  tabAction(cmd, extraArgs = [], cx) {
    this.lastInteractionAt = Date.now();
    const tab = this.activeTab();
    if (!tab) return;
    const cliArgs = [cmd, "--tab", tab.id, ...extraArgs];
    cx.spawn(async (cx) => {
      try {
        if (cmd === "back" || cmd === "forward" || cmd === "stop" || cmd === "devtools") {
          await this.fastRpc(`tab.${cmd}`, { tab_id: tab.id }, cliArgs);
        } else if (cmd === "reload") {
          await this.fastRpc("tab.reload", { tab_id: tab.id, hard: extraArgs.includes("--hard") }, cliArgs);
        } else if (cmd === "zoom") {
          await this.fastRpc("tab.zoom", { tab_id: tab.id, zoom: Number(extraArgs[0]) || 1.0 }, cliArgs);
        } else if (cmd === "viewport") {
          const scaleIdx = extraArgs.indexOf("--scale");
          const scale = scaleIdx >= 0 ? (Number(extraArgs[scaleIdx + 1]) || (this.hidpi ? 2.0 : 1.0)) : (this.hidpi ? 2.0 : 1.0);
          this.lastViewportSync = "";
          this.viewportRetry.clear();
          this.viewportQueue.enqueue({
            key: `manual:${tab.id}:${Date.now()}:${Math.random()}`,
            tabId: tab.id,
            width: Number(extraArgs[0]) || 1280,
            height: Number(extraArgs[1]) || 800,
            mobile: extraArgs.includes("--mobile"),
            scale,
            automatic: false,
            syncSeq: ++this.viewportSyncSeq,
          });
        } else {
          await this.rpc(cliArgs);
        }
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  runFind(forward, cx) {
    const tab = this.activeTab();
    const q = this.findInput.value();
    if (!tab) return;
    cx.spawn(async (cx) => {
      const args = ["find", q, "--tab", tab.id];
      if (!forward) args.push("--prev");
      const status = await this.fastRpc("page.find", { tab_id: tab.id, query: q, forward }, args).catch(() => null);
      this.findStatus = status && typeof status.total_matches === "number" ? status : null;
      cx.notify();
    });
  }

  setZoom(nextZoom, cx) {
    const clamped = Math.max(0.5, Math.min(2.5, Math.round(nextZoom * 10) / 10));
    this.zoom = clamped;
    this.tabAction("zoom", [String(clamped)], cx);
  }

  setViewport(preset, cx) {
    this.viewportLabel = preset.label.split(" ")[0];
    this.customViewport = preset.id !== "desktop";
    this.menuOpen = false;
    this.submenu = null;
    const w = preset.id === "desktop" && this.viewSize.width > 200 ? Math.round(this.viewSize.width) : preset.w;
    const h = preset.id === "desktop" && this.viewSize.height > 200 ? Math.round(this.viewSize.height) : preset.h;
    const scale = this.hidpi ? 2.0 : 1.0;
    const args = [String(w), String(h), "--scale", String(scale)];
    if (preset.mobile) args.push("--mobile");
    this.tabAction("viewport", args, cx);
  }

  syncViewportToPane(size) {
    if (this.customViewport || this.closed) return;
    const tab = this.activeTab();
    if (!tab || tab.mobile) return;
    const w = Math.max(320, Math.round(size.width));
    const h = Math.max(240, Math.round(size.height));
    const scale = this.hidpi ? 2.0 : 1.0;
    const key = `${tab.id}:${w}x${h}@${scale}`;
    if (
      key === this.lastViewportSync
      || (Math.abs((tab.width || 0) - w) < 4 && Math.abs((tab.height || 0) - h) < 4 && Math.abs((tab.scale || 1.0) - scale) < 0.05)
    ) {
      return;
    }
    const attempts = this.viewportRetry.get(key) || 0;
    if (attempts >= 2) return;
    this.viewportRetry.set(key, attempts + 1);
    this.lastViewportSync = key;
    const request = {
      key,
      tabId: tab.id,
      width: w,
      height: h,
      scale,
      syncSeq: ++this.viewportSyncSeq,
    };
    request.automatic = true;
    request.mobile = false;
    this.viewportQueue.enqueue(request);
  }

  finishViewportSync(request, updated, error) {
    if (error) {
      if (this.lastViewportSync === request.key) this.lastViewportSync = "";
      this.error = String(error);
    } else {
      this.viewportRetry.delete(request.key);
    }
    if (
      updated
      && request.syncSeq === this.viewportSyncSeq
      && this.activeTabId === request.tabId
      && updated.id === request.tabId
    ) {
      const currentTab = this.tabs.find((item) => item.id === request.tabId);
      if (currentTab) {
        currentTab.width = updated.width || request.width;
        currentTab.height = updated.height || request.height;
        if (updated.phys_width) currentTab.phys_width = updated.phys_width;
        if (updated.phys_height) currentTab.phys_height = updated.phys_height;
        currentTab.scale = updated.scale || request.scale;
      }
    }
  }

  selectOption(opt, cx) {
    const menu = this.selectMenu;
    if (!menu || opt?.disabled) return;
    this.selectMenu = null;
    cx.notify();
    const value = String(opt.value ?? opt.label ?? "");
    cx.spawn(async (cx) => {
      try {
        await this.fastRpc(
          "page.select_option",
          { tab_id: menu.tab_id, select_id: menu.select_id, index: opt.index },
          ["select", String(opt.index), value, "--tab", menu.tab_id],
        );
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  dismissSelect(cx) {
    const menu = this.selectMenu;
    if (!menu) return;
    this.selectMenu = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.fastRpc(
          "page.dismiss_select",
          { tab_id: menu.tab_id },
          ["dismiss-select", "--tab", menu.tab_id],
        );
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  answerDialog(accept, cx) {
    const dlg = this.pendingDialog;
    if (!dlg) return;
    this.pendingDialog = null;
    cx.notify();
    const isPrompt = dlg.kind === "prompt";
    const text = isPrompt ? this.dialogInput.value() : "";
    cx.spawn(async (cx) => {
      try {
        if (accept) {
          const args = ["dialog", "accept", "--tab", dlg.tab_id];
          if (isPrompt) args.push("--text", text);
          await this.fastRpc("page.dialog_accept", { tab_id: dlg.tab_id, text }, args);
        } else {
          await this.fastRpc("page.dialog_dismiss", { tab_id: dlg.tab_id }, ["dialog", "dismiss", "--tab", dlg.tab_id]);
        }
      } catch (err) {
        this.error = String(err);
        this.pendingDialog = dlg;
      }
      cx.notify();
    });
  }

  openExternal(cx) {
    this.menuOpen = false;
    const url = this.activeTab()?.url;
    if (!url || (!url.startsWith("http://") && !url.startsWith("https://"))) {
      this.statusMsg = "Aba atual não possui URL http(s) pública";
      cx.notify();
      return;
    }
    cx.spawn(async (cx) => {
      await exec("xdg-open", [url]).catch(() => {});
      cx.notify();
    });
  }

  takeScreenshot(cx, strokes = []) {
    const tab = this.activeTab();
    if (!tab) return;
    const path = `/tmp/herdr-browser-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
    this.error = null;
    const normStrokes = this.normalizeStrokes(strokes, tab);
    cx.spawn(async (cx) => {
      try {
        if (normStrokes.length > 0) {
          await this.fastRpc("page.screenshot", { tab_id: tab.id, path, strokes: normStrokes }, ["screenshot", path, "--tab", tab.id]);
        } else {
          await this.rpc(["screenshot", path, "--tab", tab.id]);
        }
        const clip = await exec("sh", [
          "-c",
          'if command -v wl-copy >/dev/null 2>&1; then wl-copy --type image/png < "$1"; elif command -v xclip >/dev/null 2>&1; then xclip -selection clipboard -t image/png -i "$1"; else exit 1; fi',
          "sh",
          path,
        ]).catch(() => ({ code: 1 }));
        if (clip.code !== 0) {
          cx.write_to_clipboard?.(path);
        }
        this.statusMsg = `Captura salva: ${path}`;
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  clearFind(cx) {
    const tab = this.activeTab();
    this.findOpen = false;
    this.findStatus = null;
    if (tab) {
      this.fastRpc("page.find", { tab_id: tab.id, query: "", forward: true }, ["find", "", "--tab", tab.id]).catch(() => {});
    }
    cx.notify();
  }

  setAppearance(mode, cx) {
    this.appearance = mode;
    this.settings.appearance = mode;
    this.submenu = null;
    this.menuOpen = false;
    cx.spawn(async (cx) => {
      try {
        await this.rpc(["settings", "--appearance", mode]);
        this.statusMsg = `Aparência: ${mode === "system" ? "Sistema" : mode === "light" ? "Claro" : "Escuro"}`;
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  startPick(cx) {
    const tab = this.activeTab();
    this.menuOpen = false;
    if (!tab) return;
    this.pickingElement = true;
    this.statusMsg = "Clique em um elemento na página…";
    cx.spawn(async (cx) => {
      try {
        await this.rpc(["pick", "--tab", tab.id]);
      } catch (err) {
        this.pickingElement = false;
        this.error = String(err);
      }
      cx.notify();
    });
  }

  savePendingPassword(cx) {
    const pw = this.pendingPassword;
    if (!pw) return;
    this.pendingPassword = null;
    cx.spawn(async (cx) => {
      try {
        await this.rpc(["save-password-from-tab", "--tab-id", pw.tab_id, "--origin", pw.origin, "--page-url", pw.page_url, "--submitted-at", String(pw.submitted_at)]);
        this.statusMsg = "Senha salva no Secret Service";
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  dismissPendingPassword(cx) {
    const pw = this.pendingPassword;
    if (pw) {
      this.ignoredPasswordEvents.add(`${pw.tab_id}:${pw.submitted_at}`);
      if (this.ignoredPasswordEvents.size > 50) {
        this.ignoredPasswordEvents.delete(this.ignoredPasswordEvents.values().next().value);
      }
    }
    this.pendingPassword = null;
    cx.notify();
  }

  openModal(name, cx) {
    this.error = null;
    this.menuOpen = false;
    this.submenu = null;
    this.modal = name;
    if (name === "cookies") this.loadCookieSources(cx);
    else if (name === "profiles") this.loadProfiles(cx);
    else if (name === "extensions") this.loadExtensions(cx);
    else if (name === "history") this.loadHistory(cx);
    else if (name === "settings") this.loadSettings(cx);
    cx.notify();
  }

  loadCookieSources(cx) {
    cx.spawn(async (cx) => {
      try {
        const res = await this.rpc(["cookies", "sources"]);
        this.cookieSources = res?.sources || [];
        if (!this.selectedCookieSource && this.cookieSources.length > 0) {
          this.selectedCookieSource = this.cookieSources[0].path;
        }
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  importCookies(cx) {
    const tab = this.activeTab();
    if (!tab) return;
    const netscapePath = this.cookieFilePath.value().trim();
    const domain = this.cookieDomain.value().trim();
    const src = netscapePath || this.selectedCookieSource;
    if (!src) {
      this.error = "Selecione um perfil Firefox ou informe um arquivo cookies.txt";
      cx.notify();
      return;
    }
    const kind = netscapePath ? "netscape" : "firefox";
    const args = ["cookies", kind, "--tab", tab.id, "--source", src];
    if (domain) args.push("--domain", domain);
    cx.spawn(async (cx) => {
      try {
        const res = await this.rpc(args);
        this.statusMsg = `${res?.imported ?? 0} cookies importados`;
        this.modal = null;
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  loadProfiles(cx) {
    const workspaceId = this.workspaceId;
    const workspaceGeneration = this.workspaceGeneration;
    cx.spawn(async (cx) => {
      try {
        const list = await this.rpc(["profile", "list"]);
        if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        if (Array.isArray(list)) {
          const ownerName = workspaceProfileName(workspaceId);
          const prefix = `${ownerName} / `;
          if (list.some((profile) => isProfileForSpace(profile.id, this.workspaceProfileId)
            && (profile.id === this.workspaceProfileId ? profile.name !== ownerName : !profile.name.startsWith(prefix)))) {
            throw new Error("Perfil de workspace incompatível; falha fechada para não misturar dados.");
          }
          this.profiles = list.filter((profile) => isProfileForSpace(profile.id, this.workspaceProfileId));
        }
      } catch (err) {
        if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        this.error = String(err);
      }
      cx.notify();
    });
  }

  switchProfile(profileId, cx) {
    if (!isProfileForSpace(profileId, this.workspaceProfileId)
      || !this.profiles.some((profile) => profile.id === profileId)) return;
    this.historySeq++;
    this.historyItems = [];
    this.pendingPassword = this.pendingDialog = this.selectMenu = null;
    this.profileId = profileId;
    this.profileChoiceStorageKey = profileChoiceKey(this.workspaceId);
    this.activeTabStorageKey = activeTabKey(this.workspaceId, profileId);
    setShared(this.profileChoiceStorageKey, profileId);
    this.tabs = tabsForProfile(this.workspaceTabs, profileId);
    this.activeTabId = activeTabForProfile(this.tabs, profileId, shared(this.activeTabStorageKey));
    this.modal = null;
    const existing = this.tabs.find((t) => t.profile_id === profileId);
    if (existing) {
      this.activateTab(existing.id, cx);
      this.syncUrlFromActive(cx, true);
      this.syncViewportToPane(this.viewSize);
    } else {
      this.newTab(cx);
    }
  }

  createProfile(cx) {
    const name = this.profileName.value().trim();
    if (!name) return;
    const suffix = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `p-${Date.now()}`;
    const id = `${this.workspaceProfileId}-${suffix.slice(0, 64 - this.workspaceProfileId.length - 1)}`;
    if (this.profiles.some((profile) => profile.id === id)) {
      this.error = `O perfil "${name}" já existe neste workspace`;
      cx.notify();
      return;
    }
    const workspaceId = this.workspaceId;
    const workspaceGeneration = this.workspaceGeneration;
    const profileDisplayName = `${workspaceProfileName(workspaceId)} / ${name}`;
    cx.spawn(async (cx) => {
      try {
        await this.rpc(["profile", "create", id, profileDisplayName]);
        if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        const list = await this.rpc(["profile", "list"]).catch(() => null);
        if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        if (Array.isArray(list)) {
          this.profiles = list.filter((profile) => isProfileForSpace(profile.id, this.workspaceProfileId));
        } else {
          this.profiles.push({ id, name: profileDisplayName });
        }
        this.profileName.set_value("");
        this.switchProfile(id, cx);
        this.statusMsg = `Perfil "${name}" criado`;
      } catch (err) {
        if (!this.isCurrentWorkspace(workspaceId, workspaceGeneration)) return;
        this.error = String(err);
      }
      cx.notify();
    });
  }

  loadExtensions(cx) {
    cx.spawn(async (cx) => {
      try {
        const list = await this.rpc(["extensions", "list", "--profile", this.profileId]);
        this.extensions = Array.isArray(list) ? list : [];
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  addExtension(cx) {
    const name = this.extName.value().trim();
    const path = this.extPath.value().trim();
    if (!path) {
      this.error = "Informe o caminho do arquivo .user.js";
      cx.notify();
      return;
    }
    const args = ["extensions", "add", "--profile", this.profileId, "--path", path];
    if (name) args.push("--name", name);
    cx.spawn(async (cx) => {
      try {
        await this.rpc(args);
        this.extName.set_value("");
        this.extPath.set_value("");
        this.statusMsg = `Extensão adicionada: ${name || path}`;
        this.loadExtensions(cx);
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  toggleExtension(ext, cx) {
    const action = ext.enabled ? "disable" : "enable";
    cx.spawn(async (cx) => {
      try {
        await this.rpc(["extensions", action, "--profile", this.profileId, "--id", ext.id]);
        this.loadExtensions(cx);
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  loadHistory(cx) {
    const q = this.historyQuery.value().trim();
    const seq = ++this.historySeq;
    cx.spawn(async (cx) => {
      try {
        const args = ["history", "--profile", this.profileId];
        if (q) args.push("--query", q);
        const list = await this.rpc(args);
        if (seq !== this.historySeq) return;
        this.historyItems = Array.isArray(list) ? list : [];
      } catch (err) {
        if (seq !== this.historySeq) return;
        this.error = String(err);
      }
      cx.notify();
    });
  }

  clearHistory(cx) {
    const profile = this.profileId;
    cx.spawn(async (cx) => {
      try {
        await this.rpc(["history", "--profile", profile, "--clear"]);
        if (this.closed || profile !== this.profileId) return;
        this.historyItems = [];
        this.statusMsg = "Histórico limpo";
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  loadSettings(cx) {
    cx.spawn(async (cx) => {
      try {
        const cfg = await this.rpc(["settings"]);
        if (cfg) {
          this.settings = cfg;
          this.appearance = cfg.appearance || "system";
          this.homeInput.set_value(cfg.home_page || "https://www.google.com");
        }
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  saveSettings(cx) {
    const home = this.homeInput.value().trim() || "https://www.google.com";
    const appearance = this.settings.appearance || this.appearance || "system";
    const engine = this.settings.engine || "webkit";
    cx.spawn(async (cx) => {
      try {
        const saved = await this.rpc([
          "settings",
          "--home-page", home,
          "--appearance", appearance,
          "--engine", engine,
        ]);
        if (saved) this.settings = saved;
        this.appearance = appearance;
        this.modal = null;
        this.statusMsg = "Configurações salvas";
      } catch (err) {
        this.error = String(err);
      }
      cx.notify();
    });
  }

  handleGlobalKey(event, cx) {
    const mod = event.modifiers || {};
    const ctrlOrCmd = Boolean(mod.control || mod.platform);
    const key = String(event.key || "").toLowerCase();
    if (ctrlOrCmd && key === "l") {
      this.urlEditing = true;
      this.urlInput.focus();
      const len = this.urlInput.value().length;
      if (len > 0) this.urlInput.set_selected_range({ start: 0, end: len });
      cx.stop_propagation?.();
      cx.notify();
      return true;
    }
    if (ctrlOrCmd && key === "t") {
      this.newTab(cx);
      cx.stop_propagation?.();
      return true;
    }
    if (ctrlOrCmd && key === "w") {
      const tab = this.activeTab();
      if (tab) this.closeTab(tab.id, cx);
      cx.stop_propagation?.();
      return true;
    }
    if (ctrlOrCmd && mod.shift && key === "r") {
      this.tabAction("reload", ["--hard"], cx);
      cx.stop_propagation?.();
      return true;
    }
    if (ctrlOrCmd && !mod.shift && key === "r") {
      this.tabAction("reload", [], cx);
      cx.stop_propagation?.();
      return true;
    }
    if (mod.alt && key === "left") {
      if (this.activeTab()?.can_go_back) this.tabAction("back", [], cx);
      cx.stop_propagation?.();
      return true;
    }
    if (mod.alt && key === "right") {
      if (this.activeTab()?.can_go_forward) this.tabAction("forward", [], cx);
      cx.stop_propagation?.();
      return true;
    }
    if (ctrlOrCmd && key === "f") {
      this.findOpen = true;
      this.findInput.focus();
      cx.stop_propagation?.();
      cx.notify();
      return true;
    }
    if (ctrlOrCmd && key === "h") {
      this.openModal("history", cx);
      cx.stop_propagation?.();
      return true;
    }
    if (ctrlOrCmd && mod.shift && key === "c") {
      this.startPick(cx);
      cx.stop_propagation?.();
      return true;
    }
    if (key === "escape") {
      if (this.selectMenu) { this.dismissSelect(cx); cx.stop_propagation?.(); return true; }
      if (this.menuOpen) { this.menuOpen = false; this.submenu = null; cx.stop_propagation?.(); cx.notify(); return true; }
      if (this.modal) { this.modal = null; cx.stop_propagation?.(); cx.notify(); return true; }
      if (this.findOpen) { this.clearFind(cx); cx.stop_propagation?.(); return true; }
      if (this.drawMode) { this.drawMode = false; this.strokes = []; cx.stop_propagation?.(); cx.notify(); return true; }
      if (this.pickingElement) {
        this.pickingElement = false;
        this.statusMsg = "Captura cancelada";
        const tab = this.activeTab();
        if (tab) this.fastRpc("page.key", { tab_id: tab.id, kind: "press", key: "Escape", mods: 0 }, ["key", "press", "Escape", "--tab", tab.id]).catch(() => {});
        cx.stop_propagation?.();
        cx.notify();
        return true;
      }
    }
    return false;
  }

  normalizeStrokes(strokes, tab) {
    if (!Array.isArray(strokes) || strokes.length === 0 || !tab) return [];
    const bw = Math.max(1, Number(this.viewSize?.width) || 1);
    const bh = Math.max(1, Number(this.viewSize?.height) || 1);
    const pw = Math.max(1, tab.phys_width || tab.width || 1280);
    const ph = Math.max(1, tab.phys_height || tab.height || 800);
    const fitScale = Math.min(bw / pw, bh / ph);
    const dw = Math.max(1, pw * fitScale);
    const dh = Math.max(1, ph * fitScale);
    const ox = (bw - dw) / 2;
    const oy = (bh - dh) / 2;
    return strokes
      .filter((s) => Array.isArray(s) && s.length > 0)
      .map((s) => s.map((pt) => ({
        x: Math.max(0, Math.min(1, (pt.x - ox) / dw)),
        y: Math.max(0, Math.min(1, (pt.y - oy) / dh)),
      })));
  }

  handleViewportKey(event, cx) {
    const mod = event.modifiers || {};
    const ctrlOrCmd = Boolean(mod.control || mod.platform);
    const key = String(event.key || "").toLowerCase();
    if (
      (ctrlOrCmd && ["l", "t", "w", "r", "f", "h"].includes(key))
      || (ctrlOrCmd && mod.shift && key === "c")
      || (mod.alt && (key === "left" || key === "right"))
      || (key === "escape" && (this.selectMenu || this.menuOpen || this.modal || this.findOpen || this.drawMode || this.pickingElement))
    ) {
      return;
    }
    const tab = this.activeTab();
    if (!tab || this.modal || this.menuOpen || this.drawMode || this.selectMenu) return;
    const keyMap = {
      enter: "Enter",
      return: "Enter",
      backspace: "Backspace",
      delete: "Delete",
      tab: "Tab",
      escape: "Escape",
      up: "ArrowUp",
      down: "ArrowDown",
      left: "ArrowLeft",
      right: "ArrowRight",
      home: "Home",
      end: "End",
      pageup: "PageUp",
      pagedown: "PageDown",
      space: " ",
    };
    const mapped = keyMap[key];
    if (mapped) {
      const mods = (mod.shift ? 1 : 0) | (mod.control ? 4 : 0) | (mod.alt ? 8 : 0);
      this.sendKey("press", mapped, tab.id, mods);
      return;
    }
    if (!ctrlOrCmd && !mod.alt && event.key_char && !["\r", "\n", "\t", "\b", "\x7f"].includes(event.key_char)) {
      this.sendKey("text", event.key_char, tab.id);
      return;
    }
    if (event.key) {
      const mods = (mod.shift ? 1 : 0) | (mod.control ? 4 : 0) | (mod.alt ? 8 : 0);
      this.sendKey("down", event.key, tab.id, mods);
    }
  }

  mapPointer(event) {
    const tab = this.activeTab();
    const box = event?.bounds || this.viewSize;
    if (!tab || !box || box.width <= 0 || box.height <= 0 || !event?.local_position) {
      return null;
    }
    const srcW = tab.phys_width || tab.width || 1280;
    const srcH = tab.phys_height || tab.height || 800;
    const fitScale = Math.min(box.width / srcW, box.height / srcH);
    if (!Number.isFinite(fitScale) || fitScale <= 0) return null;
    const imgW = srcW * fitScale;
    const imgH = srcH * fitScale;
    const left = (box.width - imgW) / 2;
    const top = (box.height - imgH) / 2;
    const lx = event.local_position.x;
    const ly = event.local_position.y;
    if (lx < left || lx > left + imgW || ly < top || ly > top + imgH) {
      return null;
    }
    const tabW = tab.width || 1280;
    const tabH = tab.height || 800;
    const x = Math.max(0, Math.min(tabW - 1, Math.round(((lx - left) / imgW) * tabW)));
    const y = Math.max(0, Math.min(tabH - 1, Math.round(((ly - top) / imgH) * tabH)));
    return { x, y };
  }

  currentMosaicPane() {
    try {
      const activeSpace = spaces().find((s) => s.active);
      const activeTab = activeSpace?.tabs?.find((t) => t.active);
      if (!activeTab) return null;
      const tabPanes = panes().filter((p) => p.tab === activeTab.id);
      const my = tabPanes.find((p) => p.mod === "herdr-browser");
      if (!my) return null;
      const index = tabPanes.indexOf(my);
      return {
        pane: my.pane,
        tab: activeTab.id,
        count: tabPanes.length,
        isLeftMost: index === 0,
        zoomed: Boolean(my.zoomed),
      };
    } catch {
      return null;
    }
  }

  syncFocusState(tab = this.activeTab(), myPane = this.currentMosaicPane()) {
    if (checking?.() || this.closed || !this.consumerId) return;
    const win = typeof window === "function" ? window() : null;
    const isWinActive = Boolean(win && win.active === true && win.visible !== false);
    const isPaneFocused = !myPane || focused?.()?.pane === myPane.pane;
    const isViewportFocused = Boolean(this.viewportFocus?.is_focused?.());
    const targetTabId = tab?.id || null;
    const shouldFocus = Boolean(
      targetTabId
      && isWinActive
      && activeSpaceId() === this.workspaceId
      && isPaneFocused
      && isViewportFocused,
    );

    const nextIntent = targetTabId
      ? { tabId: targetTabId, consumerId: this.consumerId, focused: shouldFocus }
      : null;
    const prevDesired = this.desiredFocus;
    const effectiveDesired = this.pendingFocusIntent || prevDesired;
    const sameIntent = Boolean(
      effectiveDesired
      && nextIntent
      && effectiveDesired.tabId === nextIntent.tabId
      && effectiveDesired.consumerId === nextIntent.consumerId
      && effectiveDesired.focused === nextIntent.focused,
    );
    if (!sameIntent) {
      if (this.pendingFocusIntent) {
        this.pendingFocusIntent = nextIntent
          ? { ...nextIntent, generation: ++this.focusGen }
          : null;
      } else if (prevDesired?.focused && (!nextIntent || !nextIntent.focused || prevDesired.tabId !== nextIntent.tabId || prevDesired.consumerId !== nextIntent.consumerId)) {
        this.desiredFocus = {
          tabId: prevDesired.tabId,
          consumerId: prevDesired.consumerId,
          focused: false,
          generation: ++this.focusGen,
        };
        this.pendingFocusIntent = nextIntent
          ? { ...nextIntent, generation: ++this.focusGen }
          : null;
      } else {
        this.desiredFocus = nextIntent
          ? { ...nextIntent, generation: ++this.focusGen }
          : null;
      }
      this.flushFocusSync();
    }
  }

  flushFocusSync() {
    if (this.focusFlushRunning) return;
    this.focusFlushRunning = true;
    this.enqueueInput(async () => {
      try {
        while (!this.closed && this.consumerId && this.desiredFocus) {
          const target = this.desiredFocus;
          const synced = this.syncedFocus;
          if (
            synced
            && synced.tabId === target.tabId
            && synced.consumerId === target.consumerId
            && synced.focused === target.focused
            && synced.generation >= target.generation
          ) {
            break;
          }
          if (!target.focused && (!synced || !synced.focused || synced.tabId !== target.tabId)) {
            this.syncedFocus = target;
            if (this.desiredFocus === target && this.pendingFocusIntent) {
              this.desiredFocus = this.pendingFocusIntent;
              this.pendingFocusIntent = null;
            }
            continue;
          }
          try {
            await this.fastRpc("tab.focus", {
              tab_id: target.tabId,
              focused: target.focused,
              generation: target.generation,
            });
            if (!this.closed && this.consumerId === target.consumerId) {
              this.syncedFocus = target;
              if (this.desiredFocus === target && !target.focused && this.pendingFocusIntent) {
                this.desiredFocus = this.pendingFocusIntent;
                this.pendingFocusIntent = null;
              }
            }
          } catch {
            this.syncedFocus = null;
            this.pendingFocusIntent = null;
            break;
          }
        }
      } finally {
        this.focusFlushRunning = false;
      }
    });
  }

  async close() {
    const activeFocus = this.desiredFocus?.focused ? this.desiredFocus : (this.syncedFocus?.focused ? this.syncedFocus : null);
    this.desiredFocus = null;
    this.pendingFocusIntent = null;
    let finalBlur = Promise.resolve();
    if (activeFocus?.tabId && this.consumerId) {
      const gen = ++this.focusGen;
      this.syncedFocus = null;
      finalBlur = this.fastRpc("tab.focus", { tab_id: activeFocus.tabId, focused: false, generation: gen }).catch(() => {});
    }
    this.closed = true;
    this.workspaceGeneration++;
    this.activateSeq++;
    this.viewportSyncSeq++;
    this.historySeq++;
    await finalBlur;
    await this.rpcDrain.wait();
    const consumerId = this.consumerId;
    this.consumerId = null;
    if (consumerId) {
      await this.fastRpc("consumer.release", { consumer_id: consumerId }, ["consumer", "release", consumerId]).catch(() => {});
    }

  }

  iconBtn(id, icon, tooltip, onClick, t, active = false, disabled = false) {
    return Button.new(id)
      .h(28).w(28).rounded(6)
      .bg(active ? t.solid : t.raised)
      .disabled(Boolean(disabled))
      .opacity(disabled ? 0.38 : 1)
      .flex().items_center().justify_center()
      .tooltip(tooltip)
      .on_click((e, cx) => {
        if (!disabled) onClick(e, cx);
      })
      .child(uiIcon(icon, active ? t.solid_foreground : (disabled ? t.muted : t.foreground), 14));
  }

  menuRow(id, icon, label, rightText, onClick, t) {
    return div().id(id).h(30).px(10).rounded(6).flex().items_center().gap(8).cursor_pointer()
      .hover((s) => s.bg(t.raised))
      .on_click(onClick)
      .child(div().flex_none().child(uiIcon(icon, t.muted, 14)))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(label))
      .when(Boolean(rightText), (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(rightText)));
  }

  render(cx) {
    this.syncWorkspace(cx);
    const t = theme();
    const tab = this.activeTab();
    const currentProfile = this.profiles.find((p) => p.id === this.profileId)?.name || "Padrão";
    const myPane = this.currentMosaicPane();
    this.syncFocusState(tab, myPane);

    return v_flex().id("browser-root").size_full().min_h(0).bg(t.surface).text_color(t.foreground).relative()
      .on_key_down((event, cx) => { this.handleGlobalKey(event, cx); })
      // Tab strip
      .child(h_flex().h(34).px(8).gap(4).items_center().bg(t.background).border_b_1().border_color(t.border)
        .children(this.tabs.map((item) => {
          const isActive = item.id === tab?.id;
          return h_flex().id(`tab-${item.id}`).h(26).px(8).gap(6).items_center().rounded(6)
            .bg(isActive ? t.surface : t.background)
            .border_1().border_color(isActive ? t.border : "#00000000")
            .on_click((_e, cx) => {
              this.switchTab(item.id, cx);
            })
            .child(uiIcon("globe", item.is_loading ? t.working : (isActive ? t.foreground : t.muted), 12))
            .child(div().max_w(140).truncate().text_size(11.5).child(item.title || item.url || "Nova aba"))
            .child(div().id(`close-${item.id}`).p(2).rounded(4).hover((s) => s.bg(t.raised))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                this.closeTab(item.id, cx);
              })
              .child(uiIcon("x", t.muted, 11)));
        }))
        .child(this.iconBtn("browser-new-tab", "plus", "Nova aba (Ctrl+T)", (_e, cx) => this.newTab(cx), t))
        .child(div().flex_1())
        .when(Boolean(myPane), (el) => el.child(
          h_flex().items_center().gap(2)
            .when(myPane.count > 1, (row) => row
              .child(this.iconBtn(
                "mosaic-swap",
                myPane.isLeftMost ? "arrow-right" : "arrow-left",
                "Trocar lado",
                () => run("pane.swap", { pane: myPane.pane, direction: myPane.isLeftMost ? "right" : "left" }),
                t,
              ))
              .child(this.iconBtn(
                "mosaic-zoom",
                "square",
                myPane.zoomed ? "Restaurar" : "Maximizar",
                () => run("pane.zoom", { pane: myPane.pane }),
                t,
                myPane.zoomed,
              )))
            .child(this.iconBtn(
              "mosaic-close",
              "x",
              "Fechar painel",
              () => run("pane.close", { pane: myPane.pane }),
              t,
            ))
        ))
        .when(Boolean(this.statusMsg), (el) => el.child(div().text_size(10.5).text_color(t.working).px(6).child(this.statusMsg))))

      // Toolbar + URL bar
      .child(h_flex().h(40).px(8).gap(6).items_center().bg(t.surface).border_b_1().border_color(t.border)
        .child(this.iconBtn("nav-back", "arrow-left", "Voltar (Alt+Left)", (_e, cx) => this.tabAction("back", [], cx), t, false, !tab?.can_go_back))
        .child(this.iconBtn("nav-fwd", "arrow-right", "Avançar (Alt+Right)", (_e, cx) => this.tabAction("forward", [], cx), t, false, !tab?.can_go_forward))
        .child(tab?.is_loading
          ? this.iconBtn("nav-stop", "x", "Parar", (_e, cx) => this.tabAction("stop", [], cx), t)
          : this.iconBtn("nav-reload", "rotate-cw", "Recarregar (Ctrl+R)", (_e, cx) => this.tabAction("reload", [], cx), t))
        .child(h_flex().flex_1().min_w(0).h(30).px(10).gap(6).items_center().rounded(8).bg(t.background).border_1().border_color(t.input)
          .child(uiIcon(tab?.url?.startsWith("https://") ? "lock" : "globe", tab?.is_loading ? t.working : t.muted, 13))
          .child(Input.new(this.urlInput).flex_1().h_full().text_size(12).text_color(t.foreground))
          .when(Boolean(tab?.is_loading), (el) => el.child(div().text_size(10.5).text_color(t.working).child("Carregando…"))))
        .when(Boolean(this.pendingPassword && this.pendingPassword.tab_id === tab?.id), (el) => el.child(
          h_flex().items_center().gap(4)
            .child(div().text_size(10).text_color(t.muted).child("Salvar senha enviada?"))
            .child(Button.new("save-pw").h(28).px(10).rounded(6).bg(t.raised)
              .on_click((_e, cx) => this.savePendingPassword(cx))
              .child(h_flex().items_center().gap(5)
                .child(uiIcon("key-round", t.foreground, 12))
                .child(div().text_size(11.5).child("Salvar"))))
            .child(Button.new("dismiss-pw").h(28).px(8).rounded(6)
              .on_click((_e, cx) => this.dismissPendingPassword(cx))
              .child(div().text_size(11).child("Ignorar")))
        ))
        .child(this.iconBtn("btn-shot", "camera", "Capturar tela", (_e, cx) => this.takeScreenshot(cx), t))
        .child(this.iconBtn("btn-draw", "pen-tool", "Desenhar na captura", (_e, cx) => {
          this.drawMode = !this.drawMode;
          cx.notify();
        }, t, this.drawMode))
        .child(this.iconBtn("btn-menu", "more-horizontal", "Menu do navegador", (_e, cx) => {
          this.menuOpen = !this.menuOpen;
          this.submenu = null;
          cx.notify();
        }, t, this.menuOpen)))

      // Find bar (Ctrl+F)
      .when(this.findOpen, (el) => el.child(
        h_flex().h(36).px(10).gap(6).items_center().bg(t.background).border_b_1().border_color(t.border)
          .child(uiIcon("search", t.muted, 13))
          .child(div().w(240).h(26).px(8).rounded(6).bg(t.surface).border_1().border_color(t.input).flex().items_center()
            .child(Input.new(this.findInput).h_full().text_size(11.5)))
          .child(this.findStatus
            ? div().w(76).text_size(11)
              .text_color(this.findStatus.total_matches === 0 ? t.blocked : t.muted)
              .child(this.findStatus.total_matches === 0
                ? "sem resultados"
                : `${this.findStatus.active_match}/${this.findStatus.total_matches}`)
            : div())
          .child(this.iconBtn("find-prev", "chevron-up", "Anterior", (_e, cx) => this.runFind(false, cx), t))
          .child(this.iconBtn("find-next", "chevron-down", "Próximo", (_e, cx) => this.runFind(true, cx), t))
          .child(this.iconBtn("find-close", "x", "Fechar busca", (_e, cx) => this.clearFind(cx), t))
      ))

      .when(Boolean(this.error), (el) => el.child(div().px(10).py(4).text_size(11).text_color(t.blocked).child(this.error)))

      // Main page surface + optional drawing overlay
      .child(div().id("browser-viewport").relative().flex_1().min_h(0).w_full().bg(t.background)
        .track_focus(this.viewportFocus)
        .on_size_change((size, cx) => {
          this.viewSize = size;
          this.syncViewportToPane(size);
          cx.notify();
        })
        .on_key_down((event, cx) => this.handleViewportKey(event, cx))
        .on_scroll_wheel((event, cx) => {
          if (this.drawMode || this.menuOpen || this.modal || this.selectMenu || !tab) return;
          const pt = this.mapPointer(event) || {
            x: Math.round((tab.width || 1280) / 2),
            y: Math.round((tab.height || 800) / 2),
          };
          let dx = 0;
          let dy = 0;
          if (event.delta_lines) {
            dx = -Math.round(event.delta_lines.x * 40);
            dy = -Math.round(event.delta_lines.y * 40);
          } else if (event.delta) {
            dx = -Math.round(event.delta.x);
            dy = -Math.round(event.delta.y);
          }
          if (dx !== 0 || dy !== 0) {
            this.queueScroll(pt.x, pt.y, dx, dy, tab.id);
          }
        })
        .on_mouse_down("left", (event, cx) => {
          if (this.selectMenu) {
            this.dismissSelect(cx);
            return;
          }
          if (this.menuOpen) {
            this.menuOpen = false;
            this.submenu = null;
            cx.notify();
            return;
          }
          this.viewportFocus.focus();
          cx?.notify?.();
          if (this.drawMode && event.local_position) {
            this.activeStroke = [event.local_position];
            this.strokes.push(this.activeStroke);
            cx.notify();
            return;
          }
          const pt = this.mapPointer(event);
          if (pt && tab) {
            this.pointerDownInViewport = true;
            this.pointerDownPt = pt;
            this.pointerDragged = false;
            if (this.pickingElement) {
              this.sendMouse("down", pt, 0, tab.id);
            }
          }
        })
        .on_mouse_down("right", (event, _cx) => {
          if (this.menuOpen || this.drawMode || this.selectMenu) return;
          this.viewportFocus.focus();
          const pt = this.mapPointer(event);
          if (pt && tab) {
            this.sendMouse("click", pt, 2, tab.id);
          }
        })
        .on_window_mouse_move((event, cx) => {
          if (this.drawMode && this.activeStroke && event.local_position) {
            this.activeStroke.push(event.local_position);
            cx.notify();
            return;
          }
          if (!this.drawMode && !this.menuOpen && !this.modal && !this.selectMenu && tab && event.local_position) {
            if (this.pointerDownInViewport && this.pointerDownPt && !this.pointerDragged && !this.pickingElement) {
              const pt = this.mapPointer(event);
              if (pt && Math.hypot(pt.x - this.pointerDownPt.x, pt.y - this.pointerDownPt.y) >= 8) {
                this.pointerDragged = true;
                this.lastMouseMoveAt = Date.now();
                this.lastMousePt = pt;
                this.sendMouse("down", this.pointerDownPt, 0, tab.id);
                this.sendMouseMove(pt, tab.id);
              }
              return;
            }
            const now = Date.now();
            if (this.pointerDragged || now - this.lastMouseMoveAt >= 28) {
              const pt = this.mapPointer(event);
              if (pt && (!this.lastMousePt || Math.abs(pt.x - this.lastMousePt.x) >= 1 || Math.abs(pt.y - this.lastMousePt.y) >= 1)) {
                this.lastMouseMoveAt = now;
                this.lastMousePt = pt;
                this.sendMouseMove(pt, tab.id);
              }
            }
          }
        })
        .on_window_mouse_up("left", (event, cx) => {
          if (this.drawMode && this.activeStroke) {
            this.activeStroke = null;
            cx.notify();
            return;
          }
          if (!this.pointerDownInViewport) {
            return;
          }
          this.pointerDownInViewport = false;
          const down = this.pointerDownPt;
          const dragged = this.pointerDragged;
          this.pointerDownPt = null;
          this.pointerDragged = false;
          if (!this.drawMode && !this.menuOpen && !this.modal && tab) {
            const pt = this.mapPointer(event) || down;
            if (pt) {
              if (this.pickingElement) {
                this.sendMouse("up", pt, 0, tab.id);
                this.sendMouse("click", pt, 0, tab.id);
              } else if (dragged || (down && Math.hypot(pt.x - down.x, pt.y - down.y) >= 8)) {
                if (!dragged && down) {
                  this.sendMouse("down", down, 0, tab.id);
                }
                this.sendMouse("up", pt, 0, tab.id);
              } else {
                this.sendMouse("click", pt, 0, tab.id);
              }
            }
          }
        })
        .when(Boolean(tab?.shm_path), (el) => el.child(
          shmSurface(tab.shm_path).size_full()
        ))
        .when(this.drawMode && this.strokes.length > 0, (el) => {
          const dots = [];
          for (const stroke of this.strokes) {
            if (!stroke || stroke.length === 0) continue;
            for (let i = 0; i < stroke.length; i++) {
              const a = stroke[i];
              const b = i + 1 < stroke.length ? stroke[i + 1] : a;
              const dist = Math.hypot(b.x - a.x, b.y - a.y);
              const steps = Math.max(1, Math.min(24, Math.ceil(dist / 4)));
              for (let s = 0; s < steps && dots.length < 1500; s++) {
                const f = steps === 1 ? 0 : s / steps;
                const x = Math.round(a.x + (b.x - a.x) * f - 2);
                const y = Math.round(a.y + (b.y - a.y) * f - 2);
                dots.push(div().absolute().left(x).top(y).w(4).h(4).rounded(2).bg("#ef4444"));
              }
            }
          }
          if (dots.length === 0) return el;
          return el.child(div().absolute().inset_0().children(dots));
        })
        .when(this.drawMode, (el) => el.child(
          h_flex().absolute().bottom(12).left(12).p(6).gap(6).rounded(8).bg(t.surface).border_1().border_color(t.border)
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .child(div().text_size(11).text_color(t.muted).px(4).child("Anotação ativa"))
            .child(this.iconBtn("draw-undo", "undo-2", "Desfazer", (_e, cx) => {
              this.strokes.pop();
              cx.notify();
            }, t))
            .child(this.iconBtn("draw-clear", "trash-2", "Limpar", (_e, cx) => {
              this.strokes = [];
              cx.notify();
            }, t))
            .child(this.iconBtn("draw-send", "camera", "Salvar PNG", (_e, cx) => {
              this.takeScreenshot(cx, this.strokes);
              this.drawMode = false;
              this.strokes = [];
              cx.notify();
            }, t))
            .child(this.iconBtn("draw-close", "x", "Fechar", (_e, cx) => {
              this.drawMode = false;
              this.strokes = [];
              cx.notify();
            }, t))
        ))
        .when(Boolean(this.pickedElement), (el) => el.child(
          v_flex().absolute().bottom(12).right(12).w(360).p(10).gap(6).rounded(8).bg(t.surface).border_1().border_color(t.border)
            .child(h_flex().items_center().gap(6)
              .child(uiIcon("crosshair", t.working, 13))
              .child(div().flex_1().text_size(12).font_semibold().truncate().child(this.pickedElement.selector || ""))
              .child(Button.new("pick-copy").h(24).px(8).rounded(5).bg(t.raised).text_size(11)
                .on_click((_e, cx) => {
                  cx.write_to_clipboard?.(this.pickedElement.selector || "");
                  this.statusMsg = `Seletor copiado: ${this.pickedElement.selector}`;
                  cx.notify();
                })
                .child("Copiar"))
              .child(this.iconBtn("pick-close", "x", "Fechar", (_e, cx) => {
                this.pickedElement = null;
                cx.notify();
              }, t)))
            .when(Boolean(this.pickedElement.html), (p) => p.child(
              div().text_size(10.5).text_color(t.muted).max_h(60).truncate().child(this.pickedElement.html)
            ))
            .when(Boolean(this.pickedElement.styles), (p) => p.child(
              div().text_size(10.5).text_color(t.muted).truncate()
                .child(`color: ${this.pickedElement.styles.color || ""} | bg: ${this.pickedElement.styles.background || ""}`)
            ))
        ))
        .when(Boolean(this.selectMenu && this.selectMenu.tab_id === tab?.id), (el) => {
          const sm = this.selectMenu;
          const rect = sm.rect || { x: 0, y: 0, w: 180, h: 28 };
          const box = this.viewSize || { width: 1280, height: 800 };
          const tabW = tab?.width || 1280;
          const tabH = tab?.height || 800;
          const scale = Math.min(box.width / tabW, box.height / tabH) || 1;
          const leftOffset = (box.width - tabW * scale) / 2;
          const topOffset = (box.height - tabH * scale) / 2;
          const options = Array.isArray(sm.options) ? sm.options : [];
          const menuW = Math.max(180, Math.min(320, Math.round((rect.w || 180) * scale)));
          const estH = Math.min(260, Math.max(40, options.length * 28 + 12));
          const rawX = Math.round(leftOffset + (rect.x || 0) * scale);
          const belowY = Math.round(topOffset + ((rect.y || 0) + (rect.h || 28)) * scale + 2);
          const aboveY = Math.round(topOffset + (rect.y || 0) * scale - estH - 2);
          const rawY = belowY + estH <= box.height - 4 || aboveY < 4 ? belowY : aboveY;
          const menuLeft = Math.max(4, Math.min(Math.max(4, box.width - menuW - 4), rawX));
          const menuTop = Math.max(4, Math.min(Math.max(4, box.height - estH - 4), rawY));
          return el.child(
            v_flex().id("select-menu").absolute().left(menuLeft).top(menuTop).w(menuW).max_h(260).min_h(0).overflow_y_scroll()
              .p(4).gap(2).rounded(8).bg(t.surface).border_1().border_color(t.border).shadow_lg()
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_scroll_wheel((_e, cx) => cx.stop_propagation())
              .children(options.map((opt) => {
                const isSelected = Boolean(opt.selected || opt.index === sm.selected_index);
                const isDisabled = Boolean(opt.disabled);
                return Button.new(`sel-opt-${opt.index}`)
                  .w_full().min_h(26).px(8).py(4).rounded(5)
                  .bg(isSelected ? t.raised : t.surface)
                  .disabled(isDisabled)
                  .opacity(isDisabled ? 0.45 : 1)
                  .flex().items_center().gap(6)
                  .on_click((_e, cx) => this.selectOption(opt, cx))
                  .child(div().w(14).text_size(11).text_color(t.working).child(isSelected ? "✓" : ""))
                  .child(div().flex_1().text_size(12).text_color(t.foreground).truncate().child(String(opt.label ?? opt.value ?? "")));
              }))
          );
        }))
        .when(Boolean(this.pendingDialog && this.pendingDialog.tab_id === tab?.id), (el) => {
          const dlg = this.pendingDialog;
          const isPrompt = dlg.kind === "prompt";
          return el.child(
            v_flex().absolute().top(12).left(12).w(460).p(10).gap(8).rounded(8).bg(t.surface).border_1().border_color(t.border).shadow_lg()
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .child(h_flex().items_center().gap(6)
                .child(div().text_size(11).font_semibold().text_color(t.working).child(dlg.kind || "dialog"))
                .child(div().flex_1().text_size(12).truncate().child(dlg.message || "")))
              .when(isPrompt, (row) => row.child(
                h_flex().h(28).px(8).rounded(6).bg(t.surface).border_1().border_color(t.input).items_center()
                  .child(Input.new(this.dialogInput).flex_1().h_full().text_size(12).text_color(t.foreground))))
              .child(h_flex().items_center().gap(6)
                .child(div().flex_1())
                .child(Button.new("dlg-dismiss").h(26).px(10).rounded(5).bg(t.raised).text_size(11)
                  .on_click((_e, cx) => this.answerDialog(false, cx))
                  .child("Dispensar"))
                .child(Button.new("dlg-accept").h(26).px(10).rounded(5).bg(t.raised).text_size(11)
                  .on_click((_e, cx) => this.answerDialog(true, cx))
                  .child("Aceitar")))
          );
        })

      // Dropdown menu matching screenshots
      .when(this.menuOpen, (el) => el.child(
        v_flex().id("browser-menu").absolute().top(76).right(10).w(272)
          .max_h(Math.max(200, Math.round((this.viewSize?.height || 600) - 24)))
          .min_h(0).overflow_y_scroll()
          .p(6).gap(2).rounded(10).bg(t.surface).border_1().border_color(t.border).shadow_lg()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(this.menuRow("m-cookies", "cookie", "Importar Cookies...", "", (_e, cx) => this.openModal("cookies", cx), t))
          .child(this.menuRow("m-profile", "user", "Perfil", `${currentProfile} ›`, (_e, cx) => this.openModal("profiles", cx), t))
          .child(div().h(1).my(3).bg(t.border))
          .child(this.menuRow("m-pick", "crosshair", "Capturar elemento da página", "Ctrl+Shift+C", (_e, cx) => this.startPick(cx), t))
          .child(this.menuRow("m-draw", "pen-tool", "Desenhar na captura de tela", "", (_e, cx) => {
            this.menuOpen = false;
            this.drawMode = true;
            cx.notify();
          }, t))
          .child(div().h(1).my(3).bg(t.border))
          .child(this.menuRow("m-find", "search", "Localizar na página", "Ctrl+F", (_e, cx) => {
            this.menuOpen = false;
            this.findOpen = true;
            this.findInput.focus();
            cx.notify();
          }, t))
          .child(h_flex().h(30).px(10).gap(6).items_center()
            .child(uiIcon("zoom-in", t.muted, 14))
            .child(div().flex_1().text_size(12).child("Zoom"))
            .child(this.iconBtn("z-out", "zoom-out", "Diminuir", (_e, cx) => this.setZoom(this.zoom - 0.1, cx), t))
            .child(div().w(40).text_center().text_size(11.5).child(`${Math.round(this.zoom * 100)}%`))
            .child(this.iconBtn("z-in", "zoom-in", "Aumentar", (_e, cx) => this.setZoom(this.zoom + 0.1, cx), t))
            .child(this.iconBtn("z-reset", "rotate-ccw", "Resetar", (_e, cx) => this.setZoom(1.0, cx), t)))
          .child(this.menuRow("m-viewport", "monitor", "Tamanho da Viewport", `${this.viewportLabel} ›`, (_e, cx) => {
            this.submenu = this.submenu === "viewport" ? null : "viewport";
            cx.notify();
          }, t))
          .child(this.menuRow("m-appearance", "sun-moon", "Aparência", `${this.appearance === "system" ? "Sistema" : this.appearance === "light" ? "Claro" : "Escuro"} ›`, (_e, cx) => {
            this.submenu = this.submenu === "appearance" ? null : "appearance";
            cx.notify();
          }, t))
          .child(this.menuRow("m-hidpi", "monitor", "Resolução HiDPI (2x)", this.hidpi ? "✓" : "", (_e, cx) => {
            this.hidpi = !this.hidpi;
            this.lastViewportSync = "";
            this.syncViewportToPane(this.viewSize);
            cx.notify();
          }, t))
          .when(this.submenu === "viewport", (sub) => sub.child(
            v_flex().pl(16).py(2).gap(2)
              .children(VIEWPORT_PRESETS.map((p) =>
                this.menuRow(`vp-${p.id}`, p.mobile ? "smartphone" : "monitor", p.label, "", (_e, cx) => this.setViewport(p, cx), t)
              ))
          ))
          .when(this.submenu === "appearance", (sub) => sub.child(
            v_flex().pl(16).py(2).gap(2)
              .children(["system", "light", "dark"].map((mode) =>
                this.menuRow(`ap-${mode}`, "sun-moon", mode === "system" ? "Sistema" : mode === "light" ? "Claro" : "Escuro", this.appearance === mode ? "✓" : "", (_e, cx) => this.setAppearance(mode, cx), t)
              ))
          ))
          .child(div().h(1).my(3).bg(t.border))
          .child(this.menuRow("m-hard-reload", "rotate-cw", "Recarregamento Forçado", "Ctrl+Shift+R", (_e, cx) => {
            this.menuOpen = false;
            this.tabAction("reload", ["--hard"], cx);
          }, t))
          .child(this.menuRow("m-devtools", "code-2", "Abrir devtools do navegador", "", (_e, cx) => {
            this.menuOpen = false;
            this.tabAction("devtools", [], cx);
          }, t))
          .child(this.menuRow("m-ext-open", "external-link", "Abrir no navegador padrão", "", (_e, cx) => this.openExternal(cx), t))
          .child(div().h(1).my(3).bg(t.border))
          .child(this.menuRow("m-extensions", "puzzle", "Extensões", "›", (_e, cx) => this.openModal("extensions", cx), t))
          .child(this.menuRow("m-history", "history", "Histórico", "Ctrl+H", (_e, cx) => this.openModal("history", cx), t))
          .child(this.menuRow("m-settings", "settings", "Configurações do Navegador...", "", (_e, cx) => this.openModal("settings", cx), t))
      ))

      // Modals for Cookies / Profiles / Extensions / History / Settings
      .when(Boolean(this.modal), (el) => el.child(
        div().absolute().inset_0().flex().items_center().justify_center().bg("#00000073")
          .on_mouse_down("left", (_e, cx) => {
            cx.stop_propagation();
            this.modal = null;
            cx.notify();
          })
          .child(v_flex().w(460).max_h(520).p(16).gap(10).rounded(12).bg(t.surface).border_1().border_color(t.border)
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .child(h_flex().items_center()
              .child(div().flex_1().text_size(14).font_semibold().child(
                this.modal === "cookies" ? "Importar Cookies" :
                this.modal === "profiles" ? "Perfis do Navegador" :
                this.modal === "extensions" ? "Extensões (UserScripts)" :
                this.modal === "history" ? "Histórico de Navegação" : "Configurações do Navegador"
              ))
              .child(this.iconBtn("modal-close", "x", "Fechar", (_e, cx) => {
                this.modal = null;
                this.error = null;
                cx.notify();
              }, t)))
            .when(Boolean(this.error), (m) => m.child(
              div().px(8).py(5).rounded(6).bg(t.background).text_size(11).text_color(t.blocked).child(this.error)
            ))
            .when(this.modal === "cookies", (m) => m.child(
              v_flex().gap(8)
                .child(div().text_size(12).text_color(t.muted).child("Importe cookies de perfis Firefox locais ou arquivo Netscape para a aba ativa."))
                .when(this.cookieSources.length > 0, (c) => c.child(
                  v_flex().id("cookies-list").gap(4).max_h(130).min_h(0).overflow_y_scroll()
                    .children(this.cookieSources.map((src, idx) =>
                      this.menuRow(
                        `ck-src-${idx}`,
                        "globe",
                        `${src.browser}: ${src.name}`,
                        this.selectedCookieSource === src.path ? "✓" : "",
                        (_e, cx) => { this.selectedCookieSource = src.path; cx.notify(); },
                        t,
                      )
                    ))
                ))
                .when(this.cookieSources.length === 0, (c) => c.child(
                  div().text_size(11.5).text_color(t.muted).child("Nenhum perfil Firefox detectado; informe um arquivo cookies.txt abaixo.")
                ))
                .child(div().h(32).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).flex().items_center()
                  .child(Input.new(this.cookieFilePath).h_full().text_size(12)))
                .child(div().h(32).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).flex().items_center()
                  .child(Input.new(this.cookieDomain).h_full().text_size(12)))
                .child(Button.new("import-cookies-btn").h(32).px(12).rounded(6).bg(t.solid).text_color(t.solid_foreground).text_size(12)
                  .on_click((_e, cx) => this.importCookies(cx))
                  .child("Importar"))
            ))
            .when(this.modal === "profiles", (m) => m.child(
              v_flex().gap(8)
                .children(this.profiles.map((p) =>
                  this.menuRow(`prof-${p.id}`, "user", p.name, p.id === this.profileId ? "Ativo" : "", (_e, cx) => this.switchProfile(p.id, cx), t)
                ))
                .child(h_flex().gap(6)
                  .child(div().flex_1().h(32).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).flex().items_center()
                    .child(Input.new(this.profileName).h_full().text_size(12)))
                  .child(Button.new("add-prof").h(32).px(12).rounded(6).bg(t.solid).text_color(t.solid_foreground).text_size(12)
                    .on_click((_e, cx) => this.createProfile(cx))
                    .child("Criar")))
            ))
            .when(this.modal === "extensions", (m) => m.child(
              v_flex().gap(8)
                .child(div().text_size(12).text_color(t.muted).child("UserScripts (.user.js) executados via WebKitUserContentManager."))
                .when(this.extensions.length > 0, (e) => e.child(
                  v_flex().id("extensions-list").gap(4).max_h(160).min_h(0).overflow_y_scroll()
                    .children(this.extensions.map((ext) =>
                      h_flex().id(`ext-row-${ext.id}`).h(32).px(8).gap(8).items_center().rounded(6).bg(t.background)
                        .child(uiIcon("puzzle", t.muted, 13))
                        .child(div().flex_1().truncate().text_size(12).child(ext.name || ext.id))
                        .child(Button.new(`ext-toggle-${ext.id}`).h(24).px(8).rounded(5)
                          .bg(ext.enabled ? t.solid : t.raised)
                          .text_color(ext.enabled ? t.solid_foreground : t.foreground)
                          .text_size(11)
                          .on_click((_e, cx) => this.toggleExtension(ext, cx))
                          .child(ext.enabled ? "Ativa" : "Inativa"))
                    ))
                ))
                .child(div().h(32).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).flex().items_center()
                  .child(Input.new(this.extName).h_full().text_size(12)))
                .child(h_flex().gap(6)
                  .child(div().flex_1().h(32).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).flex().items_center()
                    .child(Input.new(this.extPath).h_full().text_size(12)))
                  .child(Button.new("ext-add-btn").h(32).px(12).rounded(6).bg(t.solid).text_color(t.solid_foreground).text_size(12)
                    .on_click((_e, cx) => this.addExtension(cx))
                    .child("Adicionar")))
            ))
            .when(this.modal === "history", (m) => m.child(
              v_flex().gap(8)
                .child(h_flex().gap(6)
                  .child(div().flex_1().h(32).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).flex().items_center()
                    .child(Input.new(this.historyQuery).h_full().text_size(12)))
                  .child(Button.new("history-clear-btn").h(32).px(10).rounded(6).bg(t.raised).text_size(12)
                    .on_click((_e, cx) => this.clearHistory(cx))
                    .child("Limpar histórico")))
                .when(this.historyItems.length === 0, (h) => h.child(
                  div().text_size(12).text_color(t.muted).child("Nenhum item no histórico.")
                ))
                .when(this.historyItems.length > 0, (h) => h.child(
                  v_flex().id("history-list").gap(3).max_h(260).min_h(0).overflow_y_scroll()
                    .children(this.historyItems.slice(0, 20).map((item, idx) =>
                      this.menuRow(`hist-${idx}`, "globe", item.title || item.url, item.url, (_e, cx) => {
                        this.modal = null;
                        this.navigate(item.url, cx);
                      }, t)
                    ))
                ))
            ))
            .when(this.modal === "settings", (m) => m.child(
              v_flex().gap(8)
                .child(div().text_size(12).text_color(t.muted).child(`Motor ativo: ${this.settings.engine || "webkit"} (Zero Chromium · Trait pronto para Servo)`))
                .child(div().text_size(11.5).text_color(t.muted).child("Página inicial"))
                .child(div().h(32).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).flex().items_center()
                  .child(Input.new(this.homeInput).h_full().text_size(12)))
                .child(div().text_size(11.5).text_color(t.muted).child("Aparência"))
                .child(h_flex().gap(6)
                  .children(["system", "light", "dark"].map((mode) =>
                    Button.new(`cfg-ap-${mode}`).h(28).px(10).rounded(6)
                      .bg((this.settings.appearance || this.appearance) === mode ? t.solid : t.raised)
                      .text_color((this.settings.appearance || this.appearance) === mode ? t.solid_foreground : t.foreground)
                      .text_size(11.5)
                      .on_click((_e, cx) => {
                        this.settings.appearance = mode;
                        cx.notify();
                      })
                      .child(mode === "system" ? "Sistema" : mode === "light" ? "Claro" : "Escuro")
                  )))
                .child(Button.new("save-cfg").h(32).px(12).rounded(6).bg(t.solid).text_color(t.solid_foreground).text_size(12)
                  .on_click((_e, cx) => this.saveSettings(cx))
                  .child("Salvar"))
            ))
          )
      ));
  }
}
