//! Injected page scripts for agent automation, console/network capture,
//! element picking, and password form detection — all running without Chromium.

use anyhow::Result;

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
  let root = document.body;
  if (rootSel) {
    if (rootSel.startsWith('@')) {
      const el = window.__herdrRefs?.get(rootSel);
      if (!el || !el.isConnected) {
        throw new Error('browser_stale_ref: element ref ' + rootSel + ' is stale or disconnected');
      }
      root = el;
    } else {
      root = document.querySelector(rootSel);
    }
  }
  if (!root) return { refs: [], lines: ['(empty)'], url: location.href, title: document.title };

  window.__herdrRefs = new Map();
  let nextRef = 1;
  const lines = [];
  const refs = [];

  const winOf = (el) => el.ownerDocument?.defaultView || window;

  const isVisible = (el) => {
    const st = winOf(el).getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
    if (st.display === 'contents') return true;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  const isInteractive = (el) => {
    const tag = el.tagName;
    if (['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'OPTION'].includes(tag)) return true;
    const role = el.getAttribute('role');
    if (role && ['button', 'link', 'textbox', 'checkbox', 'radio', 'combobox', 'menuitem', 'tab', 'switch', 'option'].includes(role)) return true;
    if (el.isContentEditable) return true;
    return el.hasAttribute('onclick') || el.tabIndex >= 0;
  };

  const cleanText = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  const labelOf = (el) => {
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const rootNode = el.getRootNode?.() || el.ownerDocument || document;
      const parts = labelledBy.split(/\s+/).map((id) => {
        const target = (typeof rootNode.getElementById === 'function' ? rootNode.getElementById(id) : null)
          || el.ownerDocument?.getElementById(id);
        return target ? cleanText(target.innerText || target.textContent) : '';
      }).filter(Boolean);
      if (parts.length > 0) return parts.join(' ').slice(0, 120);
    }
    const aria = el.getAttribute('aria-label');
    if (aria && cleanText(aria)) return cleanText(aria).slice(0, 120);

    if (el.labels && el.labels.length > 0) {
      const txt = Array.from(el.labels).map((l) => cleanText(l.innerText || l.textContent)).filter(Boolean).join(' ');
      if (txt) return txt.slice(0, 120);
    }
    if (el.id) {
      const rootNode = el.getRootNode?.() || el.ownerDocument || document;
      try {
        const lbl = rootNode.querySelector?.(`label[for="${CSS.escape(el.id)}"]`)
          || el.ownerDocument?.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (lbl) {
          const txt = cleanText(lbl.innerText || lbl.textContent);
          if (txt) return txt.slice(0, 120);
        }
      } catch (_) {}
    }
    const wrappingLabel = el.closest?.('label');
    if (wrappingLabel && wrappingLabel !== el) {
      const txt = cleanText(wrappingLabel.innerText || wrappingLabel.textContent);
      if (txt) return txt.slice(0, 120);
    }

    const ph = el.getAttribute('placeholder');
    if (ph && cleanText(ph)) return cleanText(ph).slice(0, 120);
    const alt = el.getAttribute('alt');
    if (alt && cleanText(alt)) return cleanText(alt).slice(0, 120);
    const title = el.getAttribute('title');
    if (title && cleanText(title)) return cleanText(title).slice(0, 120);

    const tag = el.tagName;
    if (tag === 'INPUT' && ['button', 'submit', 'reset'].includes((el.type || '').toLowerCase()) && el.value) {
      return cleanText(el.value).slice(0, 120);
    }
    const txt = cleanText(el.innerText || el.textContent);
    if (txt) return txt.slice(0, 120);
    if (tag === 'BUTTON' && el.getAttribute('value')) {
      return cleanText(el.getAttribute('value')).slice(0, 120);
    }
    return '';
  };

  const statesOf = (el, tag) => {
    const states = [];
    if (el.disabled === true || el.getAttribute('aria-disabled') === 'true') states.push('disabled');
    if (el.checked === true || el.getAttribute('aria-checked') === 'true') states.push('checked');
    if (el.selected === true || el.getAttribute('aria-selected') === 'true') states.push('selected');
    if (el.getAttribute('aria-expanded') === 'true' || (tag === 'details' && el.open === true)) states.push('expanded');
    return states;
  };

  const walk = (el, depth) => {
    if (depth > maxDepth || !el || el.nodeType !== 1) return;
    if (!isVisible(el)) return;
    const inter = isInteractive(el);
    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute('role') || tag;
    if (inter || !interactiveOnly) {
      if (inter) {
        const refId = `@e${nextRef++}`;
        window.__herdrRefs.set(refId, el);
        const r = el.getBoundingClientRect();
        const label = labelOf(el);
        const href = includeUrls && tag === 'a' ? el.getAttribute('href') : null;
        const val = 'value' in el && el.type !== 'password' && tag !== 'button' ? String(el.value || '') : '';
        const states = statesOf(el, tag);
        const stateStr = states.map((s) => ` [${s}]`).join('');
        refs.push({ ref: refId, role, tag, label, value: val, states, href, x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });
        const indent = '  '.repeat(Math.min(depth, 6));
        lines.push(`${indent}[${refId}] ${role}${label ? ` "${label}"` : ''}${stateStr}${val ? ` val="${val}"` : ''}${href ? ` -> ${href}` : ''}`);
      } else if (['h1','h2','h3','h4','p','li','label'].includes(tag)) {
        const txt = cleanText(el.innerText).slice(0, 120);
        if (txt) lines.push(`${'  '.repeat(Math.min(depth, 6))}${tag}: ${txt}`);
      }
    }
    if (el.shadowRoot) {
      for (const child of el.shadowRoot.children) walk(child, depth + 1);
    }
    if (tag === 'iframe') {
      try {
        const doc = el.contentDocument;
        if (doc && doc.body) walk(doc.body, depth + 1);
      } catch (_) {}
    }
    for (const child of el.children) walk(child, depth + 1);
  };
  walk(root, 0);
  return { url: location.href, title: document.title, refs, lines };
})
"#;

