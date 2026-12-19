// The schematic is a PROJECTION: every part becomes a symbol, every engine
// net becomes a routed wire touching exactly its pins, deterministically.
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Circuit, resetIds } from '../src/model/circuit.js';
import { projectSchematic } from '../src/model/schematic-projection.js';
import { FOOTPRINTS, computeLeadMap } from '../src/model/footprints.js';

const buildSeated = () => {
  resetIds();
  const c = new Circuit(5.0);
  const bb = c.addPart('breadboard', {}, 500, 300);
  const bat = c.addPart('vsource', { volts: 5 }, 100, 100);
  const r1 = c.addPart('resistor', { ohms: 1000 }, 0, 0);
  const led = c.addPart('led', { color: 'red' }, 0, 0);
  c.seatPart(r1.id, bb.id, computeLeadMap(FOOTPRINTS.resistor, 'b5'));
  c.seatPart(led.id, bb.id, computeLeadMap(FOOTPRINTS.led, 'c9'));
  c.addTapWire(bat.id, 'pos', bb.id, 'a5');
  c.addTapWire(bat.id, 'neg', bb.id, 'a10');
  return c;
};

test('projection: symbols for electrical parts, breadboard excluded', () => {
  const c = buildSeated();
  const proj = projectSchematic(c.parts, c.board.getNets());
  const kinds = proj.symbols.map(s => s.kind).sort();
  // With no explicit GND part, the source's negative terminal is still the
  // reference node, and the drawing must say so: as a ground PORT on that
  // net, not as a separate symbol (docs/SCHEMATIC-READABILITY-PLAN.md).
  assert.deepEqual(kinds, ['led', 'resistor', 'vsource']);
  const negNet = proj.symbols.find(s => s.kind === 'vsource').pins.find(p => p.name === 'neg').netId;
  assert.ok(proj.netLabels.some(l => l.port === 'gnd' && l.netId === negNet),
    'the reference node carries a ground port');
  assert.ok(!proj.symbols.some(s => s.kind === 'breadboard'));
  // The source anchors the left.
  const src = proj.symbols.find(s => s.kind === 'vsource');
  for (const s of proj.symbols) assert.ok(src.col <= s.col, `${s.kind} right of source`);
});

test('projection: every multi-pin net routes and touches its pins', () => {
  const c = buildSeated();
  const nets = c.board.getNets();
  const proj = projectSchematic(c.parts, nets);
  // The seated chain: bat.pos—R.a and R.b—LED.anode and LED.cathode—bat.neg
  // = 3 electrical nets. A route that would cross a component is represented
  // by repeated net-label stubs rather than a misleading line through it.
  const routedIds = new Set([
    ...proj.wires.map(w => w.netId), ...proj.netLabels.map(l => l.netId),
  ]);
  assert.equal(routedIds.size, 3, JSON.stringify([...routedIds]));
  for (const w of proj.wires) {
    const pinPts = proj.symbols.flatMap(s => s.pins).filter(p => p.netId === w.netId);
    assert.ok(pinPts.length >= 2);
    for (const p of pinPts) {
      const touched = (w.segments || w.stubs).some(seg =>
        (seg[0].x === p.x && seg[0].y === p.y) || (seg[1].x === p.x && seg[1].y === p.y));
      assert.ok(touched, `wire ${w.netId} touches pin at ${p.x},${p.y}`);
    }
  }
  for (const netId of routedIds) {
    const pinPts = proj.symbols.flatMap(s => s.pins).filter(p => p.netId === netId);
    for (const p of pinPts) {
      const directlyTouched = proj.wires.filter(w => w.netId === netId)
        .some(w => (w.segments || w.stubs).some(seg =>
          (seg[0].x === p.x && seg[0].y === p.y) || (seg[1].x === p.x && seg[1].y === p.y)));
      const labelTouched = proj.netLabels.filter(l => l.netId === netId)
        .some(l => l.x1 === p.x && l.y1 === p.y);
      assert.ok(directlyTouched || labelTouched, `net ${netId} touches pin at ${p.x},${p.y}`);
    }
  }
});

