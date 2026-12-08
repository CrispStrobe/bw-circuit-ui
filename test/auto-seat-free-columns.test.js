/**
 * The load-time auto-seat puts a floating MCU only into columns nothing else
 * uses. It used e1 unconditionally: a CrispLib sensor bench moved onto a Nano
 * got the Nano's legs in the sensors' strips (owner screenshot, 2026-12-08).
 */
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Circuit } from '../src/model/circuit.js';
import { FOOTPRINTS, computeLeadMap } from '../src/model/footprints.js';
import { breadboardFootprintForPart } from '../src/model/carriers.js';
import { freeSeatHole } from '../src/model/auto-seat.js';

const nano = { id: 'mcu', kind: 'arduino_nano', params: {}, terminals: [], x: 0, y: 0 };
const footprint = breadboardFootprintForPart(nano, FOOTPRINTS);
const board = (parts = [], holeWires = []) => {
  const circuit = Circuit.fromJSON({ vcc: 5, parts: [
    { id: 'bb1', kind: 'breadboard', params: {}, terminals: [], x: 470, y: 330 }, nano, ...parts,
  ], wires: [], holeWires });
  return circuit.breadboards.get('bb1');
};

test('an empty board seats the MCU at e1, as before', () => {
  assert.ok(footprint, 'the Nano has a breadboard footprint');
  assert.equal(freeSeatHole(board(), footprint), 'e1');
});

test('columns another part or a jumper uses are skipped', () => {
  const resistor = { id: 'r', kind: 'resistor', params: { ohms: 1000 }, terminals: ['a', 'b'], x: 0, y: 0,
    seat: { boardId: 'bb1', leadMap: { a: 'a13', b: 'a17' } } };
  const bb = board([resistor], [{ ref: 'bbw:bb1:j', boardId: 'bb1', a: 'j3', b: 'b-3', color: 'black' }]);
  const ref = freeSeatHole(bb, footprint);
  assert.ok(ref, 'a free stretch exists further along');
  const strips = new Set(Object.values(computeLeadMap(footprint, ref)).map(hole => bb.stripOf(hole)));
  for (const hole of ['a13', 'a17', 'j3']) assert.ok(!strips.has(bb.stripOf(hole)), `${hole}'s strip stays free`);
});

test('a logical wire landing in a strip keeps the MCU out of it', () => {
  const bb = board();
  const ref = freeSeatHole(bb, footprint, { extraHoles: ['c2'] });
  assert.notEqual(ref, 'e1');
  const strips = new Set(Object.values(computeLeadMap(footprint, ref)).map(hole => bb.stripOf(hole)));
  assert.ok(!strips.has(bb.stripOf('c2')));
});

test('a board without a free stretch leaves the MCU floating', () => {
  const jumpers = Array.from({ length: 63 }, (_, i) => ({ ref: `bbw:bb1:j${i}`, boardId: 'bb1', a: `a${i + 1}`, b: `t+${i + 1}`, color: 'red' }));
  assert.equal(freeSeatHole(board([], jumpers), footprint), null);
});
