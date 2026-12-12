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
import { dipPinOrder, moduleForKind, supplyPlan } from '../src/model/studgrid/catalogue.js';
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
    part('b1', 'vsource', ['pos', 'neg'], { volts: 4.5 }),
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
  // One circuit (r3 joins the two halves), drawn with two vcc and two gnd posts.
  const parts = [
    part('v1', 'vcc', ['vcc']), part('v2', 'vcc', ['vcc']),
    part('g1', 'gnd', ['gnd']), part('g2', 'gnd', ['gnd']),
    part('r1', 'resistor', ['a', 'b']), part('r2', 'resistor', ['a', 'b']), part('r3', 'resistor', ['a', 'b']),
  ];
  const nets = [
    net('a', 'v1.vcc', 'r1.a'), net('b', 'r1.b', 'g1.gnd', 'r3.a'),
    net('c', 'v2.vcc', 'r2.a'), net('d', 'r2.b', 'g2.gnd', 'r3.b'),
  ];
  const nl = extractStudNetlist(parts, nets, { vcc: 6 });
  assert.equal(nl.convertible, true);
  // 6 V is two 2×AA holders in series: the posts' supply runs pos → join → neg
  const packs = nl.modules.filter(m => m.part.startsWith('supply_'));
  assert.deepEqual(packs.map(m => m.mod.id), ['holder_2aa', 'holder_2aa']);
  assert.equal(packs[0].terminals.neg, packs[1].terminals.pos, 'the holders are in series');
  const battery = { terminals: { pos: packs[0].terminals.pos, neg: packs[1].terminals.neg } };
  const r1 = nl.modules.find(m => m.part === 'r1');
  const r2 = nl.modules.find(m => m.part === 'r2');
  assert.equal(r1.terminals.a, r2.terminals.a);
  assert.equal(r1.terminals.a, battery.terminals.pos);
  assert.equal(r1.terminals.b, battery.terminals.neg);
  const r = convertToStudGrid(parts, nets, { vcc: 6 });
  assert.equal(r.ok, true, r.reasons.join('; '));
});