const RESOLVE_TARGET_JS: &str = r#"
const resolveTarget = (target, index = 0) => {
  if (typeof target !== 'string' || !target.length) {
    throw new Error('browser_invalid_target: empty target');
  }
  if (target.startsWith('@')) {
    const el = window.__herdrRefs?.get(target);
    if (!el || !el.isConnected) {
      throw new Error('browser_stale_ref: element ref ' + target + ' is missing or disconnected; run snapshot again');
    }
    return el;
  }
  const locator = /^(role|label|text)=(.*)$/is.exec(target);
  if (locator) {
    const [, kind, raw] = locator;
    const needle = raw.trim().toLocaleLowerCase();
    if (!needle) throw new Error('browser_invalid_target: empty target');
    const all = [];
    const semantic = { button:['button'], link:['a[href]'], textbox:['input:not([type="button"]):not([type="checkbox"]):not([type="radio"])','textarea','[contenteditable="true"]'], checkbox:['input[type="checkbox"]'], radio:['input[type="radio"]'], combobox:['select','input'], heading:['h1','h2','h3','h4','h5','h6'] };
    const visible = (el) => { const w = el.ownerDocument?.defaultView || window; const s = w.getComputedStyle(el), r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0' && r.width > 0 && r.height > 0; };
    const label = (el) => {
      const parts = [el.getAttribute('aria-label'), el.getAttribute('title')];
      const ids = el.getAttribute('aria-labelledby');
      if (ids) for (const id of ids.split(/\s+/)) { const l = el.ownerDocument.getElementById(id); if (l) parts.push(l.innerText || l.textContent); }
      if (el.labels) for (const l of el.labels) parts.push(l.innerText || l.textContent);
      return parts.filter(Boolean).join(' ').toLocaleLowerCase();
    };
    const walk = (root) => {
      for (const el of root.querySelectorAll?.('*') || []) {
        const role = (el.getAttribute('role') || '').toLocaleLowerCase();
        const match = kind.toLowerCase() === 'role'
          ? (role === needle || (semantic[needle] || []).some(s => el.matches(s)))
          : kind.toLowerCase() === 'label' ? label(el).includes(needle)
          : String(el.innerText || el.textContent || el.value || '').toLocaleLowerCase().includes(needle);
        if (match && visible(el)) all.push(el);
        if (el.shadowRoot) walk(el.shadowRoot);
        if (el.tagName === 'IFRAME') try { if (el.contentDocument) walk(el.contentDocument); } catch (_) {}
      }
    };
    walk(document);
    const hit = all[index];
    if (!hit || !hit.isConnected) throw new Error('browser_element_not_found: ' + target);
    return hit;
  }
  const findInRoot = (root, found) => {
    const hits = root.querySelectorAll ? root.querySelectorAll(target) : [];
    for (const hit of hits) { found.push(hit); if (found.length > index) return found[index]; }
    const all = root.querySelectorAll ? root.querySelectorAll('*') : [];
    for (const node of all) {
      if (node.shadowRoot) {
        const sub = findInRoot(node.shadowRoot, found);
        if (sub) return sub;
      }
      if (node.tagName === 'IFRAME') {
        try {
          if (node.contentDocument) {
            const sub = findInRoot(node.contentDocument, found);
            if (sub) return sub;
          }
        } catch (_) {}
      }
    }
    return null;
  };
  const el = findInRoot(document, []);
  if (!el || !el.isConnected) {
    throw new Error('browser_element_not_found: ' + target);
  }
  return el;
};
"#;

pub fn with_target_index(script: String, target: &str, index: usize) -> Result<String> {
    let target = serde_json::to_string(target)?;
    Ok(script.replace(
        &format!("resolveTarget({target})"),
        &format!("resolveTarget({target}, {index})"),
    ))
}

pub fn query_js(
    target: &str,
    attrs: &[String],
    props: &[String],
    all: bool,
    text: bool,
    index: usize,
) -> Result<String> {
    let t = serde_json::to_string(target)?;
    let a = serde_json::to_string(attrs)?;
    let p = serde_json::to_string(props)?;
    Ok(format!(
        r#"(() => {{ {RESOLVE_TARGET_JS}
const target={t}, attrs={a}, props={p}, all={all}, includeText={text}, index={index};
const resolve=(i)=>{{try{{return resolveTarget(target,i);}}catch(e){{const message=String(e); if(message.includes('browser_element_not_found')||message.includes('browser_stale_ref'))throw e; throw new Error('browser_query_target: '+message);}}}};
const first=all?null:resolve(index);
const clean=(v)=>{{ if(v===null||v===undefined)return null; try{{return JSON.parse(JSON.stringify(v))}}catch(_){{return String(v)}} }};
const read=(el,i)=>{{ try{{const at={{}}, pr={{}}; for(const n of attrs)at[n]=el.getAttribute(n); for(const n of props){{pr[n]=el.type==='password'&&n==='value'?'':clean(el[n]);}} const out={{index:i,tag:el.tagName.toLowerCase(),role:el.getAttribute('role'),attrs:at,props:pr}}; if(!out.role)delete out.role; if(includeText)out.text=String(el.innerText||el.textContent||'').slice(0,2000); return out;}}catch(e){{throw new Error('browser_query_read: '+String(e));}} }};
const els=[]; if(all){{ for(let i=0;i<200;i++){{ try{{els.push(resolve(i));}}catch(e){{if(String(e).includes('browser_element_not_found'))break;throw e;}} }} }} else els.push(first);
return {{url:location.href,title:document.title,matches:els.map((el,i)=>read(el,all?i:index)),count:els.length}};
}})()"#
    ))
}

