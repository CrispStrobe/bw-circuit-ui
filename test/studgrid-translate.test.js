/**
 * Circuit ⇄ plate, the second direction (docs/STUDGRID.md, "Editing the
 * plate (rebuilds the circuit)"): plate → circuit from geometry, ids kept,
 * new pieces new components, untranslatable edits refused with the circuit
 * unchanged, and circuit → plate → circuit giving the same nets.
 */
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { convertToStudGrid } from '../src/model/studgrid/index.js';
import { plateToCircuit, netPartition, NEW_PIECE_PREFIX } from '../src/model/studgrid/translate.js';
import { adoptPlate, storablePlate } from '../src/model/studgrid/edit.js';
import { Circuit } from '../src/model/circuit.js';
import { plateModuleFor } from '../src/model/studgrid/catalogue.js';

const quiet = (f) => { const o = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return f(); } finally { console.log = o; console.warn = w; console.error = e; } };

const load = (data) => quiet(() => Circuit.fromJSON(data));
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const convert = (c) => quiet(() => convertToStudGrid(c.parts, c.resolvedNets, { vcc: c.vcc }));
const back = (c, r, plate, opts = {}) => quiet(() => plateToCircuit(c.toJSON(), r, plate, { engineNets: c.resolvedNets, ...opts }));
const nets = (c) => netPartition(c.parts, c.resolvedNets, c.vcc);

test('round trip: circuit → plate → circuit keeps every net (wiring kept, and wiring rebuilt + re-seated)', () => {
  const c = load(fixture('studgrid-npn-switch.json'));
  const r = convert(c);
  assert.equal(r.ok, true, r.reasons?.join('; '));
  const same = back(c, r, storablePlate(r.layout));
  assert.equal(same.ok, true, same.reasons?.join('; '));
  assert.equal(same.report.rewired, false, 'an unedited plate changes nothing');
  assert.deepEqual(nets(load(same.circuit)), nets(c));
  const rewired = back(c, r, storablePlate(r.layout), { rewire: true, relayAll: true });
  assert.equal(rewired.ok, true, rewired.reasons?.join('; '));
  assert.equal(rewired.report.seated, true, 'the rebuilt circuit is laid out on the breadboard again');
  const rc = load(rewired.circuit);
  assert.deepEqual(nets(rc), nets(c), 'the auto-seated rebuild has the same nets');
  for (const p of c.parts.filter(q => q.kind !== 'breadboard')) assert.ok(rc.parts.some(q => q.id === p.id), `${p.id} keeps its id`);
});

test('a value changed on the plate is written back, and the wiring stays', () => {
  const c = load(fixture('studgrid-npn-switch.json'));
  const r = convert(c);
  const plate = storablePlate(r.layout);
  const res = plate.pieces.find(pc => pc.kind === 'resistor');
  res.edits = { ohms: 3300 };
  const t = back(c, r, plate);
  assert.equal(t.ok, true);
  assert.equal(t.report.rewired, false);
  assert.deepEqual(t.report.changed, [res.part]);
  assert.equal(t.circuit.parts.find(p => p.id === res.part).params.ohms, 3300);
  assert.deepEqual(t.circuit.wires, c.toJSON().wires, 'same wires, same breadboard');
});

test('a piece removed from the plate removes its component; a new piece becomes a new component', () => {
  const c = load(fixture('studgrid-npn-switch.json'));
  const r = convert(c);
  const plate = storablePlate(r.layout);
  const led = plate.pieces.find(pc => pc.kind === 'led');
  plate.pieces = plate.pieces.filter(pc => pc !== led);
  // A new resistor on a free corner of the plate.
  plate.pieces.push({ type: 'part', part: `${NEW_PIECE_PREFIX}resistor:1`, kind: 'resistor', module: 'resistor',
    x: 0, y: plate.h - 1, rot: 0, level: 1, params: { ohms: 220 } });
  const t = back(c, r, plate);
  assert.equal(t.ok, true, t.reasons?.join('; '));
  assert.deepEqual(t.report.removed, [led.part]);
  assert.equal(t.report.added.length, 1);
  const id = t.idMap[`${NEW_PIECE_PREFIX}resistor:1`];
  const nc = load(t.circuit);
  assert.ok(!nc.parts.some(p => p.id === led.part), 'the LED is gone');
  assert.equal(nc.parts.find(p => p.id === id)?.params.ohms, 220, 'the new resistor is a component');
  // The plate as built, renamed, verifies against the new circuit's own conversion.
  const stored = { ...plate, pieces: plate.pieces.map(pc => (t.idMap[pc.part] ? { ...pc, part: t.idMap[pc.part] } : pc)) };
  const r2 = convert(nc);
  assert.equal(r2.ok, true, r2.reasons?.join('; '));
  assert.ok(adoptPlate(stored, r2.netlist).layout, 'the plate the user built is kept for the rebuilt circuit');
});

