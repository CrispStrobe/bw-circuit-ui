/**
 * Precomputed plates (src/model/studgrid/precomputed.js, docs/STUDGRID.md
 * "Precomputed plates"): the cache key, a hit that skips the conversion, a
 * miss, a stale converter version, edit invalidation, moves on top of a
 * precomputed plate, stored refusals, and the version-bump guard.
 */
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { convertToStudGrid } from '../src/model/studgrid/index.js';
import {
  STUDGRID_CONVERTER_VERSION, plateCacheKey, plateInput, packPlate, adoptPrecomputed,
  stableStringify, hash64,
} from '../src/model/studgrid/precomputed.js';
import { resolvePlate } from '../src/model/studgrid/client.js';
import { movePiece, applyOverrides, pieceKey } from '../src/model/studgrid/edit.js';
import { Circuit } from '../src/model/circuit.js';

const quiet = (f) => { const o = console.log, w = console.warn; console.log = console.warn = () => {}; try { return f(); } finally { console.log = o; console.warn = w; } };

/** battery → button → resistor → LED → battery, plus a motor across the supply. */
function buttonLed() {
  return quiet(() => {
    const c = new Circuit(5);
    const b = c.addPart('vsource', { volts: 4.5 }, 0, 0);
    const sw = c.addPart('button', {}, 100, 0);
    const r = c.addPart('resistor', { ohms: 150 }, 200, 0);
    const d = c.addPart('led', { color: 'green' }, 300, 0);
    const m = c.addPart('dc_motor', {}, 400, 0);
    c.addWire(b.id, 'pos', sw.id, 'a');
    c.addWire(sw.id, 'b', r.id, 'a');
    c.addWire(r.id, 'b', d.id, 'anode');
    c.addWire(d.id, 'cathode', b.id, 'neg');
    c.addWire(b.id, 'pos', m.id, 'a');
    c.addWire(m.id, 'b', b.id, 'neg');
    return { c, ids: { b: b.id, sw: sw.id, r: r.id, d: d.id, m: m.id } };
  });
}

/** Two LEDs with their resistors in parallel on a 3 V supply. */
function twoLeds() {
  return quiet(() => {
    const c = new Circuit(3);
    const b = c.addPart('vsource', { volts: 3 }, 0, 0);
    for (let i = 0; i < 2; i++) {
      const r = c.addPart('resistor', { ohms: 100 + 120 * i }, 100, 80 * i);
      const d = c.addPart('led', { color: i ? 'red' : 'yellow' }, 200, 80 * i);
      c.addWire(b.id, 'pos', r.id, 'a');
      c.addWire(r.id, 'b', d.id, 'anode');
      c.addWire(d.id, 'cathode', b.id, 'neg');
    }
    return { c };
  });
}

const keyOf = (c) => { const { parts, nets, opts } = plateInput(c); return plateCacheKey(parts, nets, opts); };
const convert = (c) => { const { parts, nets, opts } = plateInput(c); return convertToStudGrid(parts, nets, opts); };
/** What a host serves: the packed entry after a trip through JSON. */
const served = (c) => JSON.parse(JSON.stringify(packPlate(keyOf(c), convert(c), { ms: 1 })));
/** A live conversion that must not run, or counts its runs. */
const counting = () => {
  const calls = [];
  const fn = async (parts, nets, opts) => { calls.push(1); return { engine: 'main', result: convertToStudGrid(parts, nets, opts) }; };
  fn.calls = calls;
  return fn;
};

test('key: deterministic, file-name safe, carries the converter version', () => {
  const { c } = buttonLed();
  const a = keyOf(c);
  const reloaded = quiet(() => Circuit.fromJSON(JSON.parse(JSON.stringify(c.toJSON()))));
  assert.equal(keyOf(reloaded), a, 'the same circuit saved and loaded again has the same key');
  // Net ids are names only: renaming them keeps the key.
  const { parts, nets, opts } = plateInput(c);
  assert.equal(plateCacheKey(parts, nets.map((n, i) => ({ ...n, id: `renamed${i}` })), opts), a);
  // Part ids are not: every part piece carries one.
  assert.notEqual(keyOf(buttonLed().c), a, 'the same circuit with other part ids has another key');
  assert.match(a, new RegExp(`^sg${STUDGRID_CONVERTER_VERSION}-[0-9a-f]{16}$`));
  assert.notEqual(a, keyOf(twoLeds().c));
  assert.equal(stableStringify({ b: 1, a: [2, { d: 1, c: undefined }] }), '{"a":[2,{"d":1}],"b":1}');
  assert.notEqual(hash64('ab'), hash64('ba'));
});