pub fn action_click_js(target: &str) -> Result<String> {
    action_click_js_indexed(target, 0)
}

pub fn action_click_js_indexed(target: &str, index: usize) -> Result<String> {
    let t_json = serde_json::to_string(target)?;
    Ok(format!(
        "(() => {{ {RESOLVE_TARGET_JS} const el = resolveTarget({t_json}, {index}); el.scrollIntoView({{ block: 'center', inline: 'nearest' }}); const r = el.getBoundingClientRect(); const cx = Math.round(r.left + r.width / 2); const cy = Math.round(r.top + r.height / 2); const doc = el.ownerDocument || document; const win = doc.defaultView || window; const common = {{ bubbles: true, cancelable: true, view: win, clientX: cx, clientY: cy, button: 0, buttons: 1 }}; if (typeof win.PointerEvent === 'function') {{ el.dispatchEvent(new win.PointerEvent('pointerover', common)); el.dispatchEvent(new win.PointerEvent('pointerenter', {{ ...common, bubbles: false }})); }} el.dispatchEvent(new win.MouseEvent('mouseover', common)); el.dispatchEvent(new win.MouseEvent('mouseenter', {{ ...common, bubbles: false }})); if (typeof win.PointerEvent === 'function') {{ el.dispatchEvent(new win.PointerEvent('pointerdown', common)); }} el.dispatchEvent(new win.MouseEvent('mousedown', common)); el.focus?.(); if (typeof win.PointerEvent === 'function') {{ el.dispatchEvent(new win.PointerEvent('pointerup', {{ ...common, buttons: 0 }})); }} el.dispatchEvent(new win.MouseEvent('mouseup', {{ ...common, buttons: 0 }})); el.click(); return {{ ok: true, tag: el.tagName.toLowerCase(), x: cx, y: cy }}; }})()"
    ))
}

