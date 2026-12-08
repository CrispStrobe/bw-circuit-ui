import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { convertToStudGrid, renderStudGridSvg } from '../src/model/studgrid/index.js';
import { extractStudNetlist } from '../src/model/studgrid/extract.js';
import { verifyLayout } from '../src/model/studgrid/verify.js';
import { Board } from '../src/model/studgrid/board.js';
import { routeWires } from '../src/model/studgrid/layout.js';
import { convertInBackground } from '../src/model/studgrid/client.js';
import { carrierFor, dipPinOrder, moduleForKind } from '../src/model/studgrid/catalogue.js';
import { FOOTPRINTS } from '../src/model/footprints.js';
import { Circuit } from '../src/model/circuit.js';

function fixtureCircuit(name) {
  const data = JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
  const c = Circuit.fromJSON(data);
  return { parts: c.parts, nets: c.resolvedNets, opts: { vcc: data.vcc } };
}

const part = (id, kind, terminals, params = {}) => ({ id, kind, terminals, params });
const net = (id, ...pins) => ({ id, terminals: pins.map(s => { const [p, t] = s.split('.'); return { part: p, terminal: t }; }) });

// battery → resistor → LED → back, the smallest real circuit
const ledLoop = () => ({
  parts: [
    part('b1', 'vsource', ['pos', 'neg'], { volts: 9 }),
    part('r1', 'resistor', ['a', 'b'], { ohms: 470 }),
    part('d1', 'led', ['anode', 'cathode']),
  ],
  nets: [net('n1', 'b1.pos', 'r1.a'), net('n2', 'r1.b', 'd1.anode'), net('n3', 'd1.cathode', 'b1.neg')],
});

test('an LED loop converts, verifies, and needs no jumper', () => {
  const { parts, nets } = ledLoop();
  const r = convertToStudGrid(parts, nets);
  assert.equal(r.ok, true, r.reasons.join('; '));
  assert.equal(r.layout.pieces.filter(p => p.type === 'jumper').length, 0);
  assert.equal(r.layout.pieces.filter(p => p.type === 'part').length, 3);
  assert.match(renderStudGridSvg(r.layout), /^<svg[\s\S]*<\/svg>$/);
});

test('conversion is deterministic', () => {
  const a = convertToStudGrid(ledLoop().parts, ledLoop().nets);
  const b = convertToStudGrid(ledLoop().parts, ledLoop().nets);
  assert.deepEqual(a.layout, b.layout);
});

test('vcc and gnd posts merge into one supply and one ground, fed by a battery', () => {
  const parts = [
    part('v1', 'vcc', ['vcc']), part('v2', 'vcc', ['vcc']),
    part('g1', 'gnd', ['gnd']), part('g2', 'gnd', ['gnd']),
    part('r1', 'resistor', ['a', 'b']), part('r2', 'resistor', ['a', 'b']),
  ];
  const nets = [
    net('a', 'v1.vcc', 'r1.a'), net('b', 'r1.b', 'g1.gnd'),
    net('c', 'v2.vcc', 'r2.a'), net('d', 'r2.b', 'g2.gnd'),
  ];
  const nl = extractStudNetlist(parts, nets, { vcc: 6 });
  assert.equal(nl.convertible, true);
  const battery = nl.modules.find(m => m.synthetic);
  assert.equal(battery.params.volts, 6);
  const r1 = nl.modules.find(m => m.part === 'r1');
  const r2 = nl.modules.find(m => m.part === 'r2');
  assert.equal(r1.terminals.a, r2.terminals.a);
  assert.equal(r1.terminals.a, battery.terminals.pos);
  assert.equal(r1.terminals.b, battery.terminals.neg);
  const r = convertToStudGrid(parts, nets, { vcc: 6 });
  assert.equal(r.ok, true, r.reasons.join('; '));
});

