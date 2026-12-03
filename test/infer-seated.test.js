// Seated inference: code declarations arrive as a REAL breadboard build,
// electrically proven — drive the declared pin and the LED responds.
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Circuit, resetIds } from '../src/model/circuit.js';
import { buildSeatedFromDeclarations } from '../src/model/infer-seated.js';

test('OUTPUT ACTIVE LOW: derived board lights when the pin sinks', () => {
  resetIds();
  const c = new Circuit(5.0);
  buildSeatedFromDeclarations(c, {
    pins: [{ name: 'led1', port: 1, bit: 0, direction: 'output', activeLow: true }],
  });
  const led = c.parts.find(p => p.kind === 'led');
  assert.ok(led.seat, 'LED is seated');
  // Pin idle HIGH (active-low off): dark.
  c.board.setPin('P1.0', 'quasi', true);
  c.board.advanceTo(25_000_000n);
  assert.ok(c.board.ledBrightness(led.id) < 0.02, 'off state dark');
  // Pin LOW: the sink path conducts: 5V rail → 1k → LED → pin.
  c.board.setPin('P1.0', 'quasi', false);
  c.board.advanceTo(50_000_000n);
  const lit = c.board.ledBrightness(led.id);
  assert.ok(lit > 0.10, `sinking pin lights the LED: ${lit}`);
});

test('ANALOG: pot wiper reaches the pin; INPUT: button pulls the pin low', () => {
  resetIds();
  const c = new Circuit(5.0);
  buildSeatedFromDeclarations(c, {
    pins: [
      { name: 'pot', port: 1, bit: 3, direction: 'analog' },
      { name: 'btn', port: 3, bit: 2, direction: 'input' },
    ],
  });
  const pot = c.parts.find(p => p.kind === 'potentiometer');
  c.board.setPin('P1.3', 'input', false);
  c.board.setControl(pot.id, 0.5);
  c.board.advanceTo(25_000_000n);
  const v = c.board.readAnalog('P1.3');
  assert.ok(Math.abs(v - 2.5) < 0.3, `wiper at midpoint reads ~2.5 V: ${v}`);

  const btn = c.parts.find(p => p.kind === 'button');
  c.board.setPin('P3.2', 'quasi', true); // quasi high = weak pull-up
  c.board.advanceTo(50_000_000n);
  assert.equal(c.board.readPin('P3.2'), 1, 'released: pull-up holds HIGH');
  c.board.setControl(btn.id, 1);
  c.board.advanceTo(75_000_000n);
  assert.equal(c.board.readPin('P3.2'), 0, 'pressed: pulled LOW');
});

test('derived build round-trips through save/load still conducting', () => {
  resetIds();
  const c = new Circuit(5.0);
  buildSeatedFromDeclarations(c, {
    pins: [{ name: 'led1', port: 1, bit: 0, direction: 'output', activeLow: true }],
  });
  const r = Circuit.fromJSON(JSON.parse(JSON.stringify(c.toJSON())));
  r.board.setPin('P1.0', 'quasi', false);
  r.board.advanceTo(25_000_000n);
  const led = r.parts.find(p => p.kind === 'led');
  assert.ok(r.board.ledBrightness(led.id) > 0.10, 'restored derived board conducts');
});

for (const [device, pins, supply, seated] of [
  ['atmega328p', ['D13', 'D12', 'D11'], 5, true],
  ['esp8266', ['GP2', 'GP4', 'GP5'], 3.3, false],
]) {
  test(`${device} connects named GPIOs through the correct supply and survives save and load`, () => {
    const circuit = new Circuit(device === 'esp8266' ? 5 : 3.3);
    buildSeatedFromDeclarations(circuit, { device, pins: pins.map((where, index) =>
      ({ name: `led${index + 1}`, where, direction: 'output' })) });
    const restored = Circuit.fromJSON(JSON.parse(JSON.stringify(circuit.toJSON())));
    for (const candidate of [circuit, restored]) {
      assert.equal(candidate.netlistError, null);
      assert.equal(candidate.board.getVcc(), supply);
      const devicePart = candidate.parts.find(part => part.kind === 'mcu');
      assert.equal(devicePart.params.device, device);
      assert.equal(Boolean(devicePart.seat), seated);
      assert.ok(!devicePart.terminals.includes('Pundefined.undefined'));
      const leds = candidate.parts.filter(part => part.kind === 'led');
      assert.equal(leds.length, pins.length);
      assert.ok(leds.every(part => part.seat));
      if (seated) {
        assert.equal(Object.keys(devicePart.seat.leadMap).length, 28);
        assert.equal(devicePart.seat.leadMap.d13, 'e10');
        for (const power of ['vcc', 'avcc', 'gnd', 'gnd2']) {
          const net = candidate.resolvedNets.find(net => net.terminals.some(end =>
            end.part === devicePart.id && end.terminal === power));
          assert.ok(net?.terminals.some(end => end.terminal === (/^gnd/.test(power) ? 'neg' : 'pos')), power);
        }
      }
      for (let index = 0; index < pins.length; index++) {
        for (let pin = 0; pin < pins.length; pin++) candidate.board.setPin(pins[pin], 'pushpull', index === pin);
        const lit = leds.map(part => Math.abs(candidate.board.branchCurrent(part.id, 'anode')) > 0.001);
        assert.deepEqual(lit, pins.map((_, pin) => pin === index));
      }
      for (const pin of pins) candidate.board.setPin(pin, 'pushpull', false);
      assert.ok(leds.every(part => Math.abs(candidate.board.branchCurrent(part.id, 'anode')) < 0.00005));
    }
  });
}