pub fn action_fill_js(target: &str, value: &str) -> Result<String> {
    action_fill_js_indexed(target, value, 0)
}
pub fn action_fill_js_indexed(target: &str, value: &str, index: usize) -> Result<String> {
    let t_json = serde_json::to_string(target)?;
    let v_json = serde_json::to_string(value)?;
    Ok(format!(
        "(() => {{ {RESOLVE_TARGET_JS} const el = resolveTarget({t_json}, {index}); const value = {v_json}; const doc = el.ownerDocument || document; const win = doc.defaultView || window; el.scrollIntoView({{ block: 'center', inline: 'nearest' }}); el.focus?.(); if (el.isContentEditable) {{ const sel = win.getSelection?.(); const range = doc.createRange(); range.selectNodeContents(el); sel?.removeAllRanges(); sel?.addRange(range); el.dispatchEvent(new win.InputEvent('beforeinput', {{ bubbles: true, cancelable: true, inputType: 'insertReplacementText', data: value }})); el.textContent = value; el.dispatchEvent(new win.InputEvent('input', {{ bubbles: true, inputType: 'insertReplacementText', data: value }})); el.dispatchEvent(new win.Event('change', {{ bubbles: true }})); return {{ ok: true, tag: el.tagName.toLowerCase(), value: el.textContent }}; }} const proto = el instanceof win.HTMLTextAreaElement ? win.HTMLTextAreaElement.prototype : el instanceof win.HTMLInputElement ? win.HTMLInputElement.prototype : Object.getPrototypeOf(el); const desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null; const prev = el.value; if (desc && desc.set) {{ desc.set.call(el, value); }} else {{ el.value = value; }} if (el._valueTracker && typeof el._valueTracker.setValue === 'function') {{ el._valueTracker.setValue(prev === value ? '' : String(prev ?? '')); }} el.dispatchEvent(new win.Event('input', {{ bubbles: true }})); el.dispatchEvent(new win.Event('change', {{ bubbles: true }})); return {{ ok: true, tag: el.tagName.toLowerCase(), value: el.value }}; }})()"
    ))
}