test('hit: the host\'s plate is used without converting, and it is the converter\'s own plate', async () => {
  const { c } = buttonLed();
  const entry = served(c);
  const asked = [];
  const conv = counting();
  const { parts, nets, opts } = plateInput(c);
  const r = await resolvePlate(parts, nets, opts, {
    getPrecomputedPlate: async (key) => { asked.push(key); return key === entry.key ? entry : null; },
    convert: conv,
  });
  assert.deepEqual(asked, [entry.key]);
  assert.equal(r.engine, 'precomputed');
  assert.equal(conv.calls.length, 0, 'no live conversion on a hit');
  assert.equal(r.result.ok, true);
  assert.equal(r.result.precomputed, true);
  assert.equal(r.result.verification.ok, true, 'a hit is re-verified against the extracted netlist');
  const live = convert(c);
  assert.deepEqual(r.result.layout, JSON.parse(JSON.stringify(live.layout)));
  assert.deepEqual(r.result.bom, live.bom);
  // A synchronous host lookup works too.
  const sync = await resolvePlate(parts, nets, opts, { getPrecomputedPlate: () => entry, convert: conv });
  assert.equal(sync.engine, 'precomputed');
});

test('miss: no hook, no entry, a throwing or rejecting host all fall back to the live conversion', async () => {
  const { c } = buttonLed();
  const { parts, nets, opts } = plateInput(c);
  for (const hook of [null, () => null, async () => undefined, () => { throw new Error('offline'); }, () => Promise.reject(new Error('404'))]) {
    const conv = counting();
    const r = await resolvePlate(parts, nets, opts, { getPrecomputedPlate: hook, convert: conv });
    assert.equal(conv.calls.length, 1);
    assert.equal(r.engine, 'main');
    assert.equal(r.result.ok, true);
  }
});

test('stale: another converter version, a foreign key or a layout that no longer verifies is a miss', async () => {
  const { c } = buttonLed();
  const { parts, nets, opts } = plateInput(c);
  const entry = served(c);
  const stale = { ...entry, converterVersion: STUDGRID_CONVERTER_VERSION - 1 };
  const foreign = { ...entry, key: keyOf(twoLeds().c) };
  // Break one net: move the first part piece's x far off its bars.
  const broken = JSON.parse(JSON.stringify(entry));
  const pc = broken.layout.pieces.find(p => p.type === 'part');
  pc.x += 3; pc.y += 3;
  for (const bad of [stale, foreign, broken, { key: entry.key }, 'garbage']) {
    assert.equal(adoptPrecomputed(bad, entry.key, { parts, nets, opts }), null);
    const conv = counting();
    const r = await resolvePlate(parts, nets, opts, { getPrecomputedPlate: () => bad, convert: conv });
    assert.equal(conv.calls.length, 1, 'stale entry → live conversion');
    assert.equal(r.engine, 'main');
  }
});

test('edit invalidation: any change the converter reads changes the key, and the old plate is not used', async () => {
  const before = buttonLed();
  const entry = served(before.c);
  const store = new Map([[entry.key, entry]]);
  const edits = [
    ['param', (c, ids) => c.updateParams(ids.r, { ohms: 330 })],
    ['label', (c, ids) => { c.parts.find(p => p.id === ids.d).label = 'Power'; }],
    ['wire', (c, ids) => c.addWire(ids.m, 'a', ids.r, 'b')],
    ['part', (c) => c.addPart('resistor', { ohms: 1000 }, 500, 100)],
  ];
  for (const [what, edit] of edits) {
    const { c, ids } = buttonLed();
    quiet(() => edit(c, ids));
    const key = keyOf(c);
    assert.notEqual(key, entry.key, `${what}: new key`);
    const conv = counting();
    const { parts, nets, opts } = plateInput(c);
    const r = await resolvePlate(parts, nets, opts, { getPrecomputedPlate: (k) => store.get(k) ?? null, convert: conv });
    assert.equal(conv.calls.length, 1, `${what}: converted live`);
    // A host that ignores the key and serves the old plate anyway is refused.
    assert.equal(adoptPrecomputed(entry, key, { parts, nets, opts }), null, `${what}: old plate refused`);
  }
  // Moving a part on the canvas changes no net: same key, still a hit.
  const keyBefore = keyOf(before.c);
  quiet(() => before.c.movePart(before.ids.r, 260, 40));
  assert.equal(keyOf(before.c), keyBefore);
});

test('moves stored as overrides apply on top of a precomputed plate exactly as on a live one', async () => {
  const { c } = buttonLed();
  const live = convert(c);
  const { parts, nets, opts } = plateInput(c);
  const pre = adoptPrecomputed(served(c), keyOf(c), { parts, nets, opts });
  assert.ok(pre?.ok);
  // Find one accepted move on the live plate.
  const base = applyOverrides(live, []).layout;
  let override = null;
  for (let i = 0; i < base.pieces.length && !override; i++) {
    const pc = base.pieces[i];
    if (!pieceKey(pc)) continue;
    for (let dy = -3; dy <= 3 && !override; dy++) for (let dx = -3; dx <= 3 && !override; dx++) for (const rot of [0, 1, 2, 3]) {
      if (!dx && !dy && rot === pc.rot) continue;
      const to = { x: pc.x + dx, y: pc.y + dy, rot, level: pc.level ?? 1 };
      if (movePiece(base, live.netlist, i, to).ok) { override = { key: pc.key, ...to }; break; }
    }
  }
  assert.ok(override, 'some piece can move');
  const a = applyOverrides(live, [override]), b = applyOverrides(pre, [override]);
  assert.deepEqual(b.applied, [override]);
  assert.deepEqual(JSON.parse(JSON.stringify(b.layout)), JSON.parse(JSON.stringify(a.layout)));
});

