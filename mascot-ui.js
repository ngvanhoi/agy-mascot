// Standalone Shadow-DOM Mini UI for AGY Mascot (0 deps, 0 host CSS pollution)
// Opens on right-click on any mascot; shows a subtle restore button above composer only when all mascots are OFF.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') {
    root.__agyMascotUi = api;
    try {
      if (root.window && root.window !== root) root.window.__agyMascotUi = api;
    } catch {}
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const PRESETS = {
    off: { c: 0, k: 0, d: 0, w: 0, minis: false },
    crab: { c: 1, k: 1, d: 0, w: 0, minis: false },
    dual: { c: 1, k: 1, d: 0, w: 0, minis: false },
    minis: { c: 1, k: 1, d: 0, w: 0, minis: true },
    quad: { c: 1, k: 1, d: 1, w: 1, minis: false },
    'quad-minis': { c: 1, k: 1, d: 1, w: 1, minis: true },
  };

  function parseRoster(spec) {
    if (typeof spec !== 'string') return { ...PRESETS.crab };
    if (Object.prototype.hasOwnProperty.call(PRESETS, spec)) return { ...PRESETS[spec] };
    const m = /^r:(?:([ckdw][0-4](?:,[ckdw][0-4])*)?(\+m)?)$/.exec(spec);
    if (!m) return { ...PRESETS.crab };
    const out = { c: 0, k: 0, d: 0, w: 0, minis: Boolean(m[2]) };
    if (m[1]) {
      for (const tok of m[1].split(',')) {
        const k = tok[0];
        if (k === 'c' || k === 'k' || k === 'd' || k === 'w') out[k] = Number(tok.slice(1)) > 0 ? 1 : 0;
      }
    }
    return out;
  }

  function encodeRoster(r) {
    const c = r.c ? 1 : 0;
    const k = r.k ? 1 : 0;
    const d = r.d ? 1 : 0;
    const w = r.w ? 1 : 0;
    const m = Boolean(r.minis);
    if (!c && !k && !d && !w && !m) return 'off';
    if (c && k && !d && !w) return m ? 'minis' : 'crab';
    if (c && k && d && w) return m ? 'quad-minis' : 'quad';
    const parts = [];
    if (c) parts.push('c1');
    if (k) parts.push('k1');
    if (d) parts.push('d1');
    if (w) parts.push('w1');
    return 'r:' + parts.join(',') + (m ? '+m' : '');
  }

  const PET_ROWS = [
    { key: 'c', label: 'Crab', color: '#d97757' },
    { key: 'k', label: 'Cat', color: '#947fd6' },
    { key: 'd', label: 'Dragon', color: '#cbd5e1' },
    { key: 'w', label: 'Whale', color: '#4e6fff' },
    { key: 'minis', label: 'Minis (×3)', color: '#fb923c' },
  ];

  const QUICK_PRESETS = [
    { id: 'off', label: 'Off' },
    { id: 'crab', label: 'Duo' },
    { id: 'quad', label: 'Quad' },
    { id: 'quad-minis', label: 'Full' },
  ];

  const SHADOW_CSS = `
    :host { all: initial; }
    .pop {
      position: fixed;
      z-index: 2147483000;
      width: 228px;
      padding: 10px;
      border-radius: 12px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 12px;
      line-height: 1.3;
      color: var(--fg);
      background: var(--bg);
      border: 1px solid var(--bd);
      box-shadow: var(--sh);
      backdrop-filter: blur(14px) saturate(140%);
      -webkit-backdrop-filter: blur(14px) saturate(140%);
      user-select: none;
      box-sizing: border-box;
      animation: popIn 110ms cubic-bezier(.22,1,.36,1);
    }
    .pop[data-theme="dark"] {
      --bg: rgba(20, 21, 26, 0.94);
      --fg: #eef1f6;
      --muted: #98a2b3;
      --bd: rgba(255, 255, 255, 0.11);
      --row-hov: rgba(255, 255, 255, 0.06);
      --track: rgba(255, 255, 255, 0.16);
      --pill-bg: rgba(255, 255, 255, 0.06);
      --pill-act: rgba(99, 102, 241, 0.28);
      --pill-act-bd: rgba(129, 140, 248, 0.6);
      --sh: 0 12px 32px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(0, 0, 0, 0.28);
    }
    .pop[data-theme="light"] {
      --bg: rgba(252, 253, 255, 0.96);
      --fg: #111827;
      --muted: #64748b;
      --bd: rgba(15, 23, 42, 0.12);
      --row-hov: rgba(15, 23, 42, 0.05);
      --track: rgba(15, 23, 42, 0.16);
      --pill-bg: rgba(15, 23, 42, 0.05);
      --pill-act: rgba(79, 70, 229, 0.14);
      --pill-act-bd: rgba(79, 70, 229, 0.45);
      --sh: 0 10px 28px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.06);
    }
    @keyframes popIn {
      from { opacity: 0; transform: translateY(4px) scale(0.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 2px 4px 8px;
      border-bottom: 1px solid var(--bd);
      margin-bottom: 6px;
    }
    .title { font-weight: 600; font-size: 12px; letter-spacing: 0.01em; }
    .close {
      all: unset;
      cursor: pointer;
      width: 20px;
      height: 20px;
      display: grid;
      place-items: center;
      border-radius: 6px;
      color: var(--muted);
      font-size: 14px;
    }
    .close:hover { background: var(--row-hov); color: var(--fg); }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 5px 6px;
      border-radius: 7px;
      cursor: pointer;
    }
    .row:hover { background: var(--row-hov); }
    .lbl { display: inline-flex; align-items: center; gap: 8px; }
    .dot { width: 8px; height: 8px; border-radius: 2px; flex-shrink: 0; }
    .sw {
      position: relative;
      width: 28px;
      height: 16px;
      border-radius: 999px;
      background: var(--track);
      transition: background 140ms ease;
      flex-shrink: 0;
    }
    .sw::after {
      content: "";
      position: absolute;
      top: 2px;
      left: 2px;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: #fff;
      box-shadow: 0 1px 2px rgba(0,0,0,0.28);
      transition: transform 140ms cubic-bezier(.22,1,.36,1);
    }
    .row[data-on="1"] .sw { background: var(--accent, #6366f1); }
    .row[data-on="1"] .sw::after { transform: translateX(12px); }
    .sep { height: 1px; background: var(--bd); margin: 6px 0; }
    .pills { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-top: 6px; }
    .pill {
      all: unset;
      text-align: center;
      padding: 4px 0;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      color: var(--muted);
      background: var(--pill-bg);
      border: 1px solid transparent;
    }
    .pill:hover { color: var(--fg); background: var(--row-hov); }
    .pill[data-active="1"] {
      color: var(--fg);
      background: var(--pill-act);
      border-color: var(--pill-act-bd);
    }
  `;

  function createMascotUi(opts) {
    const doc = opts.doc || document;
    const win = opts.win || window;
    const onChange = typeof opts.onChange === 'function' ? opts.onChange : () => {};

    let cfg = { mascot: opts.initialCfg?.mascot || 'crab', winter: Boolean(opts.initialCfg?.winter) };
    let isLight = Boolean(opts.isLight);
    let anchorEl = opts.anchorEl || null;
    let open = false;
    let host = null;
    let shadow = null;
    let pop = null;
    let restoreBtn = null;
    let rowEls = new Map();
    let winterRow = null;
    let pillEls = new Map();

    function emit(next) {
      cfg = { mascot: next.mascot, winter: Boolean(next.winter) };
      syncUiState();
      onChange({ ...cfg });
    }

    function ensureHost() {
      if (host && host.isConnected) return;
      host = doc.createElement('div');
      host.id = 'agy-mascot-ui-host';
      host.setAttribute('data-agy-mascot-ui', '1');
      shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
      const st = doc.createElement('style');
      st.textContent = SHADOW_CSS;
      shadow.appendChild(st);
      (doc.body || doc.documentElement).appendChild(host);
    }

    function buildPopover() {
      ensureHost();
      if (pop) return pop;
      pop = doc.createElement('div');
      pop.className = 'pop';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Mascot Settings');

      const hdr = doc.createElement('div');
      hdr.className = 'hdr';
      const title = doc.createElement('span');
      title.className = 'title';
      title.textContent = 'Mascot';
      const cls = doc.createElement('button');
      cls.type = 'button';
      cls.className = 'close';
      cls.textContent = '×';
      cls.setAttribute('aria-label', 'Close');
      cls.addEventListener('click', (e) => { e.stopPropagation(); closePopover(); });
      hdr.appendChild(title);
      hdr.appendChild(cls);
      pop.appendChild(hdr);

      rowEls.clear();
      for (const item of PET_ROWS) {
        const row = doc.createElement('div');
        row.className = 'row';
        row.setAttribute('role', 'switch');
        row.setAttribute('data-pet', item.key);
        row.style.setProperty('--accent', item.color);

        const lbl = doc.createElement('span');
        lbl.className = 'lbl';
        const dot = doc.createElement('span');
        dot.className = 'dot';
        dot.style.background = item.color;
        const txt = doc.createElement('span');
        txt.textContent = item.label;
        lbl.appendChild(dot);
        lbl.appendChild(txt);

        const sw = doc.createElement('span');
        sw.className = 'sw';
        row.appendChild(lbl);
        row.appendChild(sw);

        row.addEventListener('click', (e) => {
          e.stopPropagation();
          const r = parseRoster(cfg.mascot);
          if (item.key === 'minis') r.minis = !r.minis;
          else r[item.key] = r[item.key] ? 0 : 1;
          emit({ mascot: encodeRoster(r), winter: cfg.winter });
        });
        pop.appendChild(row);
        rowEls.set(item.key, row);
      }

      const sep1 = doc.createElement('div');
      sep1.className = 'sep';
      pop.appendChild(sep1);

      winterRow = doc.createElement('div');
      winterRow.className = 'row';
      winterRow.setAttribute('role', 'switch');
      winterRow.setAttribute('data-winter', '1');
      winterRow.style.setProperty('--accent', '#ef4444');
      const wLbl = doc.createElement('span');
      wLbl.className = 'lbl';
      const wDot = doc.createElement('span');
      wDot.className = 'dot';
      wDot.style.background = '#ef4444';
      const wTxt = doc.createElement('span');
      wTxt.textContent = 'Winter Hat & Scarf';
      wLbl.appendChild(wDot);
      wLbl.appendChild(wTxt);
      const wSw = doc.createElement('span');
      wSw.className = 'sw';
      winterRow.appendChild(wLbl);
      winterRow.appendChild(wSw);
      winterRow.addEventListener('click', (e) => {
        e.stopPropagation();
        emit({ mascot: cfg.mascot, winter: !cfg.winter });
      });
      pop.appendChild(winterRow);

      const sep2 = doc.createElement('div');
      sep2.className = 'sep';
      pop.appendChild(sep2);

      const pills = doc.createElement('div');
      pills.className = 'pills';
      pillEls.clear();
      for (const p of QUICK_PRESETS) {
        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'pill';
        btn.setAttribute('data-preset', p.id);
        btn.textContent = p.label;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          emit({ mascot: p.id, winter: cfg.winter });
        });
        pills.appendChild(btn);
        pillEls.set(p.id, btn);
      }
      pop.appendChild(pills);

      shadow.appendChild(pop);
      return pop;
    }

    function syncUiState() {
      syncRestoreBtn();
      if (!pop) return;
      pop.setAttribute('data-theme', isLight ? 'light' : 'dark');
      const r = parseRoster(cfg.mascot);
      for (const [k, el] of rowEls.entries()) {
        const on = k === 'minis' ? Boolean(r.minis) : Boolean(r[k]);
        el.setAttribute('data-on', on ? '1' : '0');
        el.setAttribute('aria-checked', on ? 'true' : 'false');
      }
      if (winterRow) {
        winterRow.setAttribute('data-on', cfg.winter ? '1' : '0');
        winterRow.setAttribute('aria-checked', cfg.winter ? 'true' : 'false');
      }
      const norm = encodeRoster(r);
      for (const [id, btn] of pillEls.entries()) {
        btn.setAttribute('data-active', norm === id ? '1' : '0');
      }
    }

    function positionPopover(clientX, clientY) {
      if (!pop) return;
      const vw = win.innerWidth || 1280;
      const vh = win.innerHeight || 720;
      const w = 228;
      const h = 268;
      const x = Math.max(12, Math.min(vw - w - 12, (clientX || vw - w - 24) - w / 2));
      const y = Math.max(12, Math.min(vh - h - 12, (clientY || vh - h - 80) - h - 12));
      pop.style.left = `${Math.round(x)}px`;
      pop.style.top = `${Math.round(y)}px`;
    }

    function openPopover(clientX, clientY) {
      buildPopover();
      open = true;
      pop.style.display = 'block';
      syncUiState();
      positionPopover(clientX, clientY);
    }

    function closePopover() {
      open = false;
      if (pop) pop.style.display = 'none';
    }

    function removeRestoreBtn() {
      if (restoreBtn) {
        try { restoreBtn.remove(); } catch {}
        restoreBtn = null;
      }
    }

    function syncRestoreBtn() {
      // Only show the subtle restore button when ALL mascots are OFF
      if (cfg.mascot !== 'off' || !anchorEl || !anchorEl.isConnected) {
        removeRestoreBtn();
        return;
      }
      if (!restoreBtn) {
        restoreBtn = doc.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.id = 'agy-mascot-restore-btn';
        restoreBtn.className = 'agy-mascot-restore-btn';
        restoreBtn.title = 'Mascot Settings';
        restoreBtn.setAttribute('aria-label', 'Mascot Settings');
        restoreBtn.textContent = '●';
        restoreBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const r = restoreBtn.getBoundingClientRect ? restoreBtn.getBoundingClientRect() : null;
          if (open) closePopover();
          else openPopover(r ? r.left : undefined, r ? r.top : undefined);
        });
      }
      if (restoreBtn.parentElement !== anchorEl) {
        anchorEl.setAttribute('data-ag-cs-crab-anchor', 'composer');
        anchorEl.appendChild(restoreBtn);
      }
    }

    function onContextMenu(e) {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      if (!target.closest('.ag-cs-dual-stage, .ag-v2-mascot-actor')) return;
      e.preventDefault();
      e.stopPropagation();
      openPopover(e.clientX, e.clientY);
    }

    function onPointerDown(e) {
      if (!open) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (host && (path.includes(host) || e.target === host)) return;
      if (restoreBtn && (path.includes(restoreBtn) || e.target === restoreBtn)) return;
      closePopover();
    }

    function onKeyDown(e) {
      if (open && e.key === 'Escape') {
        e.stopPropagation();
        closePopover();
      }
    }

    doc.addEventListener('contextmenu', onContextMenu, true);
    doc.addEventListener('pointerdown', onPointerDown, true);
    doc.addEventListener('keydown', onKeyDown, true);
    syncRestoreBtn();

    return {
      update(nextCfg, meta = {}) {
        if (nextCfg) cfg = { mascot: nextCfg.mascot, winter: Boolean(nextCfg.winter) };
        if (meta.isLight !== undefined) isLight = Boolean(meta.isLight);
        if (meta.anchorEl !== undefined) anchorEl = meta.anchorEl;
        syncUiState();
      },
      openAt: openPopover,
      close: closePopover,
      isOpen: () => open,
      destroy() {
        doc.removeEventListener('contextmenu', onContextMenu, true);
        doc.removeEventListener('pointerdown', onPointerDown, true);
        doc.removeEventListener('keydown', onKeyDown, true);
        closePopover();
        removeRestoreBtn();
        if (host) { try { host.remove(); } catch {} host = null; }
        shadow = null;
        pop = null;
        rowEls.clear();
        pillEls.clear();
        winterRow = null;
      },
    };
  }

  return Object.freeze({
    parseRoster,
    encodeRoster,
    createMascotUi,
  });
});