test('projection is deterministic and pure', () => {
  const c = buildSeated();
  const nets = c.board.getNets();
  const a = JSON.stringify(projectSchematic(c.parts, nets));
  const b = JSON.stringify(projectSchematic(c.parts, nets));
  assert.equal(a, b);
  // And calling it twice mutated nothing: the circuit still solves the same.
  c.board.advanceTo(25_000_000n);
  const led = c.parts.find(p => p.kind === 'led');
  assert.ok(c.board.ledBrightness(led.id) > 0.1, 'projection did not disturb the model');
});

test('many-pin parts split pins across both sides', () => {
  resetIds();
  const c = new Circuit(5.0);
  c.addPart('shift_register', {}, 200, 200);
  const proj = projectSchematic(c.parts, c.board.getNets());
  const sr = proj.symbols[0];
  const left = sr.pins.filter(p => p.side === 'left').length;
  const right = sr.pins.filter(p => p.side === 'right').length;
  assert.ok(left >= 1 && right >= 1);
  assert.equal(left + right, sr.pins.length);
});

test('projection produces non-zero width and height', () => {
  // The SVG was height="100%" with no definite parent → zero pixels.
  // This test asserts the property that would have caught it: the
  // projection dimensions are positive, so an SVG with viewBox set
  // to them has intrinsic aspect ratio and renders at non-zero size.
  const c = buildSeated();
  const proj = projectSchematic(c.parts, c.board.getNets());
  assert.ok(proj.width > 0, `projection width must be > 0, got ${proj.width}`);
  assert.ok(proj.height > 0, `projection height must be > 0, got ${proj.height}`);
  // A two-part circuit should not be absurdly small
  assert.ok(proj.width >= 100, `width ${proj.width} too small for a real schematic`);
  assert.ok(proj.height >= 50, `height ${proj.height} too small for a real schematic`);
});

test('connected circuit must project at least one net (the LED chaser defect)', () => {
  // A 20-symbol LED chaser rendered every part and drew ZERO wire nets.
  // The parts floated disconnected. Root cause: wire terminals referenced
  // friendly names (data/clock/latch/Q0) but sidecar-derived terminals
  // used DIP datasheet names (ser/srclk/rclk/qa). _syncNetlist silently
  // produced 0 nets and the schematic faithfully rendered nothing wrong.
  //
  // This test pins the property: a circuit with connected parts must
  // produce at least one net, and a projection with symbols but zero
  // wires is a failure regardless of how it looks.
  resetIds();
  const c = new Circuit(5.0);
  const vcc = c.addPart('vcc', {}, 0, 0);
  const gnd = c.addPart('gnd', {}, 0, 0);
  const sr = c.addPart('shift_register', {}, 0, 0);
  const r1 = c.addPart('resistor', { ohms: 220 }, 0, 0);
  const led1 = c.addPart('led', { vf: 2.0 }, 0, 0);
  const mcu = c.addPart('mcu', { pins: ['P1.0', 'P1.1', 'P1.2'] }, 0, 0);

  c.addWire(vcc.id, 'vcc', r1.id, 'a');
  c.addWire(r1.id, 'b', led1.id, 'anode');
  c.addWire(led1.id, 'cathode', gnd.id, 'gnd');
  c.addWire(mcu.id, 'P1.0', sr.id, 'data');
  c.addWire(mcu.id, 'P1.1', sr.id, 'clock');
  c.addWire(mcu.id, 'P1.2', sr.id, 'latch');

  const nets = c.board.getNets();
  assert.ok(nets.length >= 3, `connected circuit must have nets, got ${nets.length}`);

  const proj = projectSchematic(c.parts, nets);
  assert.ok(proj.symbols.length >= 4, `expected >=4 symbols, got ${proj.symbols.length}`);
  assert.ok(proj.wires.length >= 3,
    `a projection with ${proj.symbols.length} symbols must have wires, got ${proj.wires.length} — ` +
    'parts floating disconnected is the LED chaser defect');
});

test('dense parallel ranks wrap into readable column bands', () => {
  const parts = [{ id: 'VCC', kind: 'vcc', terminals: ['vcc'] }];
  const nets = [];
  for (let i = 0; i < 32; i++) {
    parts.push({ id: `led${i}`, kind: 'led', terminals: ['anode', 'cathode'] });
    nets.push({ id: `n${i}`, terminals: [
      { part: 'VCC', terminal: 'vcc' }, { part: `led${i}`, terminal: 'anode' },
    ] });
  }
  const projected = projectSchematic(parts, nets);
  assert.ok(projected.height < 1200, `dense projection is ${projected.height} units tall`);
  assert.ok(projected.width > 500, 'parallel parts use more than one visual column');
});