const seatsOf = (json) => Object.fromEntries(json.parts.filter(p => p.seat).map(p => [p.id, JSON.stringify(p.seat.leadMap)]));

test('a rebuild keeps the breadboard places of the parts the edit did not touch', () => {
  const c = load(fixture('studgrid-npn-switch.json'));
  const r = convert(c);
  const before = seatsOf(c.toJSON());
  // The LED swapped for a new resistor in the same place.
  const plate = storablePlate(r.layout);
  const led = plate.pieces.find(pc => pc.kind === 'led');
  Object.assign(led, { part: `${NEW_PIECE_PREFIX}resistor:1`, kind: 'resistor', module: 'resistor', params: { ohms: 470 } });
  const t = back(c, r, plate);
  assert.equal(t.ok, true, t.reasons?.join('; '));
  const id = t.idMap[`${NEW_PIECE_PREFIX}resistor:1`];
  assert.deepEqual(t.report.places, { kept: ['r1', 'q1', 'btn1', 'rb1'], reseated: [id] });
  const after = seatsOf(t.circuit);
  for (const p of ['r1', 'q1', 'btn1', 'rb1']) assert.equal(after[p], before[p], `${p} keeps its holes`);
  assert.ok(after[id], 'the new resistor is seated in free columns');
  const nc = load(t.circuit);
  const at = (term) => nets(nc).find(n => n.split(',').includes(term)) ?? '';
  assert.equal(at('q1.collector'), `q1.collector,${id}.b`);
  assert.equal(at("r1.b"), `r1.b,${id}.a`);
  assert.equal(t.report.notes.length, 0, 'nothing to report: no full re-lay');
});

test('untranslatable edits are refused, plainly, and change nothing', () => {
  const c = load(fixture('studgrid-npn-switch.json'));
  const r = convert(c);
  // A broken building rule: two pieces on one cell.
  const clash = storablePlate(r.layout);
  const a = clash.pieces.find(pc => pc.type === 'part' && pc.kind === 'resistor');
  clash.pieces.push({ ...a, part: `${NEW_PIECE_PREFIX}resistor:9` });
  const t1 = back(c, r, clash);
  assert.equal(t1.ok, false);
  assert.match(t1.reasons.join(' '), /building rule/);
  // A piece that names nothing.
  const stray = storablePlate(r.layout);
  stray.pieces.find(pc => pc.kind === 'resistor').part = 'nobody';
  assert.match(back(c, r, stray).reasons.join(' '), /maps to no component/);
  // The holder standing in for the supply posts.
  const nosupply = storablePlate(r.layout);
  nosupply.pieces = nosupply.pieces.filter(pc => !String(pc.part ?? '').startsWith('supply_'));
  assert.match(back(c, r, nosupply).reasons.join(' '), /supply posts in the editor/);
});

test('a rebuild is one undo step, boards and jumpers included', () => {
  const c = load(fixture('studgrid-npn-switch.json'));
  const before = { nets: nets(c), holes: JSON.stringify(c.holeWires()), parts: c.parts.map(p => p.id).sort() };
  const r = convert(c);
  const plate = storablePlate(r.layout);
  plate.pieces = plate.pieces.filter(pc => pc.kind !== 'led');
  const t = back(c, r, plate);
  assert.equal(t.ok, true);
  quiet(() => c.replaceFromPlate(t.circuit, { plate }));
  assert.notDeepEqual(nets(c), before.nets);
  assert.deepEqual(c.studgrid, { plate });
  quiet(() => c.undo());
  assert.deepEqual(nets(c), before.nets, 'undo restores the nets');
  assert.equal(JSON.stringify(c.holeWires()), before.holes, 'and the original jumpers');
  assert.deepEqual(c.parts.map(p => p.id).sort(), before.parts);
  assert.equal(c.studgrid, null);
  quiet(() => c.redo());
  assert.deepEqual(c.studgrid, { plate });
});

