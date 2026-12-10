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
  const scarf = whaleLayers[0];
  assert.equal(scarf.oy, 6, 'whale scarf should sit at y=6 (bodyTopY+5), not y=8');

  // Flat body hides both scarf & hat
  const flatCat = winterMod.buildWinterLayers({ kind: 'cat', poseKey: 'flat', bodyKey: 'flat', body: { oy: 7, rows: ['###', '###', '###'] } });
  assert.equal(flatCat.length, 0);

  // HAT_HIDE_POSES hides hat but keeps scarf
  const sirenCat = winterMod.buildWinterLayers({ kind: 'cat', poseKey: 'siren', bodyKey: 'stand', body: { oy: 1, rows: Array(7).fill('###') } });
  assert.equal(sirenCat.length, 1);

  // Crystal mode uses 2-row compact hat
  const crystalClawd = winterMod.buildWinterLayers({ kind: 'clawd', poseKey: 'idle', bodyKey: 'stand', body: { oy: 0, rows: Array(8).fill('###') }, crystal: true });
  const hat = crystalClawd[crystalClawd.length - 1];
  assert.equal(hat.rows.length, 2);

  // Missing body / weird poses never throw
  for (const bodyKey of ['stand', 'squash', 'squash2', 'flat', 'peek', 'leanL', 'leanR', 'loaf', 'stretch']) {
    for (const kind of ['clawd', 'cat', 'dragon', 'whale']) {
      assert.doesNotThrow(() => {
        winterMod.buildWinterLayers({ kind, poseKey: 'walk', bodyKey, body: null, tickIdx: -5, reduced: true });
      });
    }
  }
});