pub fn action_type_js(target: &str, text: &str) -> Result<String> {
    let t_json = serde_json::to_string(target)?;
    let v_json = serde_json::to_string(text)?;
    Ok(format!(
        "(() => {{ {RESOLVE_TARGET_JS} const el = resolveTarget({t_json}); const text = {v_json}; const doc = el.ownerDocument || document; const win = doc.defaultView || window; el.scrollIntoView({{ block: 'center', inline: 'nearest' }}); el.focus?.(); const proto = el instanceof win.HTMLTextAreaElement ? win.HTMLTextAreaElement.prototype : el instanceof win.HTMLInputElement ? win.HTMLInputElement.prototype : null; const desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null; for (const ch of text) {{ el.dispatchEvent(new win.KeyboardEvent('keydown', {{ key: ch, bubbles: true, cancelable: true }})); el.dispatchEvent(new win.KeyboardEvent('keypress', {{ key: ch, bubbles: true, cancelable: true }})); if (el.isContentEditable) {{ if (!doc.execCommand?.('insertText', false, ch)) {{ el.textContent = (el.textContent || '') + ch; }} el.dispatchEvent(new win.InputEvent('input', {{ bubbles: true, inputType: 'insertText', data: ch }})); }} else if ('value' in el) {{ const s = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length; const e = typeof el.selectionEnd === 'number' ? el.selectionEnd : s; const next = el.value.slice(0, s) + ch + el.value.slice(e); const prev = el.value; if (desc && desc.set) desc.set.call(el, next); else el.value = next; try {{ el.selectionStart = el.selectionEnd = s + ch.length; }} catch (_) {{}} if (el._valueTracker?.setValue) el._valueTracker.setValue(prev === next ? '' : String(prev ?? '')); el.dispatchEvent(new win.InputEvent('input', {{ bubbles: true, inputType: 'insertText', data: ch }})); }} el.dispatchEvent(new win.KeyboardEvent('keyup', {{ key: ch, bubbles: true, cancelable: true }})); }} return {{ ok: true, tag: el.tagName.toLowerCase(), typed: text.length }}; }})()"
    ))
}

pub fn action_select_js(target: &str, value: &str) -> Result<String> {
    let t_json = serde_json::to_string(target)?;
    let v_json = serde_json::to_string(value)?;
    Ok(format!(
        "(() => {{ {RESOLVE_TARGET_JS} const el = resolveTarget({t_json}); const wanted = {v_json}; const doc = el.ownerDocument || document; const win = doc.defaultView || window; if (el.tagName !== 'SELECT') {{ throw new Error('browser_not_select: target is ' + el.tagName.toLowerCase()); }} el.scrollIntoView({{ block: 'center', inline: 'nearest' }}); el.focus?.(); const opt = Array.from(el.options).find(o => o.value === wanted || o.text.trim() === wanted); if (!opt) {{ throw new Error('browser_option_not_found: ' + wanted); }} const prev = el.value; const desc = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, 'value'); if (desc && desc.set) desc.set.call(el, opt.value); else el.value = opt.value; opt.selected = true; if (el._valueTracker?.setValue) el._valueTracker.setValue(prev); el.dispatchEvent(new win.Event('input', {{ bubbles: true }})); el.dispatchEvent(new win.Event('change', {{ bubbles: true }})); return {{ ok: true, value: el.value, label: opt.text.trim() }}; }})()"
    ))
}