test('a board with too many leads is refused, a small bridge is accepted', () => {
  const many = Array.from({ length: 8 }, (_, i) => `d${i}`);
  const parts = [part('u', 'arduino_uno', many), ...many.map(t => part(`r${t}`, 'resistor', ['a', 'b']))];
  const nets = many.map(t => net(t, `u.${t}`, `r${t}.a`));
  const big = extractStudNetlist(parts, nets);
  assert.equal(big.convertible, false);
  assert.ok(big.reasons.some(s => /bridge leads/.test(s)));

  const small = extractStudNetlist(parts.slice(0, 3), nets.slice(0, 2));
  assert.equal(small.convertible, true);
  assert.equal(small.externals.filter(e => e.role === 'bridge').length, 2);
  const r = convertToStudGrid(parts.slice(0, 3), nets.slice(0, 2));
  assert.equal(r.ok, true, r.reasons.join('; '));
  assert.equal(r.layout.pieces.filter(p => p.type === 'clip').length, 2);
});

test('DIP carriers keep the chip pin order round the perimeter', () => {
  assert.deepEqual(dipPinOrder(FOOTPRINTS['555']),
    ['gnd', 'trigger', 'output', 'reset', 'control', 'threshold', 'discharge', 'vcc']);
  const c8 = carrierFor(['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.equal(c8.w, 3); assert.equal(c8.h, 4);
  assert.deepEqual(c8.body, [[1, 0]]);                        // plastic only at the notch
  assert.deepEqual(c8.snaps[0], [0, 0, '1']);                 // pin 1 top-left
  assert.deepEqual(c8.snaps[3], [0, 3, '4']);                 // pin 4 bottom-left
  assert.deepEqual(c8.snaps[4], [2, 3, '5']);                 // pin 5 bottom-right
  assert.deepEqual(c8.snaps[7], [2, 0, '8']);                 // pin 8 across from pin 1
  assert.ok(moduleForKind('w65c02').reason, 'a 40-pin CPU is not a plate module');
});

// ── the verifier must catch what it claims to catch ──────────────────────────

const validLoop = () => {
  const { parts, nets } = ledLoop();
  const r = convertToStudGrid(parts, nets);
  assert.equal(r.ok, true);
  return r;
};

// The preview once lifted each stacking level a few pixels up-left, so the
// snaps of stacked pieces missed the plate's holes and each other. Every
// snap the SVG draws must sit exactly over a hole, at every level.
test('preview: every drawn snap sits exactly over a plate hole, at every level', () => {
  const r = convertToStudGrid(...Object.values(fixtureCircuit('studgrid-npn-switch.json')));
  assert.equal(r.ok, true, r.reasons.join('; '));
  assert.ok(r.layout.pieces.some(pc => (pc.level ?? 1) > 1), 'the fixture must actually stack');
  const svg = renderStudGridSvg(r.layout);
  const holes = new Set([...svg.matchAll(/class="hole" cx="([\d.]+)" cy="([\d.]+)"/g)].map(m => `${m[1]},${m[2]}`));
  const snaps = [...svg.matchAll(/class="snap" data-x="(\d+)" data-y="(\d+)"><circle cx="([\d.]+)" cy="([\d.]+)"/g)];
  assert.ok(snaps.length >= r.layout.pieces.length, 'snaps are drawn');
  for (const [, , , cx, cy] of snaps) assert.ok(holes.has(`${cx},${cy}`), `snap at ${cx},${cy} is over a hole`);
});

// Ruling 2026-12-08: a supply is something a builder can buy. Exact pack
// voltages stay, 5 V is a USB supply module, anything else runs on the
// nearest pack and the change is reported, never silent.
// Level 4 is kept for jumper ends and clips. A part or rigid wire there made
// its point a dead end nothing could reach, and circuits that fit easily were
// refused as "no room" on every plate size (lab-shunt-gates, among others).
test('layout: parts and rigid wires stay below the top level', () => {
  const r = convertToStudGrid(...Object.values(fixtureCircuit('studgrid-npn-switch.json')));
  assert.equal(r.ok, true, r.reasons.join('; '));
  for (const pc of r.layout.pieces) {
    if (pc.type === 'part' || pc.type === 'wire') assert.ok(pc.level < r.layout.levels, `${pc.part ?? pc.module} at level ${pc.level}`);
  }
});

// Wires cannot cross: a point carries one net at every level. A bridge wire
// (studs at its ends only) passes one level up over whatever is between.
test('router: a net walled off by another crosses it with a bridge wire, never a bus wire', () => {
  const b = new Board(5, 5, 4);
  for (let y = 0; y < 5; y++) b.putSnap(b.idx(2, y), 1, 2, 1); // net 2: a wall down x = 2
  b.putSnap(b.idx(0, 2), 1, 1, 2);
  b.putSnap(b.idx(4, 2), 1, 1, 3);
  const from = new Set([b.idx(0, 2)]), to = new Set([b.idx(4, 2)]);
  assert.equal(routeWires(b, 1, from, to), null, 'with no bridging allowed the wall is impassable');
  const r = routeWires(b, 1, from, to, () => true);
  assert.ok(r, 'a bridge gets across');
  const crossing = r.wires.filter(w => w.bridge);
  assert.equal(crossing.length, 1);
  const c = crossing[0];
  assert.ok(c.level >= 2, 'the bridge runs above the wall');
  // the wall's point is under the bridge body, not under a stud
  const covered = Array.from({ length: c.len - 1 }, (_, i) => c.rot === 0 ? [c.x + 1 + i, c.y] : [c.x, c.y + 1 + i]);
  assert.ok(covered.some(([x]) => x === 2), `the span covers the wall: ${JSON.stringify(c)}`);
});

test('supplies: real packs, USB for 5 V, nearest pack otherwise and reported', () => {
  const run = (volts) => {
    const { parts, nets } = ledLoop();
    parts[0].params.volts = volts;
    const r = convertToStudGrid(parts, nets);
    assert.equal(r.ok, true, r.reasons.join('; '));
    const svg = renderStudGridSvg(r.layout);
    return { pack: svg.match(/data-pack="([^"]*)"/)[1], changes: r.netlist.voltageChanges, svg };
  };
  assert.equal(run(4.5).pack, '3×AA');
  assert.equal(run(9).pack, '9 V block');
  const usb = run(5);
  assert.equal(usb.pack, 'USB 5 V');
  assert.deepEqual(usb.changes, []);
  const odd = run(3.3);
  assert.equal(odd.pack, '2×AA');
  assert.deepEqual(odd.changes, [{ part: 'b1', requested: 3.3, volts: 3, name: '2×AA' }]);
  assert.ok(odd.svg.includes('circuit: 3.3 V'), 'the pack says what the circuit asked for');
  assert.equal(run(12).pack, '9 V block');
});

test('verifier: a hand-built layout passes, and removing its wire is an open', () => {
  const nl = extractStudNetlist(ledLoop().parts, ledLoop().nets);
  // battery flat along y=2; r1 stands on its + stud; d1 on its - stud; one
  // 3-stud wire underneath joins r1.b to d1.anode.
  const pieces = [
    { type: 'part', part: 'b1', module: 'vsource', x: 0, y: 2, rot: 0, level: 1 },
    { type: 'part', part: 'r1', module: 'resistor', x: 0, y: 2, rot: 3, level: 2 },
    { type: 'part', part: 'd1', module: 'led', x: 2, y: 1, rot: 1, level: 2 },
    { type: 'wire', module: 'wire3', x: 0, y: 1, rot: 0, level: 1 },
  ];
  const good = verifyLayout({ w: 10, h: 7, levels: 4, pieces }, nl);
  assert.equal(good.ok, true, good.errors.join('; '));
  const v = verifyLayout({ w: 10, h: 7, levels: 4, pieces: pieces.slice(0, 3) }, nl);
  assert.equal(v.ok, false);
  assert.ok(v.errors.some(e => /^open/.test(e)), v.errors.join('; '));
});

test('verifier: stacking two nets on one point is a short', () => {
  const nl = extractStudNetlist(ledLoop().parts, ledLoop().nets);
  // r1 flat at (0,0)-(1,0); d1 stacked on top, its anode on r1.a's point.
  const pieces = [
    { type: 'part', part: 'b1', module: 'vsource', x: 0, y: 3, rot: 0, level: 1 },
    { type: 'part', part: 'r1', module: 'resistor', x: 0, y: 0, rot: 0, level: 1 },
    { type: 'part', part: 'd1', module: 'led', x: 0, y: 0, rot: 0, level: 2 },
  ];
  const v = verifyLayout({ w: 10, h: 7, levels: 4, pieces }, nl);
  assert.ok(v.errors.some(e => /^short/.test(e)), v.errors.join('; '));
});

test('verifier: a stud standing on another piece\'s body is refused', () => {
  const nl = extractStudNetlist(ledLoop().parts, ledLoop().nets);
  const pieces = [
    { type: 'part', part: 'b1', module: 'vsource', x: 0, y: 0, rot: 0, level: 1 }, // body at (1,0)
    { type: 'part', part: 'r1', module: 'resistor', x: 1, y: 0, rot: 1, level: 2 },  // stud at (1,0) L2
  ];
  const v = verifyLayout({ w: 10, h: 7, levels: 4, pieces }, nl);
  assert.ok(v.errors.some(e => /stands on the body/.test(e)), v.errors.join('; '));
});

test('verifier: a piece off the plate is refused', () => {
  const r = validLoop();
  const pieces = r.layout.pieces.map((p, i) => (i === 0 ? { ...p, x: -5 } : p));
  const v = verifyLayout({ ...r.layout, pieces }, r.netlist);
  assert.ok(v.errors.some(e => /leaves the plate/.test(e)), v.errors.join('; '));
});

// ── corpus: never a wrong layout ─────────────────────────────────────────────
// EXAMPLES_DIR=<brickwright checkout> runs every circuit.json under it. A
// layout either verifies or is reported as a failure; it is never wrong.

const examples = process.env.EXAMPLES_DIR;
const walk = (dir, acc = []) => {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e.startsWith('.')) continue;
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (e === 'circuit.json') acc.push(p);
  }
  return acc;
};

