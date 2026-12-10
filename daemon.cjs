#!/usr/bin/env node
// Standalone Mascot-Only Mini-Plugin for Google Antigravity
// Built upon Obsidian Prism (https://github.com/RMvdesi/obsidian-prism) by @RMvdesi, GPL-3.0.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

const ROOT = __dirname;
const PID_FILE = path.join(ROOT, '.daemon.pid');
const LOG_FILE = path.join(ROOT, 'daemon.log');
const CONFIG_FILE = path.join(ROOT, 'config.json');
const PORT_FILE = path.join(os.homedir(), '.config', 'Antigravity', 'DevToolsActivePort');
const MAX_LOG_BYTES = 32 * 1024;
const POLL_MS = 10_000;
const VALID_MASCOT_RE = /^(?:off|crab|dual|minis|quad|quad-minis|r:(?:[ckdw][0-4](?:,[ckdw][0-4])*)?(?:\+m)?)$/;

const CSS_TEXT = fs.readFileSync(path.join(ROOT, 'mascot.css'), 'utf8');
const WINTER_JS = fs.readFileSync(path.join(ROOT, 'mascot-winter-decor.js'), 'utf8');
const RIG_JS = fs.readFileSync(path.join(ROOT, 'dual-mascot-rig.js'), 'utf8');

function log(msg, logFile = LOG_FILE) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > MAX_LOG_BYTES) {
      fs.writeFileSync(logFile, line);
    } else {
      fs.appendFileSync(logFile, line);
    }
  } catch {}
}

function normalizeConfig(raw) {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const m = typeof obj.mascot === 'string' ? obj.mascot.trim() : '';
  return {
    mascot: VALID_MASCOT_RE.test(m) ? m : 'crab',
    winter: Boolean(obj.winter),
  };
}

function readConfig(configFile = CONFIG_FILE) {
  try {
    return normalizeConfig(JSON.parse(fs.readFileSync(configFile, 'utf8')));
  } catch {
    return { mascot: 'crab', winter: false };
  }
}

function readPort(portFile = PORT_FILE) {
  try {
    const first = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0]?.trim();
    if (!first || !/^\d+$/.test(first)) return null;
    const port = Number(first);
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
  } catch {
    return null;
  }
}

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function filterAntigravityTargets(items) {
  if (!Array.isArray(items)) return [];
  return items.filter(
    (t) =>
      t &&
      t.type === 'page' &&
      typeof t.webSocketDebuggerUrl === 'string' &&
      !String(t.url || '').startsWith('devtools://') &&
      (/antigravity/i.test(String(t.title || '')) || /workbench|index\.html/i.test(String(t.url || '')))
  );
}

async function listTargets(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
  if (!res.ok) return [];
  return filterAntigravityTargets(await res.json());
}

function cdpEval(wsUrl, expression) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error('CDP eval timeout'));
    }, 5000);
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
    });
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.id !== 1) return;
        clearTimeout(timer);
        try { ws.close(); } catch {}
        if (msg.result?.exceptionDetails) {
          reject(new Error(msg.result.exceptionDetails.text || 'Eval error'));
        } else {
          resolve(msg.result?.result?.value);
        }
      } catch {}
    });
    ws.addEventListener('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function buildUpdateExpression(cfg) {
  return `(() => {
    if (window.__agyMascotOnly && typeof window.__agyMascotOnly.update === 'function') {
      window.__agyMascotOnly.update(${JSON.stringify(normalizeConfig(cfg))});
      return 'updated';
    }
    return 'unmounted';
  })()`;
}

