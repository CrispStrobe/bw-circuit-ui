// Auto-seat: supply drops use the rail pair beside the pin, and flat parts
// follow the wiring so jumpers stay short (owner, 22-series-parallel).
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoSeatCircuit } from '../src/model/seat-circuit.js';
import { Circuit } from '../src/model/circuit.js';
import { wireEndpoint } from '../src/model/wire-endpoints.js';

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

test('reseating retains mixed-case header wires when the board omits its terminal list', () => {
    const data = {
        vcc: 5,
        parts: [part('mega', 'arduino_mega'), part('gnd', 'gnd'),
            part('led', 'led'), part('r', 'resistor', {ohms: 220})],
        wires: [
            wire('mega', 'D13', 'led', 'anode'),
            wire('led', 'cathode', 'r', 'a'),
            wire('r', 'b', 'gnd', 'gnd'),
            {from: {part: 'gnd', terminal: 'gnd'}, to: {part: 'mega', terminal: 'GND2'}}
        ]
    };
    const first = autoSeatCircuit(data).circuit;
    const reseated = autoSeatCircuit(first, {reseat: true}).circuit;
    for (const saved of [first, reseated]) {
        const ends = saved.wires.flatMap(w => ['from', 'to'].map(side => wireEndpoint(w, side)))
            .filter(end => end?.part === 'mega');
        assert.deepEqual(ends.map(end => end.terminal).sort(), ['d13', 'gnd2']);
        const model = Circuit.fromJSON(saved);
        assert.ok(!model.netlistError, model.netlistError);
        model.setPower(true);
        for (const high of [false, true, false]) {
            model.setPin('d13', 'pushpull', high);
            model.advanceTo(model.board.timeNs + 10_000_000n);
            assert.equal(model.board.ledBrightnessNow('led') > 0.02, high);
        }
    }
});