pub fn action_check_js(target: &str, desired: bool) -> Result<String> {
    let t_json = serde_json::to_string(target)?;
    let d_json = if desired { "true" } else { "false" };
    Ok(format!(
        "(() => {{ {RESOLVE_TARGET_JS} const el = resolveTarget({t_json}); const desired = {d_json}; const doc = el.ownerDocument || document; const win = doc.defaultView || window; el.scrollIntoView({{ block: 'center', inline: 'nearest' }}); const role = el.getAttribute('role'); if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) {{ if (el.type === 'radio' && !desired) {{ throw new Error('browser_invalid_action: cannot uncheck a radio button'); }} if (Boolean(el.checked) !== desired) {{ el.click(); if (Boolean(el.checked) !== desired) {{ const desc = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'checked'); if (desc && desc.set) desc.set.call(el, desired); else el.checked = desired; el.dispatchEvent(new win.Event('input', {{ bubbles: true }})); el.dispatchEvent(new win.Event('change', {{ bubbles: true }})); }} }} return {{ ok: true, checked: Boolean(el.checked) }}; }} if (role === 'checkbox' || role === 'switch') {{ const cur = el.getAttribute('aria-checked') === 'true'; if (cur !== desired) el.click(); return {{ ok: true, checked: el.getAttribute('aria-checked') === 'true' }}; }} throw new Error('browser_not_checkable: target is ' + el.tagName.toLowerCase()); }})()"
    ))
}

pub fn action_hover_js(target: &str) -> Result<String> {
    let t_json = serde_json::to_string(target)?;
    Ok(format!(
        "(() => {{ {RESOLVE_TARGET_JS} const el = resolveTarget({t_json}); el.scrollIntoView({{ block: 'center', inline: 'nearest' }}); const r = el.getBoundingClientRect(); const cx = Math.round(r.left + r.width / 2); const cy = Math.round(r.top + r.height / 2); const doc = el.ownerDocument || document; const win = doc.defaultView || window; const common = {{ bubbles: true, cancelable: true, view: win, clientX: cx, clientY: cy }}; if (typeof win.PointerEvent === 'function') {{ el.dispatchEvent(new win.PointerEvent('pointerover', common)); el.dispatchEvent(new win.PointerEvent('pointerenter', {{ ...common, bubbles: false }})); el.dispatchEvent(new win.PointerEvent('pointermove', common)); }} el.dispatchEvent(new win.MouseEvent('mouseover', common)); el.dispatchEvent(new win.MouseEvent('mouseenter', {{ ...common, bubbles: false }})); el.dispatchEvent(new win.MouseEvent('mousemove', common)); return {{ ok: true, tag: el.tagName.toLowerCase(), x: cx, y: cy }}; }})()"
    ))
}

pub fn action_focus_js(target: &str) -> Result<String> {
    let t_json = serde_json::to_string(target)?;
    Ok(format!(
        "(() => {{ {RESOLVE_TARGET_JS} const el = resolveTarget({t_json}); el.scrollIntoView({{ block: 'center', inline: 'nearest' }}); el.focus?.(); return {{ ok: true, tag: el.tagName.toLowerCase(), active: (el.ownerDocument || document).activeElement === el }}; }})()"
    ))
}

pub fn action_read_text_js(selector: Option<&str>) -> Result<String> {
    match selector {
        Some(sel) => {
            let s_json = serde_json::to_string(sel)?;
            Ok(format!(
                "(() => {{ {RESOLVE_TARGET_JS} const el = resolveTarget({s_json}); return (el.innerText || el.textContent || '').trim(); }})()"
            ))
        }
        None => Ok(
            "(() => (document.body?.innerText || document.documentElement?.textContent || '').trim())()".to_owned(),
        ),
    }
}

pub fn wait_selector_js(target: &str) -> Result<String> {
    let t_json = serde_json::to_string(target)?;
    Ok(format!(
        "(() => {{ {RESOLVE_TARGET_JS} try {{ resolveTarget({t_json}); return true; }} catch (_) {{ return false; }} }})()"
    ))
}