test('corpus: every converted layout verifies', { skip: !examples || !existsSync(examples) }, () => {
  const files = walk(examples).sort();
  const step = Number(process.env.STUDGRID_SAMPLE_STEP ?? 7);
  const quiet = (fn) => { const { log, warn } = console; console.log = console.warn = () => {}; try { return fn(); } finally { console.log = log; console.warn = warn; } };
  let done = 0;
  for (let i = 0; i < files.length; i += step) {
    const data = JSON.parse(readFileSync(files[i], 'utf8'));
    const c = quiet(() => Circuit.fromJSON(data));
    const r = convertToStudGrid(c.parts, c.resolvedNets, { vcc: data.vcc });
    assert.notEqual(r.stage, 'verify', `${files[i]}: ${r.reasons.join('; ')}`);
    if (r.ok) done++;
  }
  assert.ok(done > 0);
});

// ── the plate BEHAVES like the circuit (engine, not just topology) ──────────

import { plateToCircuitJson, plateConductors } from '../src/model/studgrid/roundtrip.js';

test('the plate rebuilt from geometry alone simulates identically to the circuit', () => {
  const original = {
    vcc: 5,
    parts: [
      { id: 'v1', kind: 'vcc', params: {}, terminals: ['vcc'], x: 0, y: 0, rotation: 0 },
      { id: 'g1', kind: 'gnd', params: {}, terminals: ['gnd'], x: 0, y: 0, rotation: 0 },
      { id: 'r1', kind: 'resistor', params: { ohms: 220 }, terminals: ['a', 'b'], x: 0, y: 0, rotation: 0 },
      { id: 'r2', kind: 'resistor', params: { ohms: 1000 }, terminals: ['a', 'b'], x: 0, y: 0, rotation: 0 },
      { id: 'd1', kind: 'led', params: { vf: 2, color: 'red' }, terminals: ['anode', 'cathode'], x: 0, y: 0, rotation: 0 },
      { id: 'c1', kind: 'capacitor', params: { farads: 1e-5 }, terminals: ['a', 'b'], x: 0, y: 0, rotation: 0 },
    ],
    wires: [
      { from: 'v1', fromTerminal: 'vcc', to: 'r1', toTerminal: 'a' },
      { from: 'r1', fromTerminal: 'b', to: 'd1', toTerminal: 'anode' },
      { from: 'd1', fromTerminal: 'cathode', to: 'g1', toTerminal: 'gnd' },
      { from: 'v1', fromTerminal: 'vcc', to: 'r2', toTerminal: 'a' },
      { from: 'r2', fromTerminal: 'b', to: 'c1', toTerminal: 'a' },
      { from: 'c1', fromTerminal: 'b', to: 'g1', toTerminal: 'gnd' },
    ],
  };
  const quiet = (fn) => { const { log, warn } = console; console.log = console.warn = () => {}; try { return fn(); } finally { console.log = log; console.warn = warn; } };
  const orig = quiet(() => Circuit.fromJSON(original));
  const conv = convertToStudGrid(orig.parts, orig.resolvedNets, { vcc: 5 });
  assert.equal(conv.ok, true, conv.reasons.join('; '));

  // The rebuild reads geometry: every conductor holds terminals of ONE net.
  const netOf = new Map();
  for (const m of conv.netlist.modules) for (const [t, n] of Object.entries(m.terminals)) netOf.set(`${m.part}.${t}`, n);
  for (const list of plateConductors(conv.layout).values()) {
    assert.equal(new Set(list.map(t => netOf.get(`${t.part}.${t.terminal}`))).size, 1);
  }

  const { circuit: rebuilt } = plateToCircuitJson(original, orig.resolvedNets, conv);
  // Compare against the original with its supply post swapped for the same
  // battery, so the test isolates the LAYOUT (see studgrid-equivalence.mjs).
  const reference = {
    ...original,
    parts: [...original.parts.filter(p => p.kind !== 'vcc'),
      { id: 'supply_5', kind: 'vsource', params: { volts: 5, rInternal: 0 }, x: 0, y: 0, rotation: 0 }],
    wires: [...original.wires.map(w => (w.from === 'v1' ? { ...w, from: 'supply_5', fromTerminal: 'pos' } : w)),
      { from: 'supply_5', fromTerminal: 'neg', to: 'g1', toTerminal: 'gnd' }],
  };
  for (const ns of [1_000_000n, 50_000_000n]) {
    const a = quiet(() => Circuit.fromJSON(reference));
    const b = quiet(() => Circuit.fromJSON(rebuilt));
    a.board.advanceTo(ns); b.board.advanceTo(ns);
    const v = (c, part, term) => c.board.nodeVoltage(c.resolvedNets.find(n => n.terminals.some(t => t.part === part && t.terminal === term)).id);
    for (const [part, term] of [['r1', 'b'], ['r2', 'b'], ['d1', 'anode'], ['c1', 'a']]) {
      const va = v(a, part, term), vb = v(b, part, term);
      assert.ok(Math.abs(va - vb) <= 1e-6 * Math.abs(va) + 1e-6, `t=${ns}ns ${part}.${term}: ${va} vs ${vb}`);
    }
    for (const part of ['r1', 'r2', 'd1']) {
      const ia = a.board.branchCurrent(part, part === 'd1' ? 'anode' : 'a');
      const ib = b.board.branchCurrent(part, part === 'd1' ? 'anode' : 'a');
      assert.ok(Math.abs(ia - ib) <= 1e-6 * Math.abs(ia) + 1e-9, `t=${ns}ns I(${part}): ${ia} vs ${ib}`);
    }
  }
});

// The Plate view converts through client.js. Where no Worker exists (Node,
// a bundle that did not emit the worker) it must still answer, on the main
// thread, with the same result as a direct call.
test('client: without a Worker the conversion runs here and matches a direct call', async () => {
  const { parts, nets } = ledLoop();
  const { engine, result } = await convertInBackground(parts, nets);
  assert.equal(engine, 'main');
  assert.equal(result.ok, true);
  assert.deepEqual(result.layout, convertToStudGrid(parts, nets).layout);
});