test('a board with too many leads is refused, a small bridge is accepted', () => {
  const many = Array.from({ length: 20 }, (_, i) => `d${i}`);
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

test('chips go on a breadboard: one lead per net, same-net pins joined there', () => {
  assert.deepEqual(dipPinOrder(FOOTPRINTS['555']),
    ['gnd', 'trigger', 'output', 'reset', 'control', 'threshold', 'discharge', 'vcc']);
  assert.ok(moduleForKind('timer_555').breadboard, 'no 555 kit piece');
  // a 555 astable: trigger and threshold share the timing net, reset sits on vcc
  const parts = [
    part('b1', 'vsource', ['pos', 'neg'], { volts: 9 }),
    part('u1', 'timer_555', ['gnd', 'trigger', 'output', 'reset', 'control', 'threshold', 'discharge', 'vcc']),
    part('r1', 'resistor', ['a', 'b']), part('r2', 'resistor', ['a', 'b']), part('c1', 'capacitor', ['a', 'b']),
    part('led1', 'led', ['anode', 'cathode']), part('r3', 'resistor', ['a', 'b']),
  ];
  const nets = [
    net('vcc', 'b1.pos', 'u1.vcc', 'u1.reset', 'r1.a'),
    net('dis', 'u1.discharge', 'r1.b', 'r2.a'),
    net('tim', 'u1.trigger', 'u1.threshold', 'r2.b', 'c1.a'),
    net('out', 'u1.output', 'r3.a'),
    net('ld', 'r3.b', 'led1.anode'),
    net('gnd', 'b1.neg', 'u1.gnd', 'c1.b', 'led1.cathode'),
  ];
  const r = convertToStudGrid(parts, nets);
  assert.equal(r.ok, true, r.reasons.join('; '));
  const leads = r.layout.pieces.filter(p => p.type === 'clip' && p.role === 'bridge');
  assert.equal(leads.length, 5, 'vcc, discharge, timing, output, ground: control is unconnected');
  assert.deepEqual(leads.find(l => l.taps.some(t => t.terminal === 'trigger')).taps.map(t => t.terminal).sort(), ['threshold', 'trigger']);
  assert.ok(!r.layout.pieces.some(p => p.part === 'u1' && p.type === 'part'), 'the chip is not on the plate');
  const svg = renderStudGridSvg(r.layout);
  assert.ok(svg.includes('class="bb-chip" data-part="u1"'), 'the breadboard shows the chip');
  assert.equal((svg.match(/class="bb-lead"/g) ?? []).length, 5);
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
test('router: a walled-off net crosses a part on a raised bar, resting on its middle', () => {
  // A wall of net 2 down x = 2, except the middle: a part's plastic at (2, 2).
  const b = new Board(5, 5, 4);
  for (const y of [0, 1, 3, 4]) b.putSnap(b.idx(2, y), 1, 2, 1);
  b.putBody(b.idx(2, 2), 1, 2);
  b.putSnap(b.idx(0, 2), 1, 1, 3);
  b.putSnap(b.idx(4, 2), 1, 1, 4);
  const pieces = [{ type: 'wire' }, { type: 'part' }, { type: 'part' }, { type: 'part' }];
  const r = routeWires(b, 1, new Set([b.idx(0, 2)]), new Set([b.idx(4, 2)]), pieces);
  assert.ok(r, 'a raised bar gets across');
  const over = r.wires.find(w => w.rot === 0 && w.y === 2 && w.x <= 2 && w.x + w.len >= 2);
  assert.ok(over, `a wire passes the part's middle: ${JSON.stringify(r.wires)}`);
  assert.equal(over.level, 2, 'it rests directly on the plastic, one level up');
  // nothing is a stud under the plastic, and nothing stud-free in between
  assert.equal(b.canSnap(b.idx(2, 2), 3, 1), false, 'no gap between a stud and the plastic it rests on');
});

test('router: a wire never lies along a part', () => {
  // A 3-long part across the only gap; laying a 3-bar along it would hide it.
  const b = new Board(5, 1, 4);
  b.putSnap(b.idx(1, 0), 1, 1, 1);
  b.putBody(b.idx(2, 0), 1, 1);
  b.putSnap(b.idx(3, 0), 1, 1, 1); // same net: only the hiding rule stops a bar along it
  b.putSnap(b.idx(0, 0), 1, 1, 2);
  b.putSnap(b.idx(4, 0), 1, 1, 3);
  const pieces = [{ type: 'part' }, { type: 'part' }, { type: 'part' }];
  assert.equal(routeWires(b, 1, new Set([b.idx(0, 0)]), new Set([b.idx(4, 0)]), pieces), null);
});

test('supplies: kit holders (in series for more), 3×AA for 5 V, nearest otherwise and reported', () => {
  const run = (volts) => {
    const { parts, nets } = ledLoop();
    parts[0].params.volts = volts;
    const r = convertToStudGrid(parts, nets);
    assert.equal(r.ok, true, r.reasons.join('; '));
    const svg = renderStudGridSvg(r.layout);
    return { pack: svg.match(/data-pack="([^"]*)"/)[1], changes: r.netlist.voltageChanges, svg };
  };
  assert.equal(run(4.5).pack, '3×AA');
  const nine = run(9);
  assert.deepEqual([...nine.svg.matchAll(/data-pack="([^"]*)"/g)].map(m => m[1]), ['3×AA', '3×AA'], 'two 3×AA in series');
  assert.deepEqual(nine.changes, []);
  const five = run(5);
  assert.equal(five.pack, '3×AA', 'batteries before the wall plug');
  assert.deepEqual(five.changes, [{ part: 'b1', requested: 5, volts: 4.5, name: '3×AA' }]);
  const plug = supplyPlan(5, { wallPlug: true });
  assert.equal(plug.name, 'wall plug 5 V');
  assert.ok(plug.exact);
  const odd = run(3.3);
  assert.equal(odd.pack, '2×AA');
  assert.deepEqual(odd.changes, [{ part: 'b1', requested: 3.3, volts: 3, name: '2×AA' }]);
  assert.ok(odd.svg.includes('circuit 3.3 V'), 'the holder says what the circuit asked for');
  assert.ok(!/9 V block|USB/.test(nine.svg + five.svg + odd.svg), 'no 9 V block, no USB box');
  assert.equal(supplyPlan(1.5).name, '2×AA', 'no single-cell holder');
  // A single cell is not swapped for 3 V: it stays off the plate, on clips.
  const { parts, nets } = ledLoop();
  parts[0].params.volts = 1.5;
  const cell = convertToStudGrid(parts, nets);
  assert.deepEqual(cell.netlist.voltageChanges, []);
  assert.ok(!cell.layout.pieces.some(pc => /holder/.test(pc.module ?? '')), 'no holder');
  assert.deepEqual(cell.layout.pieces.filter(pc => pc.type === 'clip').map(pc => `${pc.part}.${pc.terminal}:${pc.role}`).sort(),
    ['b1.neg:cell', 'b1.pos:cell']);
  assert.equal(supplyPlan(7.5).name, '3×AA + 2×AA');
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
    { type: 'part', part: 'r1', module: 'resistor', x: 1, y: 0, rot: 1, level: 3 },  // stud at (1,0) L3: a gap
  ];
  const v = verifyLayout({ w: 10, h: 7, levels: 4, pieces }, nl);
  assert.ok(v.errors.some(e => /stands on the body/.test(e)), v.errors.join('; '));
  // directly on the plastic (level 2) it rests on the body: supported
  pieces[1] = { ...pieces[1], level: 2 };
  const ok = verifyLayout({ w: 10, h: 7, levels: 4, pieces }, nl);
  assert.ok(!ok.errors.some(e => /stands on the body/.test(e)), ok.errors.join('; '));
});

test('verifier: a piece lying along a part is refused', () => {
  const nl = extractStudNetlist(ledLoop().parts, ledLoop().nets);
  const pieces = [
    { type: 'part', part: 'b1', module: 'vsource', x: 0, y: 0, rot: 0, level: 1 },
    { type: 'wire', module: 'wire3', x: 1, y: 0, rot: 0, level: 2 }, // on b1's middle AND its end
  ];
  const v = verifyLayout({ w: 10, h: 7, levels: 4, pieces }, nl);
  assert.ok(v.errors.some(e => /hides it/.test(e)), v.errors.join('; '));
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
    vcc: 4.5,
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
  const conv = convertToStudGrid(orig.parts, orig.resolvedNets, { vcc: 4.5 });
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
      { id: 'supply_4v5', kind: 'vsource', params: { volts: 4.5, rInternal: 0 }, x: 0, y: 0, rotation: 0 }],
    wires: [...original.wires.map(w => (w.from === 'v1' ? { ...w, from: 'supply_4v5', fromTerminal: 'pos' } : w)),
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

test('the pot is a triangle plate: wiper at the square corner, track ends one pitch away', async () => {
  const { moduleForKind } = await import('../src/model/studgrid/catalogue.js');
  const pot = moduleForKind('potentiometer');
  assert.deepEqual(pot.snaps.map(s => s.join(':')).sort(), ['0:0:wiper', '0:1:b', '1:0:a']);
  assert.deepEqual(pot.body, [],
    'two points wide and high: no stud-less point');
});

test('2.4 V and 3.6 V run exactly on NiMH cells in the same holders; alkaline wins a tie', async () => {
  const { supplyPlan } = await import('../src/model/studgrid/catalogue.js');
  const p24 = supplyPlan(2.4), p36 = supplyPlan(3.6);
  assert.equal(p24.exact, true); assert.equal(p24.volts, 2.4);
  assert.deepEqual(p24.packs.map(p => [p.module, p.cell]), [['holder_2aa', 'nimh']]);
  assert.equal(p36.exact, true);
  assert.deepEqual(p36.packs.map(p => [p.module, p.cell, p.name]), [['holder_3aa', 'nimh', '3×AA NiMH']]);
  assert.deepEqual(supplyPlan(3).packs.map(p => p.cell), ['alkaline']);
  assert.deepEqual(supplyPlan(4.5).packs.map(p => p.cell), ['alkaline']);
  assert.equal(supplyPlan(9).volts, 9);
});