function buildMountExpression(cfg) {
  const cfgJson = JSON.stringify(normalizeConfig(cfg));
  const cssJson = JSON.stringify(CSS_TEXT);
  return `(() => {
    const cfg = ${cfgJson};
    if (window.__agyMascotOnly && typeof window.__agyMascotOnly.update === 'function') {
      window.__agyMascotOnly.update(cfg);
      return 'updated';
    }
    const doc = document;
    const html = doc.documentElement;
    if (!doc.getElementById('agy-mascot-only-css')) {
      const st = doc.createElement('style');
      st.id = 'agy-mascot-only-css';
      st.textContent = ${cssJson};
      (doc.head || html).appendChild(st);
    }
    ${WINTER_JS}
    ${RIG_JS}

    let stateCfg = cfg;
    let stage = null;
    let rig = null;
    let anchor = null;
    let observer = null;
    let statusTimer = null;
    let syncTimer = 0;
    let lastStreaming = false;

    function syncThemeAttr() {
      try {
        const cls = (html.className + ' ' + (doc.body?.className || '')).toLowerCase();
        const isLight = cls.includes('light') && !cls.includes('dark');
        if (isLight) html.setAttribute('data-ag-cs-theme', 'light');
        else html.removeAttribute('data-ag-cs-theme');
      } catch {}
    }

    function findComposerCard() {
      const boxes = doc.querySelectorAll('[data-testid="agent-input-box"]');
      for (const box of boxes) {
        const r = box.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return box.querySelector('.surface-composer-card') || box;
      }
      const fallback = doc.querySelector('.surface-composer-card');
      if (fallback) {
        const r = fallback.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return fallback;
      }
      return null;
    }

    function buildRigState(streaming) {
      return {
        camp: 'gemini',
        mascot: stateCfg.mascot,
        streaming: Boolean(streaming),
        streamTier: 2,
        hasError: false,
        yieldMode: 'none',
        leapOffsetY: 0,
        popoverRightWidth: 0,
        leftReserveWidth: 0,
        rightReserveWidth: 0,
        miniPileEnabled: /minis$|\\+m$/.test(stateCfg.mascot),
        orchestrator: false,
        reducedMotion: false,
        winter: Boolean(stateCfg.winter),
      };
    }

    function unmountRig() {
      if (rig) { try { (rig.dispose || rig.destroy)?.call(rig); } catch {} rig = null; }
      if (stage) { try { stage.remove(); } catch {} stage = null; }
      if (anchor) { try { anchor.removeAttribute('data-ag-cs-crab-anchor'); } catch {} anchor = null; }
      html.removeAttribute('data-ag-cs-has-crab');
    }

    function sync(forceStateUpdate = false) {
      if (!stateCfg || stateCfg.mascot === 'off') {
        unmountRig();
        return;
      }
      // Fast path: anchor still mounted & no config/streaming change -> zero layout reflow
      if (!forceStateUpdate && anchor && anchor.isConnected && stage && stage.parentElement === anchor && rig) {
        return;
      }
      const card = findComposerCard();
      if (!card) {
        if (stage && !stage.isConnected) unmountRig();
        return;
      }
      syncThemeAttr();
      html.setAttribute('data-ag-cs-style', '1');
      html.setAttribute('data-ag-cs-has-crab', '1');
      if (!stage) {
        stage = doc.createElement('div');
        stage.className = 'ag-cs-crab ag-cs-dual-stage';
        stage.setAttribute('data-mascot-stage', 'true');
        stage.setAttribute('aria-hidden', 'true');
      }
      if (anchor !== card || stage.parentElement !== card) {
        if (anchor) { try { anchor.removeAttribute('data-ag-cs-crab-anchor'); } catch {} }
        card.setAttribute('data-ag-cs-crab-anchor', 'composer');
        card.appendChild(stage);
        anchor = card;
      }
      const rigState = buildRigState(lastStreaming);
      const mod = window.__agDualMascotRig;
      const mountFn = mod && (mod.mountDualMascotStage || mod.createDualMascotRig);
      if (!rig && mountFn) {
        try { rig = mountFn(stage, rigState); } catch {}
      } else if (rig && typeof rig.setState === 'function') {
        try { rig.setState(rigState); } catch {}
      }
    }

    function scheduleSync() {
      if (anchor && anchor.isConnected && stage && stage.parentElement === anchor && rig) return;
      if (syncTimer) return;
      syncTimer = setTimeout(() => {
        syncTimer = 0;
        sync(false);
      }, 220);
    }

    function pollLightweightState() {
      if (doc.hidden) return;
      if (!anchor || !anchor.isConnected || !stage || stage.parentElement !== anchor) {
        sync(false);
        return;
      }
      const nowStreaming = Boolean(doc.querySelector('[data-testid="input-cancel-button"]'));
      if (nowStreaming !== lastStreaming) {
        lastStreaming = nowStreaming;
        sync(true);
      }
    }

    function update(nextCfg) {
      stateCfg = nextCfg;
      sync(true);
    }

    function destroy() {
      if (observer) { try { observer.disconnect(); } catch {} observer = null; }
      if (statusTimer) { clearInterval(statusTimer); statusTimer = null; }
      if (syncTimer) { clearTimeout(syncTimer); syncTimer = 0; }
      unmountRig();
      html.removeAttribute('data-ag-cs-style');
      html.removeAttribute('data-ag-cs-theme');
      const st = doc.getElementById('agy-mascot-only-css');
      if (st) st.remove();
      delete window.__agyMascotOnly;
    }

    observer = new MutationObserver(scheduleSync);
    observer.observe(doc.body || html, { childList: true, subtree: true });
    statusTimer = setInterval(pollLightweightState, 1500);
    sync(true);

    window.__agyMascotOnly = { update, destroy, sync };
    return 'mounted';
  })()`;
}