pub fn wait_text_js(text: &str) -> Result<String> {
    let t_json = serde_json::to_string(text)?;
    Ok(format!(
        "(() => (document.body?.innerText || document.documentElement?.textContent || '').includes({t_json}))()"
    ))
}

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

  const deepEl = (x, y) => {
    let el = document.elementFromPoint(x, y);
    while (el && el.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  };

  const onMove = (e) => {
    const el = deepEl(e.clientX, e.clientY);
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
    const el = deepEl(e.clientX, e.clientY);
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

pub const SELECT_HOOK_JS: &str = r#"
(() => {
  if (window.__herdrSelectHookInstalled) return;
  window.__herdrSelectHookInstalled = true;
  if (!window.__herdrSelectMap) window.__herdrSelectMap = new Map();
  let seq = 0;
  let lastPosted = null;

  const getSelectId = (sel) => {
    for (const [id, el] of window.__herdrSelectMap.entries()) {
      if (el === sel) return id;
    }
    seq += 1;
    const id = 'sel-' + Date.now() + '-' + seq;
    window.__herdrSelectMap.set(id, sel);
    return id;
  };

  const computeTopRect = (sel) => {
    const r = sel.getBoundingClientRect();
    let x = r.left;
    let y = r.top;
    let curWin = sel.ownerDocument?.defaultView || window;
    while (curWin && curWin !== window.top) {
      try {
        const frame = curWin.frameElement;
        if (!frame) break;
        const fr = frame.getBoundingClientRect();
        x += fr.left + (frame.clientLeft || 0);
        y += fr.top + (frame.clientTop || 0);
        curWin = curWin.parent;
      } catch (_) {
        break;
      }
    }
    return { x, y, w: r.width, h: r.height };
  };

  const onSelectEvent = (e) => {
    const rawTarget = e.target;
    if (!rawTarget || typeof rawTarget.closest !== 'function') return;
    const sel = rawTarget.closest('select');
    if (!sel || sel.multiple || sel.size > 1 || sel.disabled) return;
    e.preventDefault();
    const now = Date.now();
    if (lastPosted && lastPosted.el === sel && now - lastPosted.ts < 150) {
      return;
    }
    lastPosted = { el: sel, ts: now };
    const select_id = getSelectId(sel);
    const rect = computeTopRect(sel);
    const options = Array.from(sel.options).map((opt, index) => ({
      index,
      label: opt.label || opt.textContent || '',
      value: opt.value ?? '',
      disabled: !!opt.disabled,
      selected: !!opt.selected,
    }));
    window.webkit?.messageHandlers?.herdrSelect?.postMessage(
      JSON.stringify({
        select_id,
        rect,
        selected_index: sel.selectedIndex,
        options,
      })
    );
  };

  document.addEventListener('mousedown', onSelectEvent, true);
  document.addEventListener('click', onSelectEvent, true);
})();
"#;

pub fn select_option_by_id_js(select_id: &str, index: i64) -> anyhow::Result<String> {
    let escaped_id = serde_json::to_string(select_id)?;
    Ok(format!(
        "(() => {{ \
            const findSelect = (win, id) => {{ \
                if (!win) return null; \
                const hit = win.__herdrSelectMap?.get(id); \
                if (hit && hit.isConnected) return {{ win, sel: hit, map: win.__herdrSelectMap }}; \
                const doc = win.document; \
                if (!doc) return null; \
                const frames = doc.querySelectorAll('iframe, frame'); \
                for (const f of frames) {{ \
                    try {{ \
                        const sub = findSelect(f.contentWindow, id); \
                        if (sub) return sub; \
                    }} catch (_) {{}} \
                }} \
                return null; \
            }}; \
            const found = findSelect(window, {escaped_id}); \
            if (!found) return false; \
            const {{ win, sel, map }} = found; \
            if ({index} < 0 || {index} >= sel.options.length) return false; \
            sel.selectedIndex = {index}; \
            const Ev = win.Event || Event; \
            sel.dispatchEvent(new Ev('input', {{ bubbles: true, composed: true }})); \
            sel.dispatchEvent(new Ev('change', {{ bubbles: true, composed: true }})); \
            map.delete({escaped_id}); \
            return true; \
        }})()"
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_script_covers_shadow_iframe_labels_and_states() {
        assert!(A11Y_SNAPSHOT_JS.contains("el.shadowRoot"));
        assert!(A11Y_SNAPSHOT_JS.contains("el.contentDocument"));
        assert!(A11Y_SNAPSHOT_JS.contains("aria-labelledby"));
        assert!(A11Y_SNAPSHOT_JS.contains("label[for="));
        assert!(A11Y_SNAPSHOT_JS.contains("'disabled'"));
        assert!(A11Y_SNAPSHOT_JS.contains("'checked'"));
        assert!(A11Y_SNAPSHOT_JS.contains("'selected'"));
        assert!(A11Y_SNAPSHOT_JS.contains("'expanded'"));
    }

    #[test]
    fn ref_resolution_checks_is_connected_before_query_selector() {
        let click_js = action_click_js("@e3").unwrap();
        assert!(click_js.contains("browser_stale_ref"));
        assert!(click_js.contains("el.isConnected"));
        assert!(click_js.contains("target.startsWith('@')"));
        assert!(click_js.contains("PointerEvent"));
    }

    #[test]
    fn fill_uses_native_value_setter_and_contenteditable() {
        let fill_js = action_fill_js("@e1", "hello").unwrap();
        assert!(fill_js.contains("HTMLInputElement.prototype"));
        assert!(fill_js.contains("HTMLTextAreaElement.prototype"));
        assert!(fill_js.contains("isContentEditable"));
        assert!(fill_js.contains("_valueTracker"));
    }

    #[test]
    fn query_script_requests_fields_limits_text_and_masks_password() {
        let js = query_js("role=button", &["title".into()], &["value".into()], true, true, 2).unwrap();
        for needle in ["title", "value", "200", "2000", "el.type==='password'&&n==='value'", "resolveTarget(target,i)"] {
            assert!(js.contains(needle), "missing {needle}");
        }
    }

    #[test]
    fn locators_and_index_are_in_shared_resolver_and_actions() {
        for needle in ["role|label|text", "all[index]", "findInRoot(document, [])", "querySelectorAll(target)"] {
            assert!(RESOLVE_TARGET_JS.contains(needle), "missing {needle}");
        }
        let click = action_click_js("text=go").unwrap();
        assert!(click.contains("role|label|text"));
        assert!(action_read_text_js(Some("label=email")).unwrap().contains("role|label|text"));
    }

    #[test]
    fn textbox_semantic_selectors_keep_compound_css_intact() {
        let js = query_js("role=textbox", &[], &[], false, false, 0).unwrap();
        assert!(js.contains("textbox:['input:not([type=\"button\"]):not([type=\"checkbox\"]):not([type=\"radio\"])'"));
        assert!(js.contains(".some(s => el.matches(s))"));
        assert!(!js.contains(".split(',')"));
    }

    #[test]
    fn indexed_action_scripts_pass_index_to_shared_resolver() {
        let click = action_click_js_indexed("text=Send", 2).unwrap();
        assert!(click.contains("resolveTarget(\"text=Send\", 2)"));
        let fill = action_fill_js_indexed("label=Email", "a@b.test", 1).unwrap();
        assert!(fill.contains("resolveTarget(\"label=Email\", 1)"));
        let text = with_target_index(action_read_text_js(Some("text=Email")).unwrap(), "text=Email", 3).unwrap();
        assert!(text.contains("resolveTarget(\"text=Email\", 3)"));
    }

    #[test]
    fn select_hook_intercepts_single_select_and_computes_iframe_rect() {
        assert!(SELECT_HOOK_JS.contains("herdrSelect"));
        assert!(SELECT_HOOK_JS.contains("sel.multiple || sel.size > 1"));
        assert!(SELECT_HOOK_JS.contains("e.preventDefault()"));
        assert!(SELECT_HOOK_JS.contains("curWin.frameElement"));
        let apply_js = select_option_by_id_js("sel-1", 2).unwrap();
        assert!(apply_js.contains("sel.selectedIndex = 2"));
        assert!(apply_js.contains("'input'"));
        assert!(apply_js.contains("'change'"));
        assert!(apply_js.contains("bubbles: true"));
    }
}