test('dense digital circuits use labelled stubs instead of a trunk thicket', () => {
  const sourceTerms = Array.from({length: 20}, (_, i) => `s${i}`);
  const parts = [{id: 'src', kind: 'mcu', terminals: sourceTerms}];
  const nets = [];
  for (let i = 0; i < 20; i++) {
    parts.push({id: `chip${i}`, kind: 'mcu', terminals: ['a', 'b']});
    nets.push({id: `bus${i}`, terminals: [
      {part: 'src', terminal: `s${i}`}, {part: `chip${i}`, terminal: 'a'}
    ]});
  }
  const p = projectSchematic(parts, nets);
  // Stage 4: the 20-pin part is a hub, each chip hangs at its pin, and a
  // dense hub sheet keeps a wire only where it crosses nothing (no thicket);
  // anything else is labelled. Every net is drawn one way, never both.
  assert.equal(p.labelledRouting, false);
  const segs = p.wires.flatMap(w => (w.segments ?? [[{x: w.trunk.x, y: w.trunk.y1}, {x: w.trunk.x, y: w.trunk.y2}], ...w.stubs])
    .map(([a, b]) => ({net: w.netId, a, b})));
  const crosses = (s, t) => {
    const h = s.a.y === s.b.y ? s : t, v = s.a.y === s.b.y ? t : s;
    if (h.a.y !== h.b.y || v.a.x !== v.b.x) return false;
    return v.a.x > Math.min(h.a.x, h.b.x) && v.a.x < Math.max(h.a.x, h.b.x) &&
      h.a.y > Math.min(v.a.y, v.b.y) && h.a.y < Math.max(v.a.y, v.b.y);
  };
  // A trunk crosses nothing; a blocked two-pin detour may cross ONE wire
  // rather than become two labels (STRICT_PAIR_CROSSINGS, stage 4e).
  const crossed = new Map();
  for (const s of segs) for (const t of segs) {
    if (s.net !== t.net && crosses(s, t)) crossed.set(s.net, (crossed.get(s.net) || 0) + 1);
  }
  const trunkNets = new Set(p.wires.filter(w => w.trunk).map(w => w.netId));
  for (const [net, n] of crossed) {
    assert.ok(n <= 2, `${net} crosses ${n} wires`);
    // a crossing always involves at least one detour, never two trunks
  }
  for (const s of segs) for (const t of segs) {
    if (s.net !== t.net && crosses(s, t)) {
      assert.ok(!(trunkNets.has(s.net) && trunkNets.has(t.net)), `trunks ${s.net} and ${t.net} cross`);
    }
  }
  const copper = new Set(p.wires.map(w => w.netId));
  const labelled = new Set(p.netLabels.map(l => l.netId));
  for (let i = 0; i < 20; i++) {
    const id = `bus${i}`;
    assert.ok(copper.has(id) !== labelled.has(id), `${id} drawn exactly one way`);
  }
});

test('tall multi-pin packages never overlap vertically in a column', () => {
  const parts = [];
  const nets = [];
  for (let i = 0; i < 3; i++) {
    const terminals = Array.from({length: 20}, (_, n) => `p${n}`);
    parts.push({id: `ic${i}`, kind: 'mcu', terminals});
    for (const terminal of terminals) nets.push({id: `${i}-${terminal}`, terminals: [
      {part: `ic${i}`, terminal}, {part: 'sink', terminal: `${i}-${terminal}`}
    ]});
  }
  parts.push({id: 'sink', kind: 'mcu', terminals: nets.map(n => n.id)});
  const p = projectSchematic(parts, nets);
  // `sink` is a hub (stage 4), so the chips may sit on either side of it;
  // the rule is about chips sharing a column.
  const chips = p.symbols.filter(s => s.id.startsWith('ic')).sort((a, b) => a.y - b.y);
  const columns = Map.groupBy(chips, s => s.x);
  assert.ok([...columns.values()].some(c => c.length > 1), 'the fixture stacks chips in one column');
  for (const col of columns.values()) {
    for (let i = 1; i < col.length; i++) {
      const a = col[i - 1], b = col[i];
      assert.ok(b.y - a.y >= 190, `${a.id} and ${b.id} are vertically separated`);
    }
  }
});

