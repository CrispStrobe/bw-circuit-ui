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
  const rewired = back(c, r, storablePlate(r.layout), { rewire: true });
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
    for (const rewire of [false, true]) {
      const t = back(c, r, storablePlate(r.layout), { rewire });
      assert.equal(t.ok, true, `${f}: ${t.reasons?.join('; ')}`);
      assert.deepEqual(nets(load(t.circuit)), nets(c), `${f} (rewire ${rewire})`);
    }
    checked++;
  }
  assert.ok(checked > 10, `checked ${checked}`);
});
