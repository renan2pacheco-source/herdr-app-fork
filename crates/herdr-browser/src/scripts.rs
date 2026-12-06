//! Injected page scripts for agent automation, console/network capture,
//! element picking, and password form detection — all running without Chromium.

pub const CONSOLE_NETWORK_HOOK: &str = r#"
(() => {
  if (window.__herdrHookInstalled) return;
  window.__herdrHookInstalled = true;
  const MAX = 200;
  window.__herdrConsole = [];
  window.__herdrNetwork = [];

  const pushConsole = (level, args) => {
    const text = args.map(a => {
      try {
        if (a instanceof Error) return a.stack || a.message || String(a);
        if (typeof a === 'object' && a !== null) return JSON.stringify(a);
        return String(a);
      } catch { return String(a); }
    }).join(' ');
    window.__herdrConsole.push({ level, text, ts: Date.now() });
    if (window.__herdrConsole.length > MAX) window.__herdrConsole.shift();
  };

  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    const orig = console[level];
    console[level] = (...args) => {
      pushConsole(level, args);
      return orig.apply(console, args);
    };
  }
  window.addEventListener('error', (e) => {
    pushConsole('error', [e.message + (e.filename ? ` (${e.filename}:${e.lineno})` : '')]);
  });
  window.addEventListener('unhandledrejection', (e) => {
    pushConsole('error', ['UnhandledPromiseRejection:', e.reason]);
  });

  const pushNet = (entry) => {
    window.__herdrNetwork.push(entry);
    if (window.__herdrNetwork.length > MAX) window.__herdrNetwork.shift();
  };

  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = async (...args) => {
      const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
      const method = (args[1]?.method || args[0]?.method || 'GET').toUpperCase();
      const t0 = performance.now();
      try {
        const res = await origFetch(...args);
        pushNet({ url, method, status: res.status, ok: res.ok, ms: Math.round(performance.now() - t0), type: 'fetch' });
        return res;
      } catch (err) {
        pushNet({ url, method, status: 0, ok: false, error: String(err), ms: Math.round(performance.now() - t0), type: 'fetch' });
        throw err;
      }
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(method, url, ...rest) {
    this.__herdrMethod = String(method || 'GET').toUpperCase();
    this.__herdrUrl = String(url || '');
    return origOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function(...args) {
    const t0 = performance.now();
    this.addEventListener('loadend', () => {
      pushNet({
        url: this.__herdrUrl || '',
        method: this.__herdrMethod || 'GET',
        status: this.status,
        ok: this.status >= 200 && this.status < 400,
        ms: Math.round(performance.now() - t0),
        type: 'xhr',
      });
    });
    return origSend.apply(this, args);
  };
})();
"#;

pub const PASSWORD_DETECTOR: &str = r#"
(() => {
  if (window.__herdrPasswordPromptInstalled) return;
  window.__herdrPasswordPromptInstalled = true;
  let submitted = null;
  window.__herdrReadSubmittedPassword = () => {
    const state = submitted;
    submitted = null;
    if (!state || Date.now() - state.submitted_at > 120_000 || state.page_url !== location.href) return null;
    if (!state.form.isConnected) return null;
    const password = state.form.querySelector('input[type="password"]');
    if (!password || password.value !== state.password) return null;
    const username = state.form.querySelector('input[type="email"], input[type="text"], input[name*="user" i], input[name*="email" i]');
    if ((username?.value || '') !== state.username) return null;
    return { origin: location.origin, page_url: location.href, username: state.username, password: state.password };
  };
  document.addEventListener('submit', (e) => {
    if (!(e.target instanceof HTMLFormElement)) return;
    const form = e.target;
    const password = form.querySelector('input[type="password"]');
    if (!password?.value) return;
    const username = form.querySelector('input[type="email"], input[type="text"], input[name*="user" i], input[name*="email" i]');
    const submitted_at = Date.now();
    submitted = { form, password: password.value, username: username?.value || '', page_url: location.href, submitted_at };
    window.webkit?.messageHandlers?.herdrPassword?.postMessage(
      JSON.stringify({ origin: location.origin, page_url: location.href, submitted_at, password_present: true })
    );
  }, true);
})();
"#;

pub const PASSWORD_READ_ON_CONSENT_JS: &str = "window.__herdrReadSubmittedPassword?.() ?? null";

pub const A11Y_SNAPSHOT_JS: &str = r#"
((opts) => {
  const interactiveOnly = Boolean(opts?.interactive);
  const rootSel = opts?.selector || null;
  const maxDepth = typeof opts?.depth === 'number' ? opts.depth : 12;
  const includeUrls = Boolean(opts?.urls);
  const root = rootSel ? document.querySelector(rootSel) : document.body;
  if (!root) return { refs: [], lines: ['(empty)'], url: location.href, title: document.title };

  const map = new WeakMap();
  window.__herdrRefs = new Map();
  let nextRef = 1;
  const lines = [];
  const refs = [];

  const isVisible = (el) => {
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  const isInteractive = (el) => {
    const tag = el.tagName;
    if (['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'OPTION'].includes(tag)) return true;
    const role = el.getAttribute('role');
    if (role && ['button', 'link', 'textbox', 'checkbox', 'radio', 'combobox', 'menuitem', 'tab', 'switch'].includes(role)) return true;
    return el.hasAttribute('onclick') || el.tabIndex >= 0;
  };

  const labelOf = (el) => {
    const aria = el.getAttribute('aria-label');
    if (aria) return aria.trim();
    const ph = el.getAttribute('placeholder');
    if (ph) return ph.trim();
    const alt = el.getAttribute('alt');
    if (alt) return alt.trim();
    const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    return txt.slice(0, 120);
  };

  const walk = (el, depth) => {
    if (depth > maxDepth || !el || el.nodeType !== 1) return;
    if (!isVisible(el)) return;
    const inter = isInteractive(el);
    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute('role') || tag;
    if (inter || !interactiveOnly) {
      let refId = null;
      if (inter) {
        refId = `@e${nextRef++}`;
        window.__herdrRefs.set(refId, el);
        const r = el.getBoundingClientRect();
        const label = labelOf(el);
        const href = includeUrls && tag === 'a' ? el.getAttribute('href') : null;
        const val = 'value' in el && el.type !== 'password' ? String(el.value || '') : '';
        refs.push({ ref: refId, role, tag, label, value: val, href, x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });
        const indent = '  '.repeat(Math.min(depth, 6));
        lines.push(`${indent}[${refId}] ${role}${label ? ` "${label}"` : ''}${val ? ` val="${val}"` : ''}${href ? ` -> ${href}` : ''}`);
      } else if (['h1','h2','h3','h4','p','li','label'].includes(tag)) {
        const txt = (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        if (txt) lines.push(`${'  '.repeat(Math.min(depth, 6))}${tag}: ${txt}`);
      }
    }
    for (const child of el.children) walk(child, depth + 1);
  };
  walk(root, 0);
  return { url: location.href, title: document.title, refs, lines };
})
"#;

pub const ELEMENT_PICKER_START_JS: &str = r#"
(() => {
  if (window.__herdrPickerActive) return;
  window.__herdrPickerActive = true;
  const box = document.createElement('div');
  box.id = '__herdr_picker_box';
  Object.assign(box.style, {
    position: 'fixed', pointerEvents: 'none', zIndex: '2147483647',
    border: '2px solid #38bdf8', background: 'rgba(56,189,248,0.12)',
    borderRadius: '4px', transition: 'all 40ms ease-out', display: 'none'
  });
  document.documentElement.appendChild(box);

  const cssPath = (el) => {
    if (el.id) return '#' + CSS.escape(el.id);
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 5) {
      let s = cur.tagName.toLowerCase();
      if (cur.classList?.length) s += '.' + [...cur.classList].slice(0, 2).map(c => CSS.escape(c)).join('.');
      parts.unshift(s);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };

  const onMove = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === box) return;
    const r = el.getBoundingClientRect();
    Object.assign(box.style, {
      display: 'block', left: r.left + 'px', top: r.top + 'px',
      width: r.width + 'px', height: r.height + 'px'
    });
  };

  const cleanup = () => {
    window.__herdrPickerActive = false;
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
    box.remove();
  };

  const onClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const el = document.elementFromPoint(e.clientX, e.clientY);
    cleanup();
    if (!el) return;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const result = {
      selector: cssPath(el),
      tag: el.tagName.toLowerCase(),
      text: (el.innerText || '').trim().slice(0, 300),
      html: el.outerHTML.slice(0, 1200),
      styles: { color: cs.color, background: cs.backgroundColor, font: cs.font, padding: cs.padding, margin: cs.margin },
      rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
      url: location.href
    };
    window.webkit?.messageHandlers?.herdrPicked?.postMessage(JSON.stringify(result));
  };

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cleanup();
      window.webkit?.messageHandlers?.herdrPicked?.postMessage(JSON.stringify({ cancelled: true }));
    }
  };

  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
})();
"#;