test('transistors and potentiometers use the terminals drawn by their symbols', () => {
  const parts = [
    {id: 'q', kind: 'npn', terminals: ['base', 'collector', 'emitter']},
    {id: 'pot', kind: 'potentiometer', terminals: ['a', 'b', 'wiper']},
  ];
  const p = projectSchematic(parts, [
    {id: 'n1', terminals: [{part: 'q', terminal: 'base'}, {part: 'pot', terminal: 'a'}]},
    {id: 'n2', terminals: [{part: 'q', terminal: 'collector'}, {part: 'pot', terminal: 'b'}]},
    {id: 'n3', terminals: [{part: 'q', terminal: 'emitter'}, {part: 'pot', terminal: 'wiper'}]},
  ]);
  const q = p.symbols.find(s => s.id === 'q');
  const pot = p.symbols.find(s => s.id === 'pot');
  // In the symbol's own frame: a part on the hub's left is drawn mirrored
  // (stage 4h), which flips x and the side, never which lead is which.
  const MIRROR = {left: 'right', right: 'left', top: 'top', bottom: 'bottom'};
  const local = (s, name) => {
    const pin = s.pins.find(x => x.name === name);
    const x = pin.x - s.x;
    return s.flipped ? {x: -x, y: pin.y - s.y, side: MIRROR[pin.side]} : {x, y: pin.y - s.y, side: pin.side};
  };
  assert.deepEqual(local(q, 'base'), {x: -30, y: 0, side: 'left'});
  assert.deepEqual(local(q, 'collector'), {x: 30, y: -12, side: 'right'});
  assert.deepEqual(local(q, 'emitter'), {x: 30, y: 12, side: 'right'});
  assert.deepEqual(local(pot, 'wiper'), {x: 0, y: -30, side: 'top'});
});

test('a route through a foreign symbol is replaced by net labels', () => {
  const parts = [
    {id: 'src', kind: 'vcc', terminals: ['vcc']},
    {id: 'middle', kind: 'resistor', terminals: ['a', 'b']},
    {id: 'sink', kind: 'led', terminals: ['anode', 'cathode']},
  ];
  const nets = [
    {id: 'crossing', terminals: [
      {part: 'src', terminal: 'vcc'}, {part: 'sink', terminal: 'anode'},
    ]},
    {id: 'places-middle', terminals: [
      {part: 'src', terminal: 'vcc'}, {part: 'middle', terminal: 'a'},
    ]},
  ];
  const p = projectSchematic(parts, nets);
  for (const collision of p.collisionRoutedNets) {
    assert.ok(!p.wires.some(w => w.netId === collision.netId));
    assert.ok(p.netLabels.some(l => l.netId === collision.netId));
  }
});

test('two-pin teaching nets detour around symbols before falling back to labels', () => {
  resetIds();
  const c = Circuit.fromJSON({
    vcc: 5,
    parts: [
      {id: 'bat', kind: 'battery', params: {volts: 9}},
      {id: 'r', kind: 'resistor', params: {ohms: 1000}},
      {id: 'led', kind: 'led', params: {}},
    ],
    wires: [
      {from: 'bat', fromTerminal: 'pos', to: 'r', toTerminal: 'a'},
      {from: 'r', fromTerminal: 'b', to: 'led', toTerminal: 'anode'},
      {from: 'led', fromTerminal: 'cathode', to: 'bat', toTerminal: 'neg'},
    ],
  });
  const p = projectSchematic(c.parts, c.board.getNets());
  assert.ok(p.detouredRoutingNets.length >= 1, 'at least one return path uses a drawn detour');
  for (const netId of p.detouredRoutingNets) {
    const wire = p.wires.find(w => w.netId === netId);
    assert.ok(wire?.segments?.length >= 2, `${netId} has an orthogonal detour`);
    assert.ok(!p.netLabels.some(label => label.netId === netId), `${netId} is not replaced by labels`);
  }
});
