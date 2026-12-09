// Auto-seat: supply drops use the rail pair beside the pin, and flat parts
// follow the wiring so jumpers stay short (owner, 22-series-parallel).
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoSeatCircuit } from '../src/model/seat-circuit.js';

const part = (id, kind, params = {}) => ({ id, kind, params, x: 0, y: 0 });
const wire = (from, fromTerminal, to, toTerminal) => ({ from, fromTerminal, to, toTerminal });
// Three branches: vcc → R → R → LED, vcc → R → LED, vcc → R → LED.
const bench = () => ({
    vcc: 5,
    parts: [part('vcc1', 'vcc'), part('gnd1', 'gnd'),
        part('r1', 'resistor', { ohms: 470 }), part('r2', 'resistor', { ohms: 470 }), part('led1', 'led'),
        part('r3', 'resistor', { ohms: 470 }), part('led2', 'led'),
        part('r4', 'resistor', { ohms: 470 }), part('led3', 'led')],
    wires: [wire('vcc1', 'vcc', 'r1', 'a'), wire('r1', 'b', 'r2', 'a'), wire('r2', 'b', 'led1', 'anode'),
        wire('led1', 'cathode', 'gnd1', 'gnd'), wire('vcc1', 'vcc', 'r3', 'a'), wire('r3', 'b', 'led2', 'anode'),
        wire('led2', 'cathode', 'gnd1', 'gnd'), wire('vcc1', 'vcc', 'r4', 'a'), wire('r4', 'b', 'led3', 'anode'),
        wire('led3', 'cathode', 'gnd1', 'gnd')],
});
const col = hole => Number(/(\d+)$/.exec(hole)[1]);

test('ground drops and the ground tap stay on the top rails beside row-a parts', () => {
    const { circuit } = autoSeatCircuit(bench());
    const drops = circuit.holeWires.filter(j => /^[tb][+-]/.test(j.b));
    assert.ok(drops.length >= 6);
    for (const j of drops) assert.match(j.b, /^t[+-]\d+$/, `${j.a} → ${j.b} crosses the board`);
    const taps = circuit.wires.filter(w => w.genPower).map(w => `${w.from}:${w.to.hole}`).sort();
    assert.deepEqual(taps, ['gnd1:t-2', 'vcc1:t+2']);
});

test('flat parts follow the wiring, so every part-to-part jumper is a short hop', () => {
    const { circuit } = autoSeatCircuit(bench());
    const hops = circuit.holeWires.filter(j => /^[a-j]\d+$/.test(j.a) && /^[a-j]\d+$/.test(j.b));
    assert.equal(hops.length, 4);
    for (const j of hops) assert.ok(Math.abs(col(j.a) - col(j.b)) <= 2, `${j.a} → ${j.b}`);
});