// ─────────────────────────────────────────────────────────────
// 2. dual-mascot-rig.js + mascot-winter-decor.js draw integration
// ─────────────────────────────────────────────────────────────
test('dual-mascot-rig: winter=true draws extra layers on all 4 pets without error', () => {
  const ctx = {
    window: null,
    globalThis: null,
    console,
    Math,
    Date,
    Set,
    Map,
    WeakMap,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    JSON,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(WINTER_SRC, ctx);
  vm.runInContext(RIG_SRC, ctx);

  const rig = ctx.__agDualMascotRig;
  assert.ok(rig && rig.mascotArt && typeof rig.mascotArt.drawMainActor === 'function', 'mascotArt.drawMainActor must exist');

  const fakeCanvasCtx = { fillStyle: '', fillRect() {} };
  for (const kind of ['clawd', 'cat', 'dragon', 'whale']) {
    for (const pose of ['idle', 'walk', 'sleep', 'loaf', 'cheer', 'siren']) {
      const baseCount = rig.mascotArt.drawMainActor(fakeCanvasCtx, kind, pose, 0, 0, 0, 4, { winter: false });
      const winterCount = rig.mascotArt.drawMainActor(fakeCanvasCtx, kind, pose, 0, 0, 0, 4, { winter: true });
      assert.ok(baseCount > 0, `${kind}/${pose} base layers > 0`);
      assert.ok(winterCount > baseCount, `${kind}/${pose} winter layers (${winterCount}) must exceed base (${baseCount})`);
    }
  }
});

// ─────────────────────────────────────────────────────────────
// 3. daemon.cjs config, port, target filter, PID, log rotation
// ─────────────────────────────────────────────────────────────
test('daemon: normalizeConfig & readConfig handle valid and malformed inputs', () => {
  assert.deepEqual(daemon.normalizeConfig({ mascot: 'quad-minis', winter: true }), { mascot: 'quad-minis', winter: true });
  assert.deepEqual(daemon.normalizeConfig({ mascot: 'off', winter: 0 }), { mascot: 'off', winter: false });
  assert.deepEqual(daemon.normalizeConfig({ mascot: 'r:c1,w1+m', winter: 1 }), { mascot: 'r:c1,w1+m', winter: true });
  for (const bad of [null, undefined, [], { mascot: '' }, { mascot: 'invalid' }, { mascot: 123 }, { mascot: '__proto__' }]) {
    assert.deepEqual(daemon.normalizeConfig(bad), { mascot: 'crab', winter: false });
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-mascot-test-'));
  try {
    assert.deepEqual(daemon.readConfig(path.join(tmp, 'missing.json')), { mascot: 'crab', winter: false });
    const badFile = path.join(tmp, 'bad.json');
    fs.writeFileSync(badFile, '{broken json');
    assert.deepEqual(daemon.readConfig(badFile), { mascot: 'crab', winter: false });
    const goodFile = path.join(tmp, 'good.json');
    fs.writeFileSync(goodFile, JSON.stringify({ mascot: 'quad', winter: true }));
    assert.deepEqual(daemon.readConfig(goodFile), { mascot: 'quad', winter: true });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('daemon: readPort validates boundaries and malformed files', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-mascot-port-'));
  try {
    assert.equal(daemon.readPort(path.join(tmp, 'missing')), null);
    const pf = path.join(tmp, 'DevToolsActivePort');
    for (const bad of ['', '0\n', '65536\n', '-5\n', 'abc\n', '39519abc\n']) {
      fs.writeFileSync(pf, bad);
      assert.equal(daemon.readPort(pf), null, `should reject ${JSON.stringify(bad)}`);
    }
    fs.writeFileSync(pf, '39519\n/devtools/browser/test\n');
    assert.equal(daemon.readPort(pf), 39519);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('daemon: filterAntigravityTargets & isPidAlive & log rotation', () => {
  assert.deepEqual(daemon.filterAntigravityTargets(null), []);
  const targets = daemon.filterAntigravityTargets([
    { id: '1', type: 'page', title: 'Workspace - Antigravity', url: 'file:///app/index.html', webSocketDebuggerUrl: 'ws://127.0.0.1/1' },
    { id: '2', type: 'page', title: 'DevTools', url: 'devtools://devtools/bundled/inspector.html', webSocketDebuggerUrl: 'ws://127.0.0.1/2' },
    { id: '3', type: 'service_worker', title: 'Antigravity SW', url: 'https://x', webSocketDebuggerUrl: 'ws://127.0.0.1/3' },
    { id: '4', type: 'page', title: 'Google Search', url: 'https://google.com', webSocketDebuggerUrl: 'ws://127.0.0.1/4' },
  ]);
  assert.equal(targets.length, 1);
  assert.equal(targets[0].id, '1');

  assert.equal(daemon.isPidAlive(process.pid), true);
  assert.equal(daemon.isPidAlive(-1), false);
  assert.equal(daemon.isPidAlive(0), false);
  assert.equal(daemon.isPidAlive(99999999), false);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-mascot-log-'));
  try {
    const lf = path.join(tmp, 'daemon.log');
    fs.writeFileSync(lf, 'x'.repeat(daemon.MAX_LOG_BYTES + 100));
    daemon.log('rotated', lf);
    const content = fs.readFileSync(lf, 'utf8');
    assert.ok(content.length < 200 && content.includes('rotated'), 'log should truncate when > MAX_LOG_BYTES');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ─────────────────────────────────────────────────────────────
// 4. syncTargets state machine (reload recovery, port switch, error retry)
// ─────────────────────────────────────────────────────────────
test('daemon: syncTargets recovers from page reload, handles config update, port change & errors', async () => {
  let port = 40001;
  let cfg = { mascot: 'crab', winter: false };
  let targets = [{ id: 't1', title: 'Antigravity', webSocketDebuggerUrl: 'ws://t1' }];
  let pageAlive = true;
  let shouldFail = false;
  const calls = [];

  const deps = {
    readPort: () => port,
    listTargets: async () => targets,
    readConfig: () => cfg,
    log: () => {},
    cdpEval: async (ws, expr) => {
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
  };

  const state = { lastPort: null, knownTargets: new Map() };

  // 1. Initial mount
  await daemon.syncTargets(state, true, deps);
  assert.deepEqual(calls, ['mount']);

  // 2. Idle tick while alive -> only tiny probe, no mount
  await daemon.syncTargets(state, false, deps);
  assert.deepEqual(calls, ['mount', 'probe']);

  // 3. Page reload (Ctrl+R): target id unchanged, but window.__agyMascotOnly gone -> auto remount!
  pageAlive = false;
  await daemon.syncTargets(state, false, deps);
  assert.deepEqual(calls, ['mount', 'probe', 'probe', 'mount']);

  // 4. Config changed -> lightweight update only (no full remount)
  cfg = { mascot: 'quad-minis', winter: true };
  await daemon.syncTargets(state, true, deps);
  assert.deepEqual(calls, ['mount', 'probe', 'probe', 'mount', 'update']);

  // 5. CDP error -> clears target so next tick recovers
  shouldFail = true;
  await daemon.syncTargets(state, false, deps);
  assert.equal(state.knownTargets.size, 0);
  shouldFail = false;
  await daemon.syncTargets(state, false, deps);
  assert.equal(state.knownTargets.size, 1);

  // 6. Port changed (app restart) -> clears old target and mounts new
  port = 40002;
  await daemon.syncTargets(state, false, deps);
  assert.equal(state.lastPort, 40002);
  assert.equal(calls[calls.length - 1], 'mount');

  // 7. Target closed -> pruned from knownTargets
  targets = [];
  await daemon.syncTargets(state, false, deps);
  assert.equal(state.knownTargets.size, 0);
});

// ─────────────────────────────────────────────────────────────
// 5. Injected DOM lifecycle & zero-reflow fast path (in VM)
// ─────────────────────────────────────────────────────────────
test('injected runtime: mount, zero-reflow fast path, off/on toggle, re-anchor & clean destroy', () => {
  let rectCalls = 0;
  let observerCb = null;
  let observerDisconnected = false;
  let activeIntervals = new Set();
  let nextTimerId = 1;
  let rigMounted = 0;
  let rigDisposed = 0;
  let lastRigState = null;

  function makeEl(tag, attrs = {}) {
    const el = {
      tagName: tag.toUpperCase(),
      id: attrs.id || '',
      className: attrs.className || '',
      attrs: { ...attrs },
      children: [],
      parentElement: null,
      isConnected: true,
      textContent: '',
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
      querySelector(sel) {
        if (sel === '.surface-composer-card') return this.children.find((c) => c.className.includes('surface-composer-card')) || null;
        return null;
      },
      getBoundingClientRect() { rectCalls++; return { width: 600, height: 80 }; },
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
    getElementById: (id) => head.children.find((c) => c.id === id) || null,
    querySelectorAll: (sel) => (sel === '[data-testid="agent-input-box"]' ? activeBoxes : []),
    querySelector: () => null,
  };

  class MockMutationObserver {
    constructor(cb) { observerCb = cb; }
    observe() { observerDisconnected = false; }
    disconnect() { observerDisconnected = true; }
  }

  // Replace heavy rig source with lightweight stub for DOM mounter verification
  const expr = daemon.buildMountExpression({ mascot: 'crab', winter: true });
  // Run inside VM but intercept mountDualMascotStage after rig loads
  const ctx = {
    document: doc,
    MutationObserver: MockMutationObserver,
    console,
    Math,
    Date,
    Set,
    Map,
    WeakMap,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    JSON,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    setTimeout: (fn) => { const id = nextTimerId++; fn(); return id; },
    clearTimeout: () => {},
    setInterval: () => { const id = nextTimerId++; activeIntervals.add(id); return id; },
    clearInterval: (id) => { activeIntervals.delete(id); },
    __mockRigFactory: {
      mountDualMascotStage(st, init) {
        rigMounted++;
        lastRigState = init;
        return { setState(s) { lastRigState = s; }, dispose() { rigDisposed++; } };
      },
    },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);

  // Patch mountDualMascotStage right inside the expression for deterministic DOM-only testing
  const patchedExpr = expr.replace(
    'const mod = window.__agDualMascotRig;',
    'const mod = window.__mockRigFactory;'
  );

  // 1. Mount
  const res = vm.runInContext(patchedExpr, ctx);
  assert.equal(res, 'mounted');
  assert.ok(doc.getElementById('agy-mascot-only-css'), 'style injected');
  assert.equal(html.getAttribute('data-ag-cs-style'), '1');
  assert.equal(html.getAttribute('data-ag-cs-has-crab'), '1');
  assert.equal(card1.getAttribute('data-ag-cs-crab-anchor'), 'composer');
  assert.equal(rigMounted, 1);
  assert.equal(lastRigState.mascot, 'crab');
  assert.equal(lastRigState.winter, true);

  // 2. Zero-reflow fast path: 100 mutations while anchored -> 0 getBoundingClientRect calls!
  const rectsBefore = rectCalls;
  for (let i = 0; i < 100; i++) observerCb();
  assert.equal(rectCalls, rectsBefore, 'MutationObserver fast path must trigger 0 layout reflows');

  // 3. Toggle mascot -> off -> quad-minis
  ctx.__agyMascotOnly.update({ mascot: 'off', winter: true });
  assert.equal(rigDisposed, 1);
  assert.equal(html.getAttribute('data-ag-cs-has-crab'), null);
  assert.equal(card1.getAttribute('data-ag-cs-crab-anchor'), null);

  ctx.__agyMascotOnly.update({ mascot: 'quad-minis', winter: false });
  assert.equal(rigMounted, 2);
  assert.equal(lastRigState.mascot, 'quad-minis');
  assert.equal(lastRigState.miniPileEnabled, true);
  assert.equal(lastRigState.winter, false);

  // 4. Simulate conversation switch (card1 disconnects, card2 appears)
  card1.isConnected = false;
  const box2 = makeEl('div', { 'data-testid': 'agent-input-box' });
  const card2 = makeEl('div', { className: 'surface-composer-card' });
  box2.appendChild(card2);
  activeBoxes = [box2];
  observerCb();
  assert.equal(card2.getAttribute('data-ag-cs-crab-anchor'), 'composer');
  assert.equal(card2.children.length, 1);

  // 5. Clean destroy removes all DOM/style/attributes/timers/observers/globals
  ctx.__agyMascotOnly.destroy();
  assert.equal(observerDisconnected, true);
  assert.equal(activeIntervals.size, 0);
  assert.equal(doc.getElementById('agy-mascot-only-css'), null);
  assert.equal(html.getAttribute('data-ag-cs-style'), null);
  assert.equal(html.getAttribute('data-ag-cs-has-crab'), null);
  assert.equal(card2.getAttribute('data-ag-cs-crab-anchor'), null);
  assert.equal(ctx.__agyMascotOnly, undefined);

  // 6. Remount after destroy works cleanly
  const res2 = vm.runInContext(patchedExpr, ctx);
  assert.equal(res2, 'mounted');
  ctx.__agyMascotOnly.destroy();
});