async function syncTargets(state, forceCheck = false, deps = {}) {
  const _readPort = deps.readPort || readPort;
  const _listTargets = deps.listTargets || listTargets;
  const _readConfig = deps.readConfig || readConfig;
  const _cdpEval = deps.cdpEval || cdpEval;
  const _log = deps.log || log;

  const port = _readPort();
  if (!port) return;
  if (port !== state.lastPort) {
    state.lastPort = port;
    state.knownTargets.clear();
  }
  let targets = [];
  try { targets = await _listTargets(port); } catch { return; }

  const cfg = _readConfig();
  const cfgSig = JSON.stringify(cfg);
  const liveIds = new Set(targets.map((t) => t.id));
  for (const id of state.knownTargets.keys()) {
    if (!liveIds.has(id)) state.knownTargets.delete(id);
  }

  for (const t of targets) {
    const prevSig = state.knownTargets.get(t.id);
    try {
      // Already mounted with same config: do a tiny alive probe to recover from page reloads (Ctrl+R)
      if (!forceCheck && prevSig === cfgSig) {
        const alive = await _cdpEval(t.webSocketDebuggerUrl, 'Boolean(window.__agyMascotOnly)');
        if (alive) continue;
        // Page reloaded! Fall through to remount.
      }
      // Try lightweight update first if we already mounted this target and config changed
      if (prevSig && prevSig !== cfgSig) {
        const res = await _cdpEval(t.webSocketDebuggerUrl, buildUpdateExpression(cfg));
        if (res === 'updated') {
          state.knownTargets.set(t.id, cfgSig);
          _log(`[ok] updated "${t.title}" (mascot=${cfg.mascot}, winter=${cfg.winter})`);
          continue;
        }
      } else if (prevSig && forceCheck) {
        const res = await _cdpEval(t.webSocketDebuggerUrl, buildUpdateExpression(cfg));
        if (res === 'updated') {
          state.knownTargets.set(t.id, cfgSig);
          continue;
        }
      }
      const status = await _cdpEval(t.webSocketDebuggerUrl, buildMountExpression(cfg));
      state.knownTargets.set(t.id, cfgSig);
      _log(`[ok] ${status} "${t.title}" (mascot=${cfg.mascot}, winter=${cfg.winter})`);
    } catch (err) {
      state.knownTargets.delete(t.id);
      _log(`[err] ${t.title}: ${err.message}`);
    }
  }
}

