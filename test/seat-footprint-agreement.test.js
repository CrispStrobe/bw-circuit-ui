/**
 * Every seat generator picks a part's breadboard package with the same rule
 * the designer uses on load: breadboardFootprintForPart. FOOTPRINTS[kind]
 * alone does not know device-parameterised parts: an `mcu` with device
 * esp8266 has no breadboard package (a module, not a DIP), yet the generic
 * `mcu` entry is the 8051 DIP-40. Seating by kind wrote that bogus seat into
 * 47 generated ESP8266 benches, and every load dropped it again.
 */
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoSeatCircuit } from '../src/model/seat-circuit.js';
import { keepSeats } from '../src/model/studgrid/keep-seats.js';
import { FOOTPRINTS, computeLeadMap, straddleRefRow } from '../src/model/footprints.js';
import { breadboardFootprintForPart } from '../src/model/carriers.js';
import { atmega328pFootprint } from '../src/model/atmega328p-dip.js';
import { getSidecar } from '../src/model/parts-registry.js';

const terminalsOf = (kind, fp) => getSidecar(kind)?.terminals?.map(t => t.name) ?? Object.keys(fp?.leads ?? {});

const mcu = (device) => {
  const params = device === undefined ? {} : { device };
  const fp = breadboardFootprintForPart({ kind: 'mcu', params }, FOOTPRINTS) ?? FOOTPRINTS.mcu;
  return { id: 'u1', kind: 'mcu', params, terminals: Object.keys(fp.leads), x: 100, y: 100, rotation: 0 };
};

const bench = (...extra) => ({
  vcc: 5,
  parts: [
    { id: 'v1', kind: 'vcc', params: {}, terminals: ['vcc'], x: 0, y: 0, rotation: 0 },
    { id: 'g1', kind: 'gnd', params: {}, terminals: ['gnd'], x: 0, y: 0, rotation: 0 },
    { id: 'r1', kind: 'resistor', params: { ohms: 330 }, terminals: ['a', 'b'], x: 200, y: 100, rotation: 0 },
    ...extra,
  ],
  wires: [
    { from: 'v1', fromTerminal: 'vcc', to: 'r1', toTerminal: 'a' },
    { from: 'r1', fromTerminal: 'b', to: 'g1', toTerminal: 'gnd' },
  ],
});

/** Where the seater puts the first part on a fresh board (column 3). */
const firstSeat = (fp) => computeLeadMap(fp, `${fp.straddlesGutter ? straddleRefRow(fp) : 'a'}3`);

test('the resolver says an esp8266 mcu has no breadboard package', () => {
  assert.equal(breadboardFootprintForPart({ kind: 'mcu', params: { device: 'esp8266' } }, FOOTPRINTS), null);
  assert.equal(breadboardFootprintForPart({ kind: 'mcu', params: { device: 'ESP8266' } }, FOOTPRINTS), null);
});

test('auto-seat leaves a device-parameterised esp8266 mcu floating', () => {
  const r = autoSeatCircuit(bench(mcu('esp8266')));
  assert.ok(r.circuit, r.skip);
  const u1 = r.circuit.parts.find(p => p.id === 'u1');
  assert.equal(u1.seat, undefined, 'no 8051 DIP-40 seat for the ESP8266 module');
  assert.ok(r.circuit.parts.find(p => p.id === 'r1').seat, 'the rest of the bench is still seated');
});

test('auto-seat seats an ordinary mcu with the generic DIP, exactly as before', () => {
  for (const device of [undefined, '', 'stc89c52']) {
    const r = autoSeatCircuit(bench(mcu(device)));
    assert.ok(r.circuit, r.skip);
    const u1 = r.circuit.parts.find(p => p.id === 'u1');
    assert.deepEqual(u1.seat?.leadMap, firstSeat(FOOTPRINTS.mcu), `device ${JSON.stringify(device)}`);
  }
});

test('auto-seat seats a bare ATmega328P mcu as its DIP-28, not the 8051 DIP-40', () => {
  const r = autoSeatCircuit(bench(mcu('atmega328p')));
  const u1 = r.circuit.parts.find(p => p.id === 'u1');
  assert.deepEqual(u1.seat?.leadMap, firstSeat(atmega328pFootprint));
});

test('every kind with a FOOTPRINTS entry keeps that footprint through the resolver and the seater', () => {
  const kinds = Object.keys(FOOTPRINTS).filter(k => k !== 'vcc' && k !== 'gnd');
  assert.ok(kinds.length > 20, `found ${kinds.length} seatable kinds`);
  const notSeated = [];
  for (const kind of kinds) {
    const fp = FOOTPRINTS[kind];
    // No params: the resolver must hand back the very same object.
    assert.equal(breadboardFootprintForPart({ kind, params: {} }, FOOTPRINTS), fp, kind);
    const part = { id: 'p1', kind, params: {}, terminals: terminalsOf(kind, fp), x: 100, y: 100, rotation: 0 };
    const r = autoSeatCircuit({ vcc: 5, parts: [part], wires: [] });
    assert.ok(r.circuit, `${kind}: ${r.skip}`);
    const seat = r.circuit.parts.find(p => p.id === 'p1').seat;
    if (!seat) { notSeated.push(kind); continue; }
    assert.deepEqual(seat.leadMap, firstSeat(fp), kind);
  }
  // A part wider than a board floats by design; nothing else may.
  for (const kind of notSeated) {
    const fp = FOOTPRINTS[kind];
    const span = Math.max(...Object.values(fp.leads).map(l => l.dCol)) + 1;
    assert.ok(span + 3 > 62, `${kind} lost its seat`);
  }
});

test('keep-seats does not give a newly added esp8266 mcu the 8051 seat', () => {
  const original = autoSeatCircuit(bench()).circuit;
  const nets = [];
  const run = (device) => {
    const parts = [...JSON.parse(JSON.stringify(original.parts)), mcu(device)];
    return keepSeats(original, parts, nets, { engineNets: [], vcc: 5 });
  };
  const esp = run('esp8266');
  assert.ok(esp.ok, esp.reason);
  assert.ok(esp.floating.includes('u1'));
  assert.equal(esp.circuit.parts.find(p => p.id === 'u1').seat, undefined);

  const plain = run(undefined);
  assert.ok(plain.ok, plain.reason);
  assert.ok(plain.reseated.includes('u1'));
  assert.deepEqual(Object.keys(plain.circuit.parts.find(p => p.id === 'u1').seat.leadMap).sort(),
    Object.keys(FOOTPRINTS.mcu.leads).sort());

  const avr = run('atmega328p');
  assert.ok(avr.ok, avr.reason);
  assert.deepEqual(Object.keys(avr.circuit.parts.find(p => p.id === 'u1').seat.leadMap).sort(),
    Object.keys(atmega328pFootprint.leads).sort());
});