// ── Several holders, several circuits (owner, 2026-12-09) ───────────────
const W = (a, b) => ({ from: { part: a.split('.')[0], terminal: a.split('.')[1] }, to: { part: b.split('.')[0], terminal: b.split('.')[1] } });
const P = (id, kind, params = {}, x = 0, y = 0) => ({ id, kind, params, x, y });
const BENCHES = {
  series: { parts: [P('bat1', 'vsource', { volts: 3 }), P('bat2', 'vsource', { volts: 3 }), P('r1', 'resistor', { ohms: 220 }), P('led1', 'led')],
    wires: [W('bat1.pos', 'r1.a'), W('r1.b', 'led1.anode'), W('bat1.neg', 'bat2.pos'), W('bat2.neg', 'led1.cathode')] },
  parallel: { parts: [P('bat1', 'vsource', { volts: 4.5 }), P('bat2', 'vsource', { volts: 4.5 }), P('r1', 'resistor', { ohms: 220 }), P('led1', 'led')],
    wires: [W('bat1.pos', 'r1.a'), W('bat2.pos', 'r1.a'), W('r1.b', 'led1.anode'), W('bat1.neg', 'led1.cathode'), W('bat2.neg', 'led1.cathode')] },
  mismatch: { parts: [P('bat1', 'vsource', { volts: 4.5 }), P('bat2', 'vsource', { volts: 3 }), P('r1', 'resistor', { ohms: 220 }), P('led1', 'led')],
    wires: [W('bat1.pos', 'r1.a'), W('bat2.pos', 'r1.a'), W('r1.b', 'led1.anode'), W('bat1.neg', 'led1.cathode'), W('bat2.neg', 'led1.cathode')] },
  differentNets: { parts: [P('bat1', 'vsource', { volts: 4.5 }), P('bat2', 'vsource', { volts: 3 }), P('r1', 'resistor', { ohms: 220 }), P('r2', 'resistor', { ohms: 100 }), P('led1', 'led')],
    wires: [W('bat1.pos', 'r1.a'), W('bat2.pos', 'r2.a'), W('r1.b', 'led1.anode'), W('r2.b', 'led1.anode'), W('bat1.neg', 'led1.cathode'), W('bat2.neg', 'led1.cathode')] },
  twoBatteryCircuits: { parts: [P('bat1', 'vsource', { volts: 4.5 }), P('r1', 'resistor', { ohms: 220 }), P('led1', 'led'), P('bat2', 'vsource', { volts: 3 }, 0, 300), P('r2', 'resistor', { ohms: 100 }, 100, 300), P('led2', 'led', {}, 200, 300)],
    wires: [W('bat1.pos', 'r1.a'), W('r1.b', 'led1.anode'), W('led1.cathode', 'bat1.neg'), W('bat2.pos', 'r2.a'), W('r2.b', 'led2.anode'), W('led2.cathode', 'bat2.neg')] },
  twoPostCircuits: { parts: [P('vcc1', 'vcc'), P('gnd1', 'gnd'), P('r1', 'resistor', { ohms: 220 }), P('led1', 'led'),
    P('vcc2', 'vcc', { volts: 3 }, 0, 300), P('gnd2', 'gnd', {}, 0, 350), P('r2', 'resistor', { ohms: 100 }, 100, 300), P('led2', 'led', {}, 200, 300)],
    wires: [W('vcc1.vcc', 'r1.a'), W('r1.b', 'led1.anode'), W('led1.cathode', 'gnd1.gnd'), W('vcc2.vcc', 'r2.a'), W('r2.b', 'led2.anode'), W('led2.cathode', 'gnd2.gnd')] },
};
const bench = (name) => load({ vcc: 5, ...JSON.parse(JSON.stringify(BENCHES[name])) });
/** The plate of `name`, its batteries replaced by NEW holder pieces in the same places. */
function withNewHolders(name) {
  const c = bench(name);
  const r = convert(c);
  assert.equal(r.ok, true, r.reasons?.join('; '));
  const plate = storablePlate(r.layout);
  for (const pc of plate.pieces) if (/^bat/.test(pc.part ?? '')) pc.part = `${NEW_PIECE_PREFIX}${pc.module}:${pc.part}`;
  const t = back(c, r, plate);
  assert.equal(t.ok, true, t.reasons?.join('; '));
  return { c, r, plate, t, nc: load(t.circuit) };
}
const kinds = (c) => c.parts.filter(p => /^(vcc|gnd|vsource)$/.test(p.kind)).map(p => `${p.kind}${p.kind === 'vcc' ? `:${p.params.volts}` : ''}`).sort();

