import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerSidecar } from '../src/model/parts-registry.js';
import { autoSeatCircuit, floatCircuit } from '../src/model/seat-circuit.js';
import { Circuit } from '../src/model/circuit.js';

for (const f of readdirSync(new URL('../src/parts-data/', import.meta.url))) {
  if (!f.endsWith('.json')) continue;
  try { const sc = JSON.parse(readFileSync(new URL(`../src/parts-data/${f}`, import.meta.url), 'utf8')); if (sc.kind) registerSidecar(sc); } catch { /* skip */ }
}

const floating = () => ({
  vcc: 5,
  parts: [
    { id: 'v1', kind: 'vcc', params: {}, terminals: ['vcc'], x: 0, y: 0, rotation: 0 },
    { id: 'g1', kind: 'gnd', params: {}, terminals: ['gnd'], x: 0, y: 0, rotation: 0 },
    { id: 'r1', kind: 'resistor', params: { ohms: 330 }, terminals: ['a', 'b'], x: 100, y: 100, rotation: 0 },
    { id: 'd1', kind: 'led', params: { vf: 2 }, terminals: ['anode', 'cathode'], x: 200, y: 100, rotation: 0 },
  ],
  wires: [
    { from: 'v1', fromTerminal: 'vcc', to: 'r1', toTerminal: 'a' },
    { from: 'r1', fromTerminal: 'b', to: 'd1', toTerminal: 'anode' },
    { from: 'd1', fromTerminal: 'cathode', to: 'g1', toTerminal: 'gnd' },
  ],
});

test('auto-seat puts a floating circuit on a breadboard without changing what it does', () => {
  const data = floating();
  const r = autoSeatCircuit(data);
  assert.ok(r.circuit, r.skip);
  assert.equal(data.parts.length, 4, 'the input is not mutated');
  assert.ok(r.circuit.parts.some(p => p.kind === 'breadboard'), 'a breadboard was added');
  assert.ok(r.circuit.parts.find(p => p.id === 'r1').seat, 'the resistor is seated');
  const volts = (c) => {
    const circuit = Circuit.fromJSON(c);
    assert.equal(circuit.netlistError, null);
    circuit.board.advanceTo(1_000_000n);
    const net = circuit.resolvedNets.find(n => n.terminals.some(t => t.part === 'd1' && t.terminal === 'anode'));
    return circuit.board.nodeVoltage(net.id);
  };
  assert.ok(Math.abs(volts(data) - volts(r.circuit)) < 1e-6, 'same LED voltage seated and floating');
});

test('auto-seat leaves a circuit that already has a breadboard alone', () => {
  const r = autoSeatCircuit(autoSeatCircuit(floating()).circuit);
  assert.ok(['already-seated', 'has-board'].includes(r.skip) && !r.circuit, r.skip);
});


test('removing a breadboard preserves the nets provided by its strips and jumpers', () => {
  const original = Circuit.fromJSON(floating());
  const seated = Circuit.fromJSON(autoSeatCircuit(floating()).circuit);
  const flat = Circuit.fromJSON(floatCircuit(seated.toJSON(), seated.board.nets));
  const connected = circuit => circuit.board.nets.map(net => net.terminals
    .filter(pin => ['v1', 'g1', 'r1', 'd1'].includes(pin.part))
    .map(pin => `${pin.part}:${pin.terminal}`).sort().join(','))
    .filter(net => net.includes(',')).sort();
  assert.ok(seated.parts.some(part => part.seat));
  assert.ok(flat.parts.every(part => !part.seat && part.kind !== 'breadboard'));
  assert.deepEqual(connected(flat), connected(original));
});