test('refusals are stored and served: the view says so without converting', async () => {
  const { c } = buttonLed();
  const { parts, nets } = plateInput(c);
  const opts = { vcc: c.vcc, limits: { maxModules: 2 } };
  const key = plateCacheKey(parts, nets, opts);
  assert.notEqual(key, keyOf(c), 'limits are part of the key');
  const refused = convertToStudGrid(parts, nets, opts);
  assert.equal(refused.stage, 'size');
  const entry = JSON.parse(JSON.stringify(packPlate(key, refused, { ms: 0 })));
  assert.equal(entry.layout, undefined);
  const conv = counting();
  const r = await resolvePlate(parts, nets, opts, { getPrecomputedPlate: () => entry, convert: conv });
  assert.equal(conv.calls.length, 0);
  assert.equal(r.result.ok, false);
  assert.equal(r.result.stage, 'size');
  assert.deepEqual(r.result.reasons, refused.reasons);
});

/**
 * THE BUMP GUARD. A fingerprint of reference conversions, pinned next to the
 * converter version. When this fails, the converter's output changed: bump
 * STUDGRID_CONVERTER_VERSION in src/model/studgrid/precomputed.js, put the new
 * version and fingerprint below, and regenerate the precomputed plates
 * (docs/STUDGRID.md, "Precomputed plates").
 */
const PINNED = { version: 1, fingerprint: 'df84cf94c92d745b' };

/** Reference inputs with fixed ids (a Circuit's ids follow a process-wide counter). */
function referenceInputs() {
  const p = (id, kind, terminals, params = {}) => ({ id, kind, terminals, params });
  const n = (id, ...pins) => ({ id, terminals: pins.map(s => { const [a, t] = s.split('.'); return { part: a, terminal: t }; }) });
  return [
    { parts: [p('b1', 'vsource', ['pos', 'neg'], { volts: 4.5 }), p('s1', 'button', ['a', 'b']), p('r1', 'resistor', ['a', 'b'], { ohms: 150 }),
      p('d1', 'led', ['anode', 'cathode'], { color: 'green' }), p('m1', 'dc_motor', ['a', 'b'])],
    nets: [n('n1', 'b1.pos', 's1.a', 'm1.a'), n('n2', 's1.b', 'r1.a'), n('n3', 'r1.b', 'd1.anode'), n('n4', 'd1.cathode', 'b1.neg', 'm1.b')],
    opts: { vcc: 5 } },
    { parts: [p('b1', 'vsource', ['pos', 'neg'], { volts: 3 }), p('r1', 'resistor', ['a', 'b'], { ohms: 100 }), p('r2', 'resistor', ['a', 'b'], { ohms: 220 }),
      p('d1', 'led', ['anode', 'cathode'], { color: 'yellow' }), p('d2', 'led', ['anode', 'cathode'], { color: 'red' })],
    nets: [n('n1', 'b1.pos', 'r1.a', 'r2.a'), n('n2', 'r1.b', 'd1.anode'), n('n3', 'r2.b', 'd2.anode'), n('n4', 'd1.cathode', 'd2.cathode', 'b1.neg')],
    opts: { vcc: 3 } },
    // Over the size limit: refusals are output too.
    { parts: [p('b1', 'vsource', ['pos', 'neg'], { volts: 4.5 }), p('r1', 'resistor', ['a', 'b'], { ohms: 470 }), p('d1', 'led', ['anode', 'cathode'])],
      nets: [n('n1', 'b1.pos', 'r1.a'), n('n2', 'r1.b', 'd1.anode'), n('n3', 'd1.cathode', 'b1.neg')],
      opts: { vcc: 5, limits: { maxModules: 2 } } },
  ];
}

test('bump guard: conversion output is pinned to the converter version', () => {
  const outputs = referenceInputs().map(({ parts, nets, opts }) => {
    const r = convertToStudGrid(parts, nets, opts);
    return { ok: r.ok, stage: r.stage, reasons: r.reasons, layout: r.ok ? packPlate('', r).layout : null, bom: r.bom ?? null };
  });
  assert.deepEqual(outputs.map(o => o.stage), ['done', 'done', 'size'], 'the references convert (and one is refused)');
  const fingerprint = hash64(stableStringify(outputs));
  assert.deepEqual({ version: STUDGRID_CONVERTER_VERSION, fingerprint }, PINNED,
    'conversion output changed: bump STUDGRID_CONVERTER_VERSION and update PINNED (docs/STUDGRID.md, "Precomputed plates")');
});