test('several circuits on one canvas: separate islands, each with its own supply holder', () => {
  for (const name of ['twoPostCircuits', 'twoBatteryCircuits']) {
    const c = bench(name);
    const r = convert(c);
    assert.equal(r.ok, true, `${name}: ${r.reasons?.join('; ')}`);
    const holders = r.layout.pieces.filter(pc => pc.type === 'part' && /holder|plug/.test(pc.module));
    assert.equal(holders.length, 2, `${name}: one holder per circuit`);
    if (name === 'twoPostCircuits') {
      assert.deepEqual(r.netlist.supplies.map(s => [s.part, s.island, s.posts, s.grounds]),
        [['supply_5', 1, ['vcc1'], ['gnd1']], ['supply_3_i2', 2, ['vcc2'], ['gnd2']]]);
    }
    // The two circuits share no plate net.
    const n1 = new Set(r.netlist.modules.filter(m => /1$/.test(m.part) || m.part === 'supply_5').flatMap(m => Object.values(m.terminals)));
    const n2 = r.netlist.modules.filter(m => /2$/.test(m.part) || m.part === 'supply_3_i2').flatMap(m => Object.values(m.terminals));
    assert.ok(n2.every(n => !n1.has(n)), `${name}: the circuits stay apart on the plate`);
    // circuit → plate → circuit, wiring kept and rebuilt.
    for (const rewire of [false, true]) {
      const t = back(c, r, storablePlate(r.layout), { rewire });
      assert.equal(t.ok, true, t.reasons?.join('; '));
      const nc = load(t.circuit);
      assert.deepEqual(nets(nc), nets(c), `${name} (rewire ${rewire})`);
      assert.deepEqual(kinds(nc), kinds(c), `${name}: each circuit keeps its own supply`);
    }
  }
});

test('a new holder becomes supply posts: one, in series, in parallel, feeding different nets', () => {
  const series = withNewHolders('series');
  assert.deepEqual(kinds(series.nc), ['gnd', 'vcc:6'], 'two 3 V holders in series: one 6 V post, one ground; no post at the join');
  assert.deepEqual(nets(series.nc).filter(n => /vcc|gnd/.test(n)).length, 2);
  const parallel = withNewHolders('parallel');
  assert.deepEqual(kinds(parallel.nc), ['gnd', 'vcc:4.5']);
  const diff = withNewHolders('differentNets');
  assert.deepEqual(kinds(diff.nc), ['gnd', 'vcc:3', 'vcc:4.5']);
  for (const { nc } of [series, parallel, diff]) {
    assert.ok(!nc.parts.some(p => p.kind === 'vsource'), 'no battery left');
    assert.equal(convert(nc).ok, true, 'the rebuilt circuit converts again');
  }
  // r1.a sits on the 4.5 V post, r2.a on the 3 V post, both LEDs' cathodes on ground.
  const at = (term) => nets(diff.nc).find(n => n.split(',').includes(term)) ?? '';
  assert.match(at('r1.a'), /vcc_plate\d\.vcc/);
  assert.equal(diff.nc.parts.find(p => at('r1.a').includes(`${p.id}.vcc`)).params.volts, 4.5);
  assert.equal(diff.nc.parts.find(p => at('r2.a').includes(`${p.id}.vcc`)).params.volts, 3);
  assert.match(at('led1.cathode'), /gnd_plate\d\.gnd/);
});