async function removeFromLivePages() {
  const port = readPort();
  if (!port) return;
  let targets = [];
  try { targets = await listTargets(port); } catch { return; }
  for (const t of targets) {
    try { await cdpEval(t.webSocketDebuggerUrl, 'window.__agyMascotOnly?.destroy?.(); true'); } catch {}
  }
}

function stopDaemon(pidFile = PID_FILE) {
  try {
    const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
    if (pid && pid !== process.pid && isPidAlive(pid)) {
      try { process.kill(pid, 'SIGTERM'); } catch {}
    }
  } catch {}
  try { fs.unlinkSync(pidFile); } catch {}
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--stop')) {
    stopDaemon();
    console.log('agy-mascot daemon stopped.');
    return;
  }
  if (args.has('--remove')) {
    await removeFromLivePages();
    stopDaemon();
    console.log('agy-mascot removed from live pages and stopped.');
    return;
  }
  if (args.has('--start')) {
    try {
      const existingPid = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
      if (existingPid && isPidAlive(existingPid)) {
        console.log(`agy-mascot daemon already running (PID ${existingPid}).`);
        return;
      }
    } catch {}
    const child = spawn(process.execPath, [__filename], { detached: true, stdio: 'ignore' });
    child.unref();
    fs.writeFileSync(PID_FILE, String(child.pid));
    console.log(`agy-mascot daemon started (PID ${child.pid}).`);
    return;
  }
  if (args.has('--once')) {
    await syncTargets({ lastPort: null, knownTargets: new Map() }, true);
    return;
  }

  fs.writeFileSync(PID_FILE, String(process.pid));
  log(`Daemon started (pid=${process.pid})`);

  const state = { lastPort: null, knownTargets: new Map() };
  let busy = false;
  let pendingForce = false;

  const trigger = async (force = false) => {
    if (busy) {
      pendingForce = pendingForce || force;
      return;
    }
    busy = true;
    try {
      await syncTargets(state, force);
    } finally {
      busy = false;
      if (pendingForce) {
        const nextForce = pendingForce;
        pendingForce = false;
        void trigger(nextForce);
      }
    }
  };

  // Watch parent directory so atomic-save editors (write temp + rename) never break the watcher
  let cfgDebounce = null;
  let cfgWatcher = null;
  try {
    cfgWatcher = fs.watch(ROOT, (_, fname) => {
      if (!fname || fname === path.basename(CONFIG_FILE)) {
        if (cfgDebounce) clearTimeout(cfgDebounce);
        cfgDebounce = setTimeout(() => { void trigger(true); }, 150);
      }
    });
  } catch {}

  let portWatcher = null;
  try {
    portWatcher = fs.watch(path.dirname(PORT_FILE), (_, fname) => {
      if (!fname || fname === path.basename(PORT_FILE)) {
        setTimeout(() => { void trigger(true); }, 400);
      }
    });
  } catch {}

  const interval = setInterval(() => { void trigger(false); }, POLL_MS);

  const shutdown = () => {
    clearInterval(interval);
    if (cfgDebounce) clearTimeout(cfgDebounce);
    try { cfgWatcher?.close(); } catch {}
    try { portWatcher?.close(); } catch {}
    try {
      const pid = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
      if (pid === process.pid) fs.unlinkSync(PID_FILE);
    } catch {}
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  await trigger(true);
}

if (require.main === module) {
  main().catch((err) => {
    log(`Fatal: ${err.message}`);
    process.exit(1);
  });
}

module.exports = {
  normalizeConfig,
  readConfig,
  readPort,
  isPidAlive,
  filterAntigravityTargets,
  buildMountExpression,
  buildUpdateExpression,
  syncTargets,
  log,
  MAX_LOG_BYTES,
};
