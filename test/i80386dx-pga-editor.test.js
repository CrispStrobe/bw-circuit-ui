import './_setup.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Circuit} from '../src/model/circuit.js';
import {FOOTPRINTS} from '../src/model/footprints.js';
import {getSidecar} from '../src/model/parts-registry.js';
import {ART_FACE_KINDS} from '../src/model/part-art.js';
import {moduleTerminalLayout} from '../src/model/module-layout.js';
import {partBounds} from '../src/interaction/hittest.js';
import {extractMachine, machineBootDetail} from '../src/model/machine-extract.js';

const KIND = 'i80386dx_pga';

test('the 386DX part uses the Intel top-side orientation and 124 unique wireable positions', () => {
    const sc = getSidecar(KIND);
    assert.ok(ART_FACE_KINDS.includes(KIND));
    assert.equal(sc.terminals.length, 124);
    assert.equal(new Set(sc.terminals.map(pin => pin.name)).size, 124);
    assert.equal(new Set(sc.terminals.map(pin => `${pin.x},${pin.y}`)).size, 124);
    const pins = new Map(sc.terminals.map(pin => [pin.name, pin]));
    assert.deepEqual(pins.get('P1'), {name: 'P1', x: 30, y: 30, signal: 'a30', label: 'A30'});
    assert.deepEqual(pins.get('A1'), {name: 'A1', x: 342, y: 30, signal: 'vcc', label: 'VCC'});
    assert.equal(pins.get('C9').signal, 'reset');
    assert.equal(pins.get('G13').label, 'READY#');
    assert.equal(pins.get('H12').signal, 'd0');
    assert.equal(sc.terminals.filter(pin => pin.signal === 'vcc').length, 20);
    assert.equal(sc.terminals.filter(pin => pin.signal === 'vss').length, 21);

    const svg = readFileSync(new URL('../src/parts-data/i80386dx_pga.svg', import.meta.url), 'utf8');
    assert.ok(svg.includes(`viewBox="0 0 ${sc.w} ${sc.h}"`));
    for (const {name, x, y, label} of sc.terminals) {
        assert.ok(svg.includes(`<title>${name} · ${label}</title><circle cx="${x}" cy="${y}"`), name);
    }
    for (const nc of ['A4', 'B4', 'B6', 'B12', 'C6', 'C7', 'E13', 'F13']) {
        assert.equal(pins.has(nc), false);
        assert.ok(svg.includes(`<title>${nc} · NC</title>`));
    }
});

test('wire endpoints and placement bounds follow the package face without DIP seating', () => {
    const sc = getSidecar(KIND);
    const {offsets, source} = moduleTerminalLayout(sc);
    assert.equal(source, 'sidecar');
    assert.deepEqual(offsets.A1, {dx: 156, dy: -156});
    assert.deepEqual(offsets.P1, {dx: -156, dy: -156});
    assert.deepEqual(partBounds({kind: KIND, x: 200, y: 200}), {minX: 14, minY: 14, maxX: 386, maxY: 386});
    assert.equal(FOOTPRINTS[KIND], undefined);
});

test('the editor places and reloads PGA wiring without starting a phantom CPU or offering NC pins', () => {
    const circuit = new Circuit(5);
    const cpu = circuit.addPart(KIND, {}, 240, 240);
    const power = circuit.addPart('vcc', {}, 450, 80);
    const ground = circuit.addPart('gnd', {}, 450, 180);
    const load = circuit.addPart('resistor', {ohms: 10000}, 450, 400);

    assert.equal(cpu.terminals.length, 124);
    assert.ok(circuit.addWire(power.id, 'vcc', cpu.id, 'A1'));
    assert.ok(circuit.addWire(ground.id, 'gnd', cpu.id, 'A2'));
    assert.ok(circuit.addWire(cpu.id, 'H12', load.id, 'a'));
    assert.equal(circuit.addWire(power.id, 'vcc', cpu.id, 'A4'), null);
    assert.equal(circuit.netlistError, null);
    assert.equal(circuit.board.parts.find(part => part.id === cpu.id).kind, 'mcu');
    assert.equal(machineBootDetail(extractMachine(circuit)), null);

    const saved = structuredClone(circuit.toJSON());
    saved.parts.find(part => part.id === cpu.id).terminals.push('A4');
    saved.wires.push({
        id: 'legacy-nc', from: {part: power.id, terminal: 'vcc'}, to: {part: cpu.id, terminal: 'A4'}
    });
    const loaded = Circuit.fromJSON(saved);
    assert.equal(loaded.netlistError, null);
    assert.deepEqual(loaded.getPart(cpu.id).terminals, cpu.terminals);
    assert.deepEqual(loaded.wires.map(wire => [wire.from, wire.to]), circuit.wires.map(wire => [wire.from, wire.to]));
});