test('holders that posts cannot express stay batteries, and the report says why', () => {
  const { nc, t } = withNewHolders('mismatch');
  assert.deepEqual(kinds(nc), ['vsource', 'vsource'], '4.5 V and 3 V in parallel are not one rail');
  assert.equal(t.report.notes.filter(n => /kept as a battery of its own — its voltages disagree/.test(n)).length, 2);
});

test('new holders in two separate circuits: each circuit gets its own posts, kept apart both ways', () => {
  const { nc, t, plate } = withNewHolders('twoBatteryCircuits');
  assert.deepEqual(kinds(nc), ['gnd', 'gnd', 'vcc:3', 'vcc:4.5']);
  const r2 = convert(nc);
  assert.equal(r2.ok, true);
  assert.equal(r2.netlist.supplies.length, 2, 'converted back: one holder per circuit');
  assert.deepEqual(r2.netlist.supplies.map(s => s.island), [1, 2]);
  // The plate as built is kept: its holders carry the converter's ids.
  const stored = { ...plate, pieces: plate.pieces.map(pc => (t.plateIds[pc.part] ? { ...pc, ...t.plateIds[pc.part] } : (t.idMap[pc.part] ? { ...pc, part: t.idMap[pc.part] } : pc))) };
  assert.ok(adoptPlate(stored, r2.netlist).layout, 'the user\'s plate verifies against the rebuilt circuit');
});

test('the Plate view palette: only parts with a kit piece, a DC source as its holder', () => {
  assert.equal(plateModuleFor('resistor', { ohms: 220 }).module, 'resistor');
  assert.equal(plateModuleFor('um66t').module, 'um66t');
  assert.deepEqual(plateModuleFor('vsource', { volts: 4.5 }), { module: 'holder_3aa', kind: 'battery', params: { volts: 4.5 } });
  assert.equal(plateModuleFor('vsource', { volts: 3 }).module, 'holder_2aa');
  for (const [kind, params] of [['vsource', { volts: 1.5 }], ['vsource', { volts: 9 }], ['vsource', { volts: 5, wave: 'sine' }],
    ['vcc', { volts: 5 }], ['gnd', {}], ['timer_555', {}]]) {
    assert.equal(plateModuleFor(kind, params), null, `${kind} ${JSON.stringify(params)}: no kit piece`);
  }
});

// EXAMPLES_DIR=<brickwright checkout> runs the round trip over every circuit
// the converter turns into a plate (STUDGRID_ROUNDTRIP_STEP samples).
const examples = process.env.EXAMPLES_DIR;
function walk(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e.startsWith('.')) continue;
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) walk(p, acc); else if (e === 'circuit.json') acc.push(p);
  }
  return acc;
}
test('corpus: circuit → plate → circuit gives the same nets, wiring kept and rebuilt', { skip: !examples || !existsSync(examples) }, () => {
  const step = Number(process.env.STUDGRID_ROUNDTRIP_STEP ?? 4);
  let checked = 0;
  for (const f of walk(examples).filter((_, i) => i % step === 0)) {
    let data; try { data = JSON.parse(readFileSync(f, 'utf8')); } catch { continue; }
    let c; try { c = load(data); } catch { continue; }
    const r = quiet(() => convertToStudGrid(c.parts, c.resolvedNets, { vcc: data.vcc, limits: { maxModules: 24 } }));
    if (!r.ok) continue;
    for (const o of [{}, { rewire: true }, { rewire: true, relayAll: true }]) {
      const t = back(c, r, storablePlate(r.layout), o);
      assert.equal(t.ok, true, `${f}: ${t.reasons?.join('; ')}`);
      assert.deepEqual(nets(load(t.circuit)), nets(c), `${f} (${JSON.stringify(o)})`);
    }
    checked++;
  }
  assert.ok(checked > 10, `checked ${checked}`);
});
