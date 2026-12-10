#!/usr/bin/env node
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = __dirname;
const daemon = require('./daemon.cjs');
const winterMod = require('./mascot-winter-decor.js');
const uiMod = require('./mascot-ui.js');
const RIG_SRC = fs.readFileSync(path.join(ROOT, 'dual-mascot-rig.js'), 'utf8');
const WINTER_SRC = fs.readFileSync(path.join(ROOT, 'mascot-winter-decor.js'), 'utf8');

// ─────────────────────────────────────────────────────────────
// 1. mascot-winter-decor.js corner cases
// ─────────────────────────────────────────────────────────────
test('mascot-winter-decor: handles all 4 pets & rejects unknown/invalid kinds', () => {
  for (const bad of [undefined, null, '', 'mini', 'unknown', 123, {}]) {
    assert.equal(winterMod.buildWinterLayers({ kind: bad }), null);
  }
  assert.equal(winterMod.buildWinterLayers(), null);

  for (const kind of ['clawd', 'cat', 'dragon', 'whale']) {
    const body = { oy: kind === 'clawd' ? 0 : 1, rows: Array(kind === 'whale' ? 9 : kind === 'clawd' ? 8 : 7).fill('############') };
    const layers = winterMod.buildWinterLayers({ kind, poseKey: 'idle', bodyKey: 'stand', body, clawLKey: 'stub', clawRKey: 'stub', tickIdx: 0 });
    assert.ok(Array.isArray(layers) && layers.length >= 2, `${kind} should get hat + scarf`);
    if (kind === 'clawd') {
      assert.equal(layers.length, 5, 'clawd gets shell snow + 2 claw snow caps + scarf + hat');
    } else {
      assert.equal(layers.length, 2, `${kind} should only get scarf + hat (no crab snow)`);
    }
  }
});

test('mascot-winter-decor: whale scarf clamped to neck, flat/HAT_HIDE_POSES/crystal/NaN safe', () => {
  const whaleBody = { oy: 1, rows: Array(9).fill('############') };
  const whaleLayers = winterMod.buildWinterLayers({ kind: 'whale', poseKey: 'idle', bodyKey: 'stand', body: whaleBody, tickIdx: NaN });
  assert.equal(whaleLayers[0].oy, 6, 'whale scarf should sit at y=6 (bodyTopY+5)');

  const flatCat = winterMod.buildWinterLayers({ kind: 'cat', poseKey: 'flat', bodyKey: 'flat', body: { oy: 7, rows: ['###', '###', '###'] } });
  assert.equal(flatCat.length, 0);

  const sirenCat = winterMod.buildWinterLayers({ kind: 'cat', poseKey: 'siren', bodyKey: 'stand', body: { oy: 1, rows: Array(7).fill('###') } });
  assert.equal(sirenCat.length, 1);

  const crystalClawd = winterMod.buildWinterLayers({ kind: 'clawd', poseKey: 'idle', bodyKey: 'stand', body: { oy: 0, rows: Array(8).fill('###') }, crystal: true });
  assert.equal(crystalClawd[crystalClawd.length - 1].rows.length, 2);

  for (const bodyKey of ['stand', 'squash', 'squash2', 'flat', 'peek', 'leanL', 'leanR', 'loaf', 'stretch']) {
    for (const kind of ['clawd', 'cat', 'dragon', 'whale']) {
      assert.doesNotThrow(() => {
        winterMod.buildWinterLayers({ kind, poseKey: 'walk', bodyKey, body: null, tickIdx: -5, reduced: true });
      });
    }
  }
});

// ─────────────────────────────────────────────────────────────
// 2. mascot-ui.js roster parse/encode round-trips
// ─────────────────────────────────────────────────────────────
test('mascot-ui: parseRoster & encodeRoster cover all presets and custom subsets', () => {
  const cases = [
    ['off', { c: 0, k: 0, d: 0, w: 0, minis: false }],
    ['crab', { c: 1, k: 1, d: 0, w: 0, minis: false }],
    ['minis', { c: 1, k: 1, d: 0, w: 0, minis: true }],
    ['quad', { c: 1, k: 1, d: 1, w: 1, minis: false }],
    ['quad-minis', { c: 1, k: 1, d: 1, w: 1, minis: true }],
    ['r:c1', { c: 1, k: 0, d: 0, w: 0, minis: false }],
    ['r:k1,w1', { c: 0, k: 1, d: 0, w: 1, minis: false }],
    ['r:d1+m', { c: 0, k: 0, d: 1, w: 0, minis: true }],
    ['r:+m', { c: 0, k: 0, d: 0, w: 0, minis: true }],
  ];
  for (const [spec, expected] of cases) {
    assert.deepEqual(uiMod.parseRoster(spec), expected);
    assert.equal(uiMod.encodeRoster(expected), spec);
    assert.equal(daemon.normalizeConfig({ mascot: spec }).mascot, spec);
  }
  assert.equal(daemon.normalizeConfig({ mascot: 'r:' }).mascot, 'crab', 'empty r: must be rejected');
});

