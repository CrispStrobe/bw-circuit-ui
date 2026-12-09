/**
 * The Plate view in the designer (docs/STUDGRID.md, "In the designer").
 */
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { convertToStudGrid, STUDGRID_LIMITS } from '../src/model/studgrid/index.js';
import { readPlateLive, plateNetIds, plateConductors, flowDuration } from '../src/model/studgrid/live.js';
import { Circuit } from '../src/model/circuit.js';

const quiet = (f) => { const o = console.log, w = console.warn; console.log = console.warn = () => {}; try { return f(); } finally { console.log = o; console.warn = w; } };

/** battery → button → resistor → LED → battery, plus a motor across the supply. */
function buttonLedCircuit() {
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

const readers = (c) => ({
  parts: c.parts,
  ledBrightness: (id) => c.board.ledBrightnessNow(id),
  buzzerTone: (id) => c.board.buzzerTone(id),
  deviceState: (id) => c.board.getDeviceState(id),
  control: (id) => c.board.getControl?.(id),
});

test('live: plate pieces read the designer\'s own simulation, and a press on the plate is the editor\'s press', () => {
  const { c, ids } = buttonLedCircuit();
  const conv = convertToStudGrid(c.parts, c.resolvedNets, { vcc: c.vcc });
  assert.equal(conv.ok, true, conv.reasons.join('; '));
  // Every circuit part piece keeps its component id: that is the whole map.
  for (const id of Object.values(ids)) {
    assert.ok(conv.layout.pieces.some(p => p.type === 'part' && p.part === id), `${id} is a plate piece`);
  }
  quiet(() => { c.setPower(true); c.advanceBy(20_000_000n); });
  let live = readPlateLive(conv.layout, readers(c));
  assert.equal(live.get(ids.sw).closed, false, 'button released');
  assert.equal(live.get(ids.d).live, 'light');
  assert.ok(live.get(ids.d).level < 0.01, 'LED dark with the button up');
  assert.ok(Math.abs(live.get(ids.m).speed) > 0.05, `motor across the supply turns (${live.get(ids.m).speed} rad/s)`);

  // The plate's press calls the designer's handler, which sets the SAME control.
  quiet(() => { c.setControl(ids.sw, 1); c.advanceBy(20_000_000n); });
  live = readPlateLive(conv.layout, readers(c));
  assert.equal(live.get(ids.sw).closed, true);
  assert.ok(live.get(ids.d).level > 0.1, `LED lit with the button down (${live.get(ids.d).level})`);
  quiet(() => c.setPower(false));
});

test('live: current dots follow the editor\'s rule, on bars and jumper leads only', () => {
  const { c } = buttonLedCircuit();
  const conv = convertToStudGrid(c.parts, c.resolvedNets, { vcc: c.vcc });
  const ids = plateNetIds(conv.netlist, c.resolvedNets);
  // Every plate net that carries a circuit terminal maps to an engine net.
  const plateNets = new Set(conv.netlist.modules.flatMap(m => Object.values(m.terminals)));
  for (const n of plateNets) assert.ok(ids.has(n), `plate net ${n} maps to an engine net`);
  for (const k of plateConductors(conv.layout, ids)) assert.ok(c.resolvedNets.some(n => n.id === k.net));
  // BoardCanvas: |v − vcc/2| / (vcc/2) under 0.05 → no dots; faster further out.
  assert.equal(flowDuration(2.5), null);
  assert.equal(flowDuration(null), null);
  assert.equal(flowDuration(5), 0.5);
  assert.ok(flowDuration(4) > flowDuration(5));
});

test('size limit: one named constant; a too-large circuit stays on the breadboard and says why', () => {
  assert.ok(STUDGRID_LIMITS.maxModules >= 20 && STUDGRID_LIMITS.maxJumpers >= 1);
  const parts = [{ id: 'b1', kind: 'vsource', terminals: ['pos', 'neg'], params: { volts: 4.5 } }];
  const nets = [];
  let prev = 'b1.pos';
  for (let i = 0; i < STUDGRID_LIMITS.maxModules + 2; i++) {
    parts.push({ id: `r${i}`, kind: 'resistor', terminals: ['a', 'b'], params: { ohms: 100 } });
    nets.push({ id: `n${i}`, terminals: [prev, `r${i}.a`].map(s => ({ part: s.split('.')[0], terminal: s.split('.')[1] })) });
    prev = `r${i}.b`;
  }
  nets.push({ id: 'nz', terminals: [prev, 'b1.neg'].map(s => ({ part: s.split('.')[0], terminal: s.split('.')[1] })) });
  const t0 = Date.now();
  const r = convertToStudGrid(parts, nets);
  assert.equal(r.ok, false);
  assert.equal(r.stage, 'size');
  assert.match(r.reasons[0], /plate modules/);
  assert.ok(Date.now() - t0 < 500, 'refused before any layout search');
  // The jumper limit is the same stage, after the layout.
  const tight = convertToStudGrid(parts.slice(0, 4), [
    { id: 'a', terminals: [{ part: 'b1', terminal: 'pos' }, { part: 'r0', terminal: 'a' }] },
    { id: 'b', terminals: [{ part: 'r0', terminal: 'b' }, { part: 'r1', terminal: 'a' }] },
    { id: 'c', terminals: [{ part: 'r1', terminal: 'b' }, { part: 'r2', terminal: 'a' }] },
    { id: 'd', terminals: [{ part: 'r2', terminal: 'b' }, { part: 'b1', terminal: 'neg' }] },
  ], { limits: { maxJumpers: -1 } });
  assert.equal(tight.stage, 'size');
  assert.match(tight.reasons[0], /jumper leads/);
});