// ─────────────────────────────────────────────────────────────
// 3. dual-mascot-rig.js + mascot-winter-decor.js draw integration
// ─────────────────────────────────────────────────────────────
test('dual-mascot-rig: winter=true draws extra layers on all 4 pets without error', () => {
  const ctx = {
    window: null, globalThis: null, console, Math, Date, Set, Map, WeakMap,
    Object, Array, Number, String, Boolean, RegExp, JSON, Promise,
    parseInt, parseFloat, isNaN, isFinite, setTimeout, clearTimeout, setInterval, clearInterval,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(WINTER_SRC, ctx);
  vm.runInContext(RIG_SRC, ctx);

  const rig = ctx.__agDualMascotRig;
  assert.ok(rig && rig.mascotArt && typeof rig.mascotArt.drawMainActor === 'function');

  const fakeCanvasCtx = { fillStyle: '', fillRect() {} };
  for (const kind of ['clawd', 'cat', 'dragon', 'whale']) {
    for (const pose of ['idle', 'walk', 'sleep', 'loaf', 'cheer', 'siren']) {
      const baseCount = rig.mascotArt.drawMainActor(fakeCanvasCtx, kind, pose, 0, 0, 0, 4, { winter: false });
      const winterCount = rig.mascotArt.drawMainActor(fakeCanvasCtx, kind, pose, 0, 0, 0, 4, { winter: true });
      assert.ok(baseCount > 0);
      assert.ok(winterCount > baseCount, `${kind}/${pose} winter layers must exceed base`);
    }
  }
});

// ─────────────────────────────────────────────────────────────
// 4. daemon.cjs config, atomic write, port, target filter, PID, log rotation
// ─────────────────────────────────────────────────────────────
test('daemon: normalizeConfig, readConfig, writeConfigAtomic handle valid and malformed inputs', () => {
  assert.deepEqual(daemon.normalizeConfig({ mascot: 'quad-minis', winter: true }), { mascot: 'quad-minis', winter: true });
  assert.deepEqual(daemon.normalizeConfig({ mascot: 'off', winter: 0 }), { mascot: 'off', winter: false });
  assert.deepEqual(daemon.normalizeConfig({ mascot: 'r:c1,w1+m', winter: 1 }), { mascot: 'r:c1,w1+m', winter: true });
  for (const bad of [null, undefined, [], { mascot: '' }, { mascot: 'invalid' }, { mascot: 'r:' }, { mascot: 123 }, { mascot: '__proto__' }]) {
    assert.deepEqual(daemon.normalizeConfig(bad), { mascot: 'crab', winter: false });
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-mascot-test-'));
  try {
    assert.deepEqual(daemon.readConfig(path.join(tmp, 'missing.json')), { mascot: 'crab', winter: false });
    const badFile = path.join(tmp, 'bad.json');
    fs.writeFileSync(badFile, '{broken json');
    assert.deepEqual(daemon.readConfig(badFile), { mascot: 'crab', winter: false });

    const goodFile = path.join(tmp, 'good.json');
    const saved = daemon.writeConfigAtomic({ mascot: 'r:k1,w1', winter: true }, goodFile);
    assert.deepEqual(saved, { mascot: 'r:k1,w1', winter: true });
    assert.deepEqual(daemon.readConfig(goodFile), { mascot: 'r:k1,w1', winter: true });
    assert.equal(fs.readdirSync(tmp).filter((f) => f.includes('.tmp.')).length, 0, 'no leftover tmp files');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('daemon: readPort, filterAntigravityTargets, isPidAlive & log rotation', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-mascot-port-'));
  try {
    assert.equal(daemon.readPort(path.join(tmp, 'missing')), null);
    const pf = path.join(tmp, 'DevToolsActivePort');
    for (const bad of ['', '0\n', '65536\n', '-5\n', 'abc\n', '39519abc\n']) {
      fs.writeFileSync(pf, bad);
      assert.equal(daemon.readPort(pf), null);
    }
    fs.writeFileSync(pf, '39519\n/devtools/browser/test\n');
    assert.equal(daemon.readPort(pf), 39519);

    const lf = path.join(tmp, 'daemon.log');
    fs.writeFileSync(lf, 'x'.repeat(daemon.MAX_LOG_BYTES + 100));
    daemon.log('rotated', lf);
    const content = fs.readFileSync(lf, 'utf8');
    assert.ok(content.length < 200 && content.includes('rotated'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  assert.deepEqual(daemon.filterAntigravityTargets(null), []);
  const targets = daemon.filterAntigravityTargets([
    { id: '1', type: 'page', title: 'Workspace - Antigravity', url: 'https://127.0.0.1:40251/c/abc', webSocketDebuggerUrl: 'ws://127.0.0.1/1' },
    { id: '2', type: 'page', title: 'DevTools', url: 'devtools://devtools/bundled/inspector.html', webSocketDebuggerUrl: 'ws://127.0.0.1/2' },
    { id: '3', type: 'service_worker', title: 'Antigravity SW', url: 'https://127.0.0.1:40251/sw.js', webSocketDebuggerUrl: 'ws://127.0.0.1/3' },
    { id: '4', type: 'page', title: 'GitHub - agy-mascot for Google Antigravity', url: 'https://github.com/ngvanhoi/agy-mascot', webSocketDebuggerUrl: 'ws://127.0.0.1/4' },
    { id: '5', type: 'page', title: 'Loading', url: 'data:text/html,<html>Antigravity</html>', webSocketDebuggerUrl: 'ws://127.0.0.1/5' },
  ]);
  assert.equal(targets.length, 1);
  assert.equal(targets[0].id, '1');
  assert.equal(daemon.isPidAlive(process.pid), true);
  assert.equal(daemon.isPidAlive(0), false);
  assert.equal(daemon.isPidAlive(99999999), false);
});

// ─────────────────────────────────────────────────────────────
// 5. syncTargets persistent session, UI save binding, reload recovery
// ─────────────────────────────────────────────────────────────
test('daemon: syncTargets persistent session handles UI save binding, reload recovery, port change & errors', async () => {
  let port = 40001;
  let cfg = { mascot: 'crab', winter: false };
  let targets = [{ id: 't1', title: 'Antigravity', webSocketDebuggerUrl: 'ws://t1' }];
  let pageAlive = true;
  let shouldFail = false;
  let lastHandlers = null;
  let savedPayloads = [];
  const calls = [];

  const deps = {
    readPort: () => port,
    listTargets: async () => targets,
    readConfig: () => cfg,
    writeConfig: (next) => {
      cfg = daemon.normalizeConfig(next);
      savedPayloads.push(cfg);
      return cfg;
    },
    log: () => {},
    createSession: (_wsUrl, handlers) => {
      lastHandlers = handlers;
      let open = true;
      return {
        isOpen: () => open,
        async initBinding() { calls.push('bind'); },
        async eval(expr) {
          if (shouldFail) throw new Error('ws closed');
          if (expr === 'Boolean(window.__agyMascotOnly)') {
            calls.push('probe');
            return pageAlive;
          }
          if (expr.includes('window.__agyMascotOnly.update') && !expr.includes('agy-mascot-only-css')) {
            calls.push('update');
            return pageAlive ? 'updated' : 'unmounted';
          }
          calls.push('mount');
          pageAlive = true;
          return 'mounted';
        },
        close() { open = false; },
      };
    },
  };

  const state = { lastPort: null, knownTargets: new Map(), sessions: new Map() };

  // 1. Initial connect + bind + mount
  await daemon.syncTargets(state, true, deps);
  assert.deepEqual(calls, ['bind', 'mount']);

  // 2. UI clicks toggle -> Runtime.bindingCalled invokes onSave -> writes config.json immediately
  lastHandlers.onSave(JSON.stringify({ mascot: 'r:k1,w1', winter: true }));
  assert.deepEqual(savedPayloads, [{ mascot: 'r:k1,w1', winter: true }]);
  assert.equal(state.knownTargets.get('t1'), JSON.stringify({ mascot: 'r:k1,w1', winter: true }));

  // 3. Idle tick while alive -> only probe
  await daemon.syncTargets(state, false, deps);
  assert.deepEqual(calls, ['bind', 'mount', 'probe']);

  // 4. Page reload (Ctrl+R): alive probe returns false -> remounts automatically
  pageAlive = false;
  await daemon.syncTargets(state, false, deps);
  assert.deepEqual(calls, ['bind', 'mount', 'probe', 'probe', 'update', 'mount']);

  // 5. External config change -> lightweight update
  cfg = { mascot: 'off', winter: false };
  await daemon.syncTargets(state, true, deps);
  assert.equal(calls[calls.length - 1], 'update');

  // 6. Error closes & clears session so next tick reconnects cleanly
  shouldFail = true;
  await daemon.syncTargets(state, false, deps);
  assert.equal(state.sessions.size, 0);
  shouldFail = false;
  await daemon.syncTargets(state, false, deps);
  assert.equal(state.sessions.size, 1);

  // 7. Port switch closes old sessions and mounts new
  port = 40002;
  await daemon.syncTargets(state, false, deps);
  assert.equal(state.lastPort, 40002);

  // 8. Target closed -> pruned cleanly
  targets = [];
  await daemon.syncTargets(state, false, deps);
  assert.equal(state.sessions.size, 0);
  assert.equal(state.knownTargets.size, 0);
});

// ─────────────────────────────────────────────────────────────
// 6. Injected DOM + Shadow UI lifecycle (right-click, restore dot, zero-reflow, destroy)
// ─────────────────────────────────────────────────────────────
test('injected runtime + UI: right-click menu, individual toggles, off restore dot, zero-reflow & clean destroy', () => {
  let rectCalls = 0;
  let observerCb = null;
  let observerDisconnected = false;
  let activeIntervals = new Set();
  let nextTimerId = 1;
  let rigMounted = 0;
  let rigDisposed = 0;
  let lastRigState = null;
  const savedFromUi = [];
  const docListeners = new Map();

  function makeEl(tag, attrs = {}) {
    const listeners = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      id: attrs.id || '',
      className: attrs.className || '',
      attrs: { ...attrs },
      style: {
        _map: new Map(),
        setProperty(k, v) { this._map.set(k, v); },
        getPropertyValue(k) { return this._map.get(k) || ''; },
      },
      children: [],
      parentElement: null,
      isConnected: true,
      textContent: '',
      shadowRoot: null,
      attachShadow() {
        const sr = makeEl('shadow-root');
        this.shadowRoot = sr;
        return sr;
      },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k] ?? null; },
      removeAttribute(k) { delete this.attrs[k]; },
      appendChild(ch) { ch.parentElement = this; ch.isConnected = this.isConnected; this.children.push(ch); return ch; },
      remove() {
        if (this.parentElement) {
          this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
          this.parentElement = null;
        }
        this.isConnected = false;
      },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (sel.includes('.ag-cs-dual-stage') && cur.className.includes('ag-cs-dual-stage')) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector(sel) {
        if (sel === '.surface-composer-card') return this.children.find((c) => c.className.includes('surface-composer-card')) || null;
        return null;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
      dispatchClick() {
        for (const fn of listeners.get('click') || []) fn({ stopPropagation() {}, preventDefault() {}, target: this });
      },
      getBoundingClientRect() { rectCalls++; return { left: 400, top: 600, width: 600, height: 80 }; },
    };
    return el;
  }

  const html = makeEl('html', { className: 'dark' });
  const head = makeEl('head');
  const body = makeEl('body', { className: 'dark' });
  const box1 = makeEl('div', { 'data-testid': 'agent-input-box' });
  const card1 = makeEl('div', { className: 'surface-composer-card' });
  box1.appendChild(card1);
  let activeBoxes = [box1];

  const doc = {
    documentElement: html,
    head,
    body,
    hidden: false,
    createElement: (tag) => makeEl(tag),
    getElementById: (id) =>
      head.children.find((c) => c.id === id) ||
      body.children.find((c) => c.id === id) ||
      card1.children.find((c) => c.id === id) ||
      null,
    querySelectorAll: (sel) => (sel === '[data-testid="agent-input-box"]' ? activeBoxes : []),
    querySelector: () => null,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { docListeners.get(type)?.delete(fn); },
  };

  class MockMutationObserver {
    constructor(cb) { observerCb = cb; }
    observe() { observerDisconnected = false; }
    disconnect() { observerDisconnected = true; }
  }

  const expr = daemon.buildMountExpression({ mascot: 'crab', winter: true });
  const ctx = {
    document: doc,
    innerWidth: 1280,
    innerHeight: 720,
    MutationObserver: MockMutationObserver,
    console, Math, Date, Set, Map, WeakMap, Object, Array, Number, String, Boolean, RegExp, JSON, Promise,
    parseInt, parseFloat, isNaN, isFinite,
    setTimeout: (fn) => { const id = nextTimerId++; fn(); return id; },
    clearTimeout: () => {},
    setInterval: () => { const id = nextTimerId++; activeIntervals.add(id); return id; },
    clearInterval: (id) => { activeIntervals.delete(id); },
    __agyMascotSave: (payload) => savedFromUi.push(JSON.parse(payload)),
    __mockRigFactory: {
      mountDualMascotStage(_st, init) {
        rigMounted++;
        lastRigState = init;
        return { setState(s) { lastRigState = s; }, dispose() { rigDisposed++; } };
      },
    },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);

  const patchedExpr = expr.replace('const mod = window.__agDualMascotRig;', 'const mod = window.__mockRigFactory;');

  // 1. Mount with crab + winter=true: NO restore button on screen!
  assert.equal(vm.runInContext(patchedExpr, ctx), 'mounted');
  assert.equal(card1.children.find((c) => c.id === 'agy-mascot-restore-btn'), undefined, 'restore dot hidden when mascot is ON');
  assert.equal(rigMounted, 1);

  // 2. Zero-reflow fast path: 100 mutations while anchored -> 0 getBoundingClientRect calls
  const rectsBefore = rectCalls;
  for (let i = 0; i < 100; i++) observerCb();
  assert.equal(rectCalls, rectsBefore);

  // 3. Right-click on mascot stage opens Shadow DOM popover
  const stageEl = card1.children.find((c) => c.className.includes('ag-cs-dual-stage'));
  let prevented = false;
  for (const fn of docListeners.get('contextmenu') || []) {
    fn({ target: stageEl, clientX: 500, clientY: 500, preventDefault() { prevented = true; }, stopPropagation() {} });
  }
  assert.equal(prevented, true);
  assert.equal(ctx.__agyMascotOnly.getUi().isOpen(), true);

  // 4. Click "Off" preset pill inside Shadow DOM -> turns off mascot, persists via __agyMascotSave, shows subtle restore dot!
  const uiHost = body.children.find((c) => c.id === 'agy-mascot-ui-host');
  const pop = uiHost.shadowRoot.children.find((c) => c.className === 'pop');
  const pillsRow = pop.children.find((c) => c.className === 'pills');
  const offBtn = pillsRow.children.find((b) => b.getAttribute('data-preset') === 'off');
  offBtn.dispatchClick();

  assert.equal(rigDisposed, 1);
  assert.deepEqual(savedFromUi[savedFromUi.length - 1], { mascot: 'off', winter: true });
  const restoreDot = card1.children.find((c) => c.id === 'agy-mascot-restore-btn');
  assert.ok(restoreDot, 'subtle restore dot must appear when all mascots are OFF');

  // 5. Press Escape closes popover; clicking restore dot reopens it
  for (const fn of docListeners.get('keydown') || []) fn({ key: 'Escape', stopPropagation() {} });
  assert.equal(ctx.__agyMascotOnly.getUi().isOpen(), false);
  restoreDot.dispatchClick();
  assert.equal(ctx.__agyMascotOnly.getUi().isOpen(), true);

  // 6. Click individual "Whale" row -> turns ON only whale ('r:w1'), hides restore dot!
  const allRows = pop.children.filter((c) => c.className === 'sec').flatMap((s) => s.children);
  const whaleRow = allRows.find((c) => c.getAttribute('data-pet') === 'w');
  whaleRow.dispatchClick();
  assert.equal(lastRigState.mascot, 'r:w1');
  assert.deepEqual(savedFromUi[savedFromUi.length - 1], { mascot: 'r:w1', winter: true });
  assert.equal(card1.children.find((c) => c.id === 'agy-mascot-restore-btn'), undefined, 'restore dot disappears once mascot is ON');

  // 7. Click Winter row -> toggles winter to false
  const winterRow = allRows.find((c) => c.getAttribute('data-winter') === '1');
  winterRow.dispatchClick();
  assert.equal(lastRigState.winter, false);
  assert.deepEqual(savedFromUi[savedFromUi.length - 1], { mascot: 'r:w1', winter: false });

  // 8. Clean destroy removes ALL listeners, UI host, restore button, stage, style, attributes
  ctx.__agyMascotOnly.destroy();
  assert.equal(observerDisconnected, true);
  assert.equal(activeIntervals.size, 0);
  assert.equal(docListeners.get('contextmenu')?.size || 0, 0);
  assert.equal(docListeners.get('pointerdown')?.size || 0, 0);
  assert.equal(docListeners.get('keydown')?.size || 0, 0);
  assert.equal(body.children.find((c) => c.id === 'agy-mascot-ui-host'), undefined);
  assert.equal(doc.getElementById('agy-mascot-only-css'), null);
  assert.equal(ctx.__agyMascotOnly, undefined);
});
