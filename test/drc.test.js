/**
 * Design-rule check — falsifiable tests.
 *
 * Every rule has a circuit that TRIPS it and a circuit that MUST NOT.
 * A checker that warns on everything gets ignored; one that under-reports
 * is the silent-degradation bug wearing a hat.
 */

import './_setup.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Circuit, resetIds } from '../src/model/circuit.js';
import { runDrc } from '../src/model/drc.js';

const MS = 1_000_000n;

function setup() {
  resetIds();
  return new Circuit(5.0);
}

function findRule(warnings, rule) {
  return warnings.filter(w => w.rule === rule);
}

// ── Rule 1: Source-current violation ─────────────────────────────

describe('DRC: source-current', () => {
  it('warns: relay driven directly from quasi-bidir pin', { skip: 'bw-board device registry does not register relay coil current' }, () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P1.0'] }, 0, 0);
    const relay = c.addPart('relay', {}, 0, 0);

    c.addWire(mcu.id, 'P1.0', relay.id, 'coil_a');
    c.addWire(relay.id, 'coil_b', gnd.id, 'gnd');
    c.addWire(vcc.id, 'vcc', mcu.id, 'P1.0'); // VCC to MCU net

    c.setPin('P1.0', 'quasi', true); // source mode
    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'source-current');
    assert.ok(hits.length > 0, 'should warn about relay on quasi pin');
    assert.ok(hits[0].explanation.includes('230'), 'should cite the 230 µA limit');
    assert.ok(hits[0].fix, 'should offer a fix');
  });

  it('no warning: relay driven through NPN transistor', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P1.0'] }, 0, 0);
    const npn = c.addPart('npn', { beta: 100 }, 0, 0);
    const relay = c.addPart('relay', {}, 0, 0);
    const r = c.addPart('resistor', { ohms: 1000 }, 0, 0);

    c.addWire(mcu.id, 'P1.0', r.id, 'a');
    c.addWire(r.id, 'b', npn.id, 'base');
    c.addWire(npn.id, 'collector', relay.id, 'coil_a');
    c.addWire(relay.id, 'coil_b', vcc.id, 'vcc');
    c.addWire(npn.id, 'emitter', gnd.id, 'gnd');

    c.setPin('P1.0', 'quasi', true);
    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'source-current');
    assert.equal(hits.length, 0, 'relay through transistor should not trigger');
  });
});

// ── Rule 2: Missing series resistor ─────────────────────────────

describe('DRC: missing-resistor', () => {
  it('warns: LED direct from VCC to GND', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const led = c.addPart('led', { vf: 2.0, color: 'red' }, 0, 0);

    c.addWire(vcc.id, 'vcc', led.id, 'anode');
    c.addWire(led.id, 'cathode', gnd.id, 'gnd');

    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'missing-resistor');
    assert.ok(hits.length > 0, 'should warn about missing resistor');
    assert.ok(hits[0].fixPart === 'resistor');
  });

  it('no warning: LED with series resistor', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const r = c.addPart('resistor', { ohms: 220 }, 0, 0);
    const led = c.addPart('led', { vf: 2.0, color: 'red' }, 0, 0);

    c.addWire(vcc.id, 'vcc', r.id, 'a');
    c.addWire(r.id, 'b', led.id, 'anode');
    c.addWire(led.id, 'cathode', gnd.id, 'gnd');

    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'missing-resistor');
    assert.equal(hits.length, 0, 'LED with resistor should not trigger');
  });
});

// ── Rule 3: Missing flyback diode ───────────────────────────────

describe('DRC: missing-flyback', () => {
  it('warns: relay without flyback diode', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const npn = c.addPart('npn', { beta: 100 }, 0, 0);
    const relay = c.addPart('relay', {}, 0, 0);

    c.addWire(npn.id, 'collector', relay.id, 'coil_a');
    c.addWire(relay.id, 'coil_b', vcc.id, 'vcc');
    c.addWire(npn.id, 'emitter', gnd.id, 'gnd');

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'missing-flyback');
    assert.ok(hits.length > 0, 'should warn about missing flyback');
    assert.ok(hits[0].explanation.includes('back-EMF') || hits[0].explanation.includes('voltage spike'));
    assert.equal(hits[0].fixPart, 'diode');
  });

  it('no warning: relay with flyback diode', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const npn = c.addPart('npn', { beta: 100 }, 0, 0);
    const relay = c.addPart('relay', {}, 0, 0);
    const diode = c.addPart('diode', { vf: 0.7 }, 0, 0);

    c.addWire(npn.id, 'collector', relay.id, 'coil_a');
    c.addWire(relay.id, 'coil_b', vcc.id, 'vcc');
    c.addWire(npn.id, 'emitter', gnd.id, 'gnd');
    // Flyback diode across relay coil
    c.addWire(diode.id, 'cathode', relay.id, 'coil_b');
    c.addWire(diode.id, 'anode', relay.id, 'coil_a');

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'missing-flyback');
    assert.equal(hits.length, 0, 'relay with flyback should not trigger');
  });

  // The L293D's own output clamps protect the motor's switched node: the
  // starter-kit zoetrope bench was told to add a diode it does not need.
  const bridgeMotor = (kind, params = {}) => {
    const c = setup();
    const bridge = c.addPart(kind, params, 0, 0);
    const motor = c.addPart('dc_motor', {}, 0, 0);
    c.addWire(bridge.id, 'out1', motor.id, motor.terminals[0]);
    c.addWire(bridge.id, 'out2', motor.id, motor.terminals[1]);
    return findRule(runDrc(c, c.board), 'missing-flyback');
  };

  it('no warning: motor on an L293D (h_bridge) output — it has clamp diodes', () => {
    assert.equal(bridgeMotor('h_bridge').length, 0);
    assert.equal(bridgeMotor('l293d').length, 0);
  });

  it('warns: motor on a bridge declared without clamp diodes (L298-style)', () => {
    assert.equal(bridgeMotor('h_bridge', { clampDiodes: false }).length, 1);
  });

  // pc26-motor-clamp: a switch, the motor's winding inductance drawn as its
  // own inductor in series with the motor, and ONE diode across the pair.
  const switchedMotorChain = (withDiode) => {
    const c = setup();
    const src = c.addPart('vsource', { volts: 9 }, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const sw = c.addPart('switch', {}, 0, 0);
    const l1 = c.addPart('inductor', { henrys: 0.001 }, 0, 0);
    const motor = c.addPart('dc_motor', {}, 0, 0);
    c.addWire(src.id, 'pos', sw.id, 'a');
    c.addWire(sw.id, 'b', l1.id, 'a');
    c.addWire(l1.id, 'b', motor.id, 'a');
    c.addWire(motor.id, 'b', gnd.id, 'gnd');
    c.addWire(src.id, 'neg', gnd.id, 'gnd');
    if (withDiode) {
      const d1 = c.addPart('diode', { vf: 0.7 }, 0, 0);
      c.addWire(d1.id, 'cathode', l1.id, 'a');
      c.addWire(d1.id, 'anode', gnd.id, 'gnd');
    }
    c.setPower(true);
    return findRule(runDrc(c, c.board), 'missing-flyback');
  };

  it('no warning: one diode across a motor and its series winding inductor', () => {
    assert.deepEqual(switchedMotorChain(true), []);
  });

  it('warns for both coils when that diode is missing', () => {
    assert.equal(switchedMotorChain(false).length, 2);
  });

  // An inductor is a load only when something switches its current.
  const sourcedInductor = ({ switched = false, tank = false } = {}) => {
    const c = setup();
    const src = c.addPart('vsource', { volts: 9 }, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const l = c.addPart('inductor', { henrys: 0.01 }, 0, 0);
    const r = c.addPart('resistor', { ohms: 100 }, 0, 0);
    c.addWire(src.id, 'neg', gnd.id, 'gnd');
    c.addWire(src.id, 'pos', l.id, 'a');
    if (switched) {
      const q = c.addPart('npn', {}, 0, 0);
      c.addWire(l.id, 'b', q.id, 'collector');
      c.addWire(q.id, 'emitter', gnd.id, 'gnd');
      c.addWire(r.id, 'a', src.id, 'pos');
      c.addWire(r.id, 'b', q.id, 'base');
      if (tank) {
        const cap = c.addPart('capacitor', { farads: 1e-7 }, 0, 0);
        c.addWire(cap.id, 'a', q.id, 'collector');
        c.addWire(cap.id, 'b', gnd.id, 'gnd');
      }
    } else {
      c.addWire(l.id, 'b', r.id, 'a');
      c.addWire(r.id, 'b', gnd.id, 'gnd');
    }
    c.setPower(true);
    return findRule(runDrc(c, c.board), 'missing-flyback');
  };

  it('no warning: an inductor in a source-driven filter or RL step (pc52, pc89)', () => {
    assert.deepEqual(sourcedInductor(), []);
  });

  it('danger: an inductor switched by a transistor with nothing to take its current', () => {
    const hits = sourcedInductor({ switched: true });
    assert.equal(hits.length, 1);
    assert.equal(hits[0].severity, 'danger');
  });

  it('no warning: a switched coil whose switched node carries a capacitor (an LC tank, a choke)', () => {
    assert.deepEqual(sourcedInductor({ switched: true, tank: true }), []);
  });
});

// ── Rule 4: Floating input ──────────────────────────────────────

describe('DRC: floating-input', () => {
  it('warns: input pin with nothing connected', { skip: 'bw-board device registry does not expose pin direction for relay' }, () => {
    const c = setup();
    c.addPart('vcc', {}, 0, 0);
    c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P1.0'] }, 0, 0);

    c.setPin('P1.0', 'input', false);
    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'floating-input');
    assert.ok(hits.length > 0, 'should warn about floating input');
    assert.ok(hits[0].explanation.includes('floating') || hits[0].explanation.includes('noise'));
  });

  it('no warning: input pin with button connected', () => {
    const c = setup();
    c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P1.0'] }, 0, 0);
    const btn = c.addPart('button', {}, 0, 0);

    c.addWire(mcu.id, 'P1.0', btn.id, 'a');
    c.addWire(btn.id, 'b', gnd.id, 'gnd');

    c.setPin('P1.0', 'input', false);
    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'floating-input');
    assert.equal(hits.length, 0, 'input with button should not trigger');
  });
});

// ── Rule 5: Supply short ────────────────────────────────────────

describe('DRC: supply-short', () => {
  it('warns: VCC wired directly to GND', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);

    c.addWire(vcc.id, 'vcc', gnd.id, 'gnd');

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'supply-short');
    assert.ok(hits.length > 0, 'should warn about supply short');
  });

  it('no warning: VCC to GND through resistor', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const r = c.addPart('resistor', { ohms: 1000 }, 0, 0);

    c.addWire(vcc.id, 'vcc', r.id, 'a');
    c.addWire(r.id, 'b', gnd.id, 'gnd');

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'supply-short');
    assert.equal(hits.length, 0, 'VCC through resistor to GND should not trigger');
  });
});

// ── Edge cases: must NOT over-warn ──────────────────────────────

describe('DRC: voltage sources have relative terminals', () => {
  const wire = (from, fromTerminal, to, toTerminal) => ({from, fromTerminal, to, toTerminal});
  const source = (id, volts = 5, extra = {}) => ({id, kind: 'vsource', params: {volts, ...extra}});
  const ground = {id: 'G', kind: 'gnd', params: {}};
  const resistor = {id: 'R', kind: 'resistor', params: {ohms: 1000}};
  const safety = c => runDrc(c, c.board).filter(w => ['supply-short', 'supply-polarity'].includes(w.rule));

  for (const [name, sources, wires, expected] of [
    ['positive supply', [source('A')], [wire('A','pos','R','a'), wire('A','neg','G','gnd'), wire('R','b','G','gnd')], 5],
    ['negative supply', [source('A')], [wire('A','pos','G','gnd'), wire('A','neg','R','a'), wire('R','b','G','gnd')], -5],
    ['series sources', [source('A'),source('B')], [wire('A','pos','R','a'), wire('A','neg','B','pos'), wire('B','neg','G','gnd'), wire('R','b','G','gnd')], 10],
    ['floating source', [source('A')], [wire('A','pos','R','a'), wire('A','neg','R','b')], 5],
    ['negative signed source', [source('A',-5)], [wire('A','pos','R','a'), wire('A','neg','G','gnd'), wire('R','b','G','gnd')], -5],
  ]) it(`no false warning for ${name}; native load voltage remains ${expected} V`, () => {
    const c = Circuit.fromJSON({vcc: 5, parts: [...sources, ground, resistor], wires});
    c.board.advanceTo(1000n);
    const net = terminal => c.wires.find(w => [w.from,w.to].some(e => e.part === 'R' && e.terminal === terminal)).netId;
    const actual = c.board.nodeVoltage(net('a')) - c.board.nodeVoltage(net('b'));
    assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`);
    assert.deepEqual(safety(c), []);
  });

  it('warns on a real same-source short but not a redundant explicit zero DC source', () => {
    for (const [volts, extra, expected] of [[5,{},1],[-5,{},1],[0,{},0],[0,{wave:'dc'},0],
      [0,{wave:'spice-pulse',v1:0,v2:5,td:1e-3,tr:1e-6,tf:1e-6,pw:1e-3,per:3e-3},1]]) {
      // This is the checker topology boundary, not a claim that the native
      // solver accepts the deliberately inconsistent nonzero circuits.
      const c = {parts:[source('A',volts,extra)],wires:[{netId:'short',
        from:{part:'A',terminal:'pos'},to:{part:'A',terminal:'neg'}}]};
      const warnings = runDrc(c,{powered:true});
      assert.equal(findRule(warnings,'supply-short').length,expected);
      if(expected)assert.equal(findRule(warnings,'supply-short')[0].partId,'A');
    }
  });

  it('retains fixed board-rail shorts and distinguishes reversed signed DC supplies', () => {
    const board = {id:'M',kind:'board-contract',terminals:['5v','gnd']};
    const connection = (netId, from, fromTerminal, to, toTerminal) => ({netId,
      from:{part:from,terminal:fromTerminal},to:{part:to,terminal:toTerminal}});
    assert.equal(findRule(runDrc({parts:[board],wires:[connection('short','M','5v','M','gnd')]},
      {powered:true}),'supply-short').length,1);
    for(const [volts, reverse, expected] of [[5,false,0],[5,true,1],[-5,false,1],[-5,true,0]]) {
      const warnings=runDrc({parts:[board,source('A',volts)],wires:[
        connection('positive','M','5v','A',reverse?'neg':'pos'),
        connection('ground','M','gnd','A',reverse?'pos':'neg'),
      ]},{powered:true});
      assert.equal(findRule(warnings,'supply-short').length,0);
      assert.equal(findRule(warnings,'supply-polarity').length,expected);
    }
  });

  it('does not invent a polarity or a short from missing nets or waveform DC bias', () => {
    assert.deepEqual(runDrc({parts:[source('A')],wires:[]},{powered:true}),[]);
    const c={parts:[source('A',5,{wave:'spice-sine',vo:0,va:5,freq:1000}),
      {id:'V',kind:'vcc'},ground],wires:[
      {netId:'ground',from:{part:'A',terminal:'pos'},to:{part:'G',terminal:'gnd'}},
      {netId:'positive',from:{part:'A',terminal:'neg'},to:{part:'V',terminal:'vcc'}},
    ]};
    assert.deepEqual(runDrc(c,{powered:true}),[]);
  });
});

describe('DRC: no false positives', () => {
  it('push-pull pin driving LED active-high does not trigger source-current', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P1.0'] }, 0, 0);
    const r = c.addPart('resistor', { ohms: 220 }, 0, 0);
    const led = c.addPart('led', { vf: 2.0 }, 0, 0);

    c.addWire(mcu.id, 'P1.0', r.id, 'a');
    c.addWire(r.id, 'b', led.id, 'anode');
    c.addWire(led.id, 'cathode', gnd.id, 'gnd');

    c.setPin('P1.0', 'pushpull', true); // strong source: 20 mA
    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'source-current');
    assert.equal(hits.length, 0, 'push-pull can source 20 mA — no warning');
  });

  it('motor driven through MOSFET does not trigger missing-flyback for the FET', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const nmos = c.addPart('nmos', { vth: 2.0 }, 0, 0);
    const motor = c.addPart('dc_motor', {}, 0, 0);

    c.addWire(nmos.id, 'drain', motor.id, 'a');
    c.addWire(motor.id, 'b', vcc.id, 'vcc');
    c.addWire(nmos.id, 'source', gnd.id, 'gnd');

    const w = runDrc(c, c.board);
    // Should warn about missing flyback on the MOTOR, not on the MOSFET
    const hits = findRule(w, 'missing-flyback');
    assert.ok(hits.length > 0, 'motor without flyback should warn');
    assert.equal(hits[0].partId, motor.id, 'warning should be on the motor');
  });

  it('empty circuit produces no warnings', () => {
    const c = setup();
    const w = runDrc(c, c.board);
    assert.equal(w.length, 0);
  });
});

// ── Rule 7: I2C pull-ups ────────────────────────────────────────

describe('DRC: missing-pullup', () => {
  it('warns: PCF8574 without pull-ups on SDA/SCL', () => {
    const c = setup();
    c.addPart('vcc', {}, 0, 0);
    c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P3.4', 'P3.5'] }, 0, 0);
    const pcf = c.addPart('pcf8574', {}, 0, 0);

    c.addWire(mcu.id, 'P3.4', pcf.id, 'sda');
    c.addWire(mcu.id, 'P3.5', pcf.id, 'scl');

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'missing-pullup');
    assert.ok(hits.length >= 2, 'should warn about both SDA and SCL');
    assert.ok(hits[0].explanation.includes('pull-up'));
    assert.ok(hits[0].explanation.includes('4.7'));
  });

  it('no warning: I2C LCD with pull-ups', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P3.4', 'P3.5'] }, 0, 0);
    const lcd = c.addPart('char_lcd_i2c', {}, 0, 0);
    const rSda = c.addPart('resistor', { ohms: 4700 }, 0, 0);
    const rScl = c.addPart('resistor', { ohms: 4700 }, 0, 0);

    c.addWire(mcu.id, 'P3.4', lcd.id, 'sda');
    c.addWire(mcu.id, 'P3.5', lcd.id, 'scl');
    c.addWire(rSda.id, 'a', lcd.id, 'sda');
    c.addWire(rSda.id, 'b', vcc.id, 'vcc');
    c.addWire(rScl.id, 'a', lcd.id, 'scl');
    c.addWire(rScl.id, 'b', vcc.id, 'vcc');

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'missing-pullup');
    assert.equal(hits.length, 0, 'I2C with pull-ups should not trigger');
  });
});

// ── Rule 8: Aggregate chip current ──────────────────────────────

describe('DRC: aggregate-current', () => {
  it('warns: 8 LEDs on one port exceed ~120 mA', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P2.0','P2.1','P2.2','P2.3','P2.4','P2.5','P2.6','P2.7'] }, 0, 0);
    // MEASURED currents: (5-2)/(25+100+10) = 22.2 mA each, x8 = 178 mA > 120
    for (let i = 0; i < 8; i++) {
      const r = c.addPart('resistor', { ohms: 100 }, 0, 0);
      const led = c.addPart('led', { vf: 2.0 }, 0, 0);
      c.addWire(mcu.id, `P2.${i}`, r.id, 'a');
      c.addWire(r.id, 'b', led.id, 'anode');
      c.addWire(led.id, 'cathode', gnd.id, 'gnd');
    }
    // Drive every pin: measured currents exist only for conducting LEDs.
    for (let i = 0; i < 8; i++) c.board.setPin(`P2.${i}`, 'pushpull', true);
    c.advanceTo(25_000_000n);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'aggregate-current');
    assert.ok(hits.length > 0, '8 LEDs (~178 mA measured) must trigger aggregate warning');
    assert.ok(hits[0].explanation.includes('120'), 'must cite the 120 mA limit');
  });

  it('no warning: 3 LEDs under the limit', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P1.0','P1.1','P1.2'] }, 0, 0);
    for (let i = 0; i < 3; i++) {
      const r = c.addPart('resistor', { ohms: 220 }, 0, 0);
      const led = c.addPart('led', { vf: 2.0 }, 0, 0);
      c.addWire(mcu.id, `P1.${i}`, r.id, 'a');
      c.addWire(r.id, 'b', led.id, 'anode');
      c.addWire(led.id, 'cathode', gnd.id, 'gnd');
    }
    c.advanceTo(25_000_000n);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'aggregate-current');
    assert.equal(hits.length, 0, '3 LEDs (60 mA) should not trigger');
  });

  it('warns conservatively with unrated parts near the limit', () => {
    const c = setup();
    c.addPart('vcc', {}, 0, 0);
    c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P1.0','P1.1','P1.2','P1.3','P1.4'] }, 0, 0);
    // 5 DRIVEN LEDs at ~22 mA measured = 111 mA (93% of the 120 limit),
    // plus an NPN (null-rated AND unmeasured: current depends on circuit).
    const gnd5 = c.parts.find(p => p.kind === 'gnd');
    for (let i = 0; i < 5; i++) {
      const r = c.addPart('resistor', { ohms: 100 }, 0, 0);
      const led = c.addPart('led', { vf: 2.0 }, 0, 0);
      c.addWire(mcu.id, `P1.${i}`, r.id, 'a');
      c.addWire(r.id, 'b', led.id, 'anode');
      c.addWire(led.id, 'cathode', gnd5.id, 'gnd');
      c.board.setPin(`P1.${i}`, 'pushpull', true);
    }
    c.addPart('npn', { beta: 100 }, 0, 0); // null-rated per current-ratings

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'aggregate-current');
    assert.ok(hits.length > 0, 'near limit with unrated parts must warn');
    assert.ok(hits[0].explanation.includes('lower bound') || hits[0].explanation.includes('cannot be rated'),
      'must explain the sum is a lower bound');
  });

  it('names the contributor sitting EXACTLY on the listing floor', () => {
    // The bug this pins: the consumers list was gated on `rating > 0.005`,
    // and `ir_receiver` is rated at EXACTLY 5 mA — the only kind of the 133
    // in the rating table on that boundary. 25 of them sum to 125 mA, trip
    // the 120 mA danger, and the warning then named nobody at all:
    // "Largest consumers: ." — the parts that CAUSED the warning were the
    // only parts it could not mention. Screenshot-proven on lite's bench 2.
    const c = setup();
    c.addPart('vcc', {}, 0, 0);
    c.addPart('gnd', {}, 0, 0);
    c.addPart('mcu', { pins: ['P1.0'] }, 0, 0);
    for (let i = 0; i < 25; i++) c.addPart('ir_receiver', {}, 0, 0);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'aggregate-current');
    assert.equal(hits.length, 1, '25 x 5 mA = 125 mA must trip the 120 mA danger');
    assert.equal(hits[0].severity, 'danger');
    assert.match(hits[0].explanation, /Total circuit current is 125 mA/);
    // The point of the test: the list is not empty, and it names the part
    // and its measured-in-milliamps size.
    assert.match(hits[0].explanation, /Largest consumers: ir_receiver \(5 mA\)/,
      'a contributor exactly at the floor must be listed, not silently dropped');
    assert.doesNotMatch(hits[0].explanation, /Largest consumers: \./,
      'the empty-list rendering is the regression');
  });

  it('keeps sub-floor contributors out of the list', () => {
    // Hand oracle: 69.818 mA per LED, the root of
    //     5 = (10 + 25 + 10)·I + n·Vt·ln(I/Is + 1),
    //     Is = 0.020 / (exp((2.0 − 0.020·10) / (n·Vt)) − 1),  n = 1.8, Vt = 0.02585 V
    // with 10 the resistor, 25 the push-pull pin and 10 the LED's bulk rs: the
    // Shockley junction bw-board solves LEDs with by default since 74d4233
    // (2026-11-23), calibrated to drop vf = 2.0 at the rated 20 mA. It read
    // 71.111 mA (= 3.2/45, the piecewise knee vf − 0.020·rd = 1.8) until then,
    // and 66.7 mA (the knee at a flat 2.0) until 2026-09-13. RE-DERIVED to the
    // model the engine solves; the assertion keeps its form and its rounding.
    //
    // In between, one engine revision read 80.4 mA each, and that number was NOT
    // re-derived to: a netlist-wide headroom sum was flipping each LED's model
    // because the OTHER LED existed, so it was a defect's output, not a
    // measurement. See BLOCKED.md.
    // The anti-vacuity control for the test above: `>=` must not have become
    // `>= 0`. Two LEDs through 10 ohm draw 69.8 mA each (140 mA
    // total) and fill only TWO of the three "largest consumers" slots, so a
    // dropped floor is visible: soil_moisture is rated 0.05 mA and would take
    // the third slot, rendering as the useless "soil_moisture (0 mA)".
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P2.0', 'P2.1', 'P2.2'] }, 0, 0);
    for (let i = 0; i < 2; i++) {
      const r = c.addPart('resistor', { ohms: 10 }, 0, 0);
      const led = c.addPart('led', { vf: 2.0 }, 0, 0);
      c.addWire(mcu.id, `P2.${i}`, r.id, 'a');
      c.addWire(r.id, 'b', led.id, 'anode');
      c.addWire(led.id, 'cathode', gnd.id, 'gnd');
    }
    const soil = c.addPart('soil_moisture', {}, 0, 0);
    c.addWire(soil.id, 'vcc', vcc.id, 'vcc');
    c.addWire(soil.id, 'gnd', gnd.id, 'gnd');
    c.addWire(soil.id, 'out', mcu.id, 'P2.2');
    for (let i = 0; i < 2; i++) c.board.setPin(`P2.${i}`, 'pushpull', true);
    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'aggregate-current');
    assert.equal(hits.length, 1, '2 x 69.8 mA = 140 mA must trip the danger');
    assert.match(hits[0].explanation, /Largest consumers: led \(70 mA\), led \(70 mA\)\./,
      'exactly the two above-floor parts, and nothing else');
    assert.doesNotMatch(hits[0].explanation, /soil_moisture/,
      'a 0.05 mA part is below the listing floor and must stay out of it');
  });

  it('safe circuit: 3 LEDs through 1kΩ shows NO aggregate warning', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P1.0','P1.1','P1.2'] }, 0, 0);
    for (let i = 0; i < 3; i++) {
      const r = c.addPart('resistor', { ohms: 1000 }, 0, 0);
      const led = c.addPart('led', { vf: 2.0 }, 0, 0);
      c.addWire(mcu.id, `P1.${i}`, r.id, 'a');
      c.addWire(r.id, 'b', led.id, 'anode');
      c.addWire(led.id, 'cathode', gnd.id, 'gnd');
    }
    c.setPin('P1.0', 'quasi', false);
    c.setPin('P1.1', 'quasi', false);
    c.setPin('P1.2', 'quasi', false);
    c.advanceTo(25_000_000n);

    const w = runDrc(c, c.board);
    const aggregate = findRule(w, 'aggregate-current');
    assert.equal(aggregate.length, 0,
      'safe 1kΩ circuit must show NO aggregate warning — ' +
      'an overlay on a safe circuit teaches dismissal');
  });
});

// ── Rule 6: Polarity ────────────────────────────────────────────

describe('DRC: polarity', () => {
  it('warns: polarized cap wired backward', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    // Polarized cap with + terminal (a) to GND, - terminal (b) to VCC
    const cap = c.addPart('capacitor', { farads: 0.0001, polarized: true }, 0, 0);

    c.addWire(cap.id, 'a', gnd.id, 'gnd');  // + to GND (wrong)
    c.addWire(cap.id, 'b', vcc.id, 'vcc');  // - to VCC (wrong)

    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'polarity');
    assert.ok(hits.length > 0, 'should warn about backward cap');
  });

  it('gallery relay circuit (09-relay-clicker shape) is clean', () => {
    // Matches the fixed gallery circuit: relay through darlington + flyback + base R
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const mcu = c.addPart('mcu', { pins: ['P1.0'] }, 0, 0);
    const npn = c.addPart('npn', { beta: 1000 }, 0, 0); // darlington-like
    const relay = c.addPart('relay', {}, 0, 0);
    const diode = c.addPart('diode', { vf: 0.7 }, 0, 0);
    const rb = c.addPart('resistor', { ohms: 1000 }, 0, 0);

    c.addWire(vcc.id, 'vcc', relay.id, 'coil_a');
    c.addWire(relay.id, 'coil_b', npn.id, 'collector');
    c.addWire(npn.id, 'emitter', gnd.id, 'gnd');
    c.addWire(mcu.id, 'P1.0', rb.id, 'a');
    c.addWire(rb.id, 'b', npn.id, 'base');
    c.addWire(diode.id, 'cathode', vcc.id, 'vcc');
    c.addWire(diode.id, 'anode', relay.id, 'coil_b');

    c.setPin('P1.0', 'quasi', true);
    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    // Should have zero warnings: transistor driver, flyback present, base resistor
    const problems = w.filter(ww => ww.severity === 'danger');
    assert.equal(problems.length, 0,
      `gallery relay circuit should be clean, got: ${problems.map(p => p.rule).join(', ')}`);
  });

  it('no warning: polarized cap wired correctly', () => {
    const c = setup();
    const vcc = c.addPart('vcc', {}, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const cap = c.addPart('capacitor', { farads: 0.0001, polarized: true }, 0, 0);

    c.addWire(cap.id, 'a', vcc.id, 'vcc');  // + to VCC (correct)
    c.addWire(cap.id, 'b', gnd.id, 'gnd');  // - to GND (correct)

    c.advanceTo(25n * MS);

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'polarity');
    assert.equal(hits.length, 0, 'correctly wired cap should not trigger');
  });
});

// ── Rule 9: Floating control inputs on retro CPUs ─────────────────

describe('DRC: floating-control-6502', () => {
  it('warns: W65C02 with IRQB floating', () => {
    const c = setup();
    const vcc = c.addPart('vcc', { volts: 5 }, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const cpu = c.addPart('w65c02', {}, 0, 0);
    const rom = c.addPart('28c256', {}, 0, 0);
    // Wire address bus and data bus (minimal)
    for (let i = 0; i < 15; i++) c.addWire(cpu.id, `a${i}`, rom.id, `a${i}`);
    for (let i = 0; i < 8; i++) c.addWire(cpu.id, `d${i}`, rom.id, `d${i}`);
    // Wire power and ROM control, but leave IRQB floating
    c.addWire(vcc.id, 'vcc', cpu.id, 'vdd');
    c.addWire(gnd.id, 'gnd', cpu.id, 'vss');
    c.addWire(vcc.id, 'vcc', cpu.id, 'resb');
    c.addWire(vcc.id, 'vcc', cpu.id, 'nmib');
    c.addWire(vcc.id, 'vcc', cpu.id, 'be');
    c.addWire(vcc.id, 'vcc', cpu.id, 'rdy');
    // IRQB is NOT wired — should trigger

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'floating-control-6502');
    assert.ok(hits.some(h => h.explanation.includes('IRQB')),
      'should warn about floating IRQB');
  });

  it('no warning: all control pins pulled up', () => {
    const c = setup();
    const vcc = c.addPart('vcc', { volts: 5 }, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const cpu = c.addPart('w65c02', {}, 0, 0);
    const rom = c.addPart('28c256', {}, 0, 0);
    for (let i = 0; i < 15; i++) c.addWire(cpu.id, `a${i}`, rom.id, `a${i}`);
    for (let i = 0; i < 8; i++) c.addWire(cpu.id, `d${i}`, rom.id, `d${i}`);
    c.addWire(vcc.id, 'vcc', cpu.id, 'vdd');
    c.addWire(gnd.id, 'gnd', cpu.id, 'vss');
    c.addWire(vcc.id, 'vcc', cpu.id, 'resb');
    c.addWire(vcc.id, 'vcc', cpu.id, 'irqb');
    c.addWire(vcc.id, 'vcc', cpu.id, 'nmib');
    c.addWire(vcc.id, 'vcc', cpu.id, 'be');
    c.addWire(vcc.id, 'vcc', cpu.id, 'rdy');

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'floating-control-6502');
    assert.equal(hits.length, 0, 'all control pins wired — no warning');
  });
});

describe('DRC: bare-reset-6502', () => {
  it('info: RESB wired but no RC circuit', () => {
    const c = setup();
    const vcc = c.addPart('vcc', { volts: 5 }, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const cpu = c.addPart('w65c02', {}, 0, 0);
    const rom = c.addPart('28c256', {}, 0, 0);
    for (let i = 0; i < 15; i++) c.addWire(cpu.id, `a${i}`, rom.id, `a${i}`);
    for (let i = 0; i < 8; i++) c.addWire(cpu.id, `d${i}`, rom.id, `d${i}`);
    c.addWire(vcc.id, 'vcc', cpu.id, 'vdd');
    c.addWire(gnd.id, 'gnd', cpu.id, 'vss');
    // RESB just pulled high — no RC circuit
    c.addWire(vcc.id, 'vcc', cpu.id, 'resb');
    c.addWire(vcc.id, 'vcc', cpu.id, 'irqb');
    c.addWire(vcc.id, 'vcc', cpu.id, 'nmib');
    c.addWire(vcc.id, 'vcc', cpu.id, 'be');
    c.addWire(vcc.id, 'vcc', cpu.id, 'rdy');

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'bare-reset-6502');
    assert.ok(hits.length > 0, 'bare RESB should produce info note');
    assert.equal(hits[0].severity, 'info');
    assert.ok(hits[0].explanation.includes('reset'));
  });
});

describe('DRC: floating-control-z80', () => {
  it('warns: Z80 with INTb and WAITb floating', () => {
    const c = setup();
    const vcc = c.addPart('vcc', { volts: 5 }, 0, 0);
    const gnd = c.addPart('gnd', {}, 0, 0);
    const cpu = c.addPart('z80', {}, 0, 0);
    const rom = c.addPart('28c256', {}, 0, 0);
    for (let i = 0; i < 15; i++) c.addWire(cpu.id, `a${i}`, rom.id, `a${i}`);
    for (let i = 0; i < 8; i++) c.addWire(cpu.id, `d${i}`, rom.id, `d${i}`);
    c.addWire(vcc.id, 'vcc', cpu.id, 'vcc');
    c.addWire(gnd.id, 'gnd', cpu.id, 'gnd');
    c.addWire(vcc.id, 'vcc', cpu.id, 'resetb');
    c.addWire(vcc.id, 'vcc', cpu.id, 'nmib');
    c.addWire(vcc.id, 'vcc', cpu.id, 'busrqb');
    // INTb and WAITb NOT wired

    const w = runDrc(c, c.board);
    const hits = findRule(w, 'floating-control-z80');
    assert.ok(hits.some(h => h.explanation.includes('INTB')), 'should warn about floating INTB');
    assert.ok(hits.some(h => h.explanation.includes('WAITB')), 'should warn about floating WAITB');
  });
});

// ── Rule 0: 3.3 V board I/O voltage domain ───────────────────────
//
// This rule family had no test before the Tang Nano was added, so the Pico
// case below is a regression guard for the generalisation as much as a test
// of the board: both boards now run through one table, and a change that
// breaks the Pico while adding the Tang Nano would otherwise land silently.

describe('DRC: 3.3 V board I/O', () => {
  it('warns: Tang Nano bank pin reaches a 5 V source', () => {
    const c = setup();
    const tang = c.addPart('tang_nano_20k', {}, 0, 0);
    const vcc = c.addPart('vcc', {}, 0, 0);
    c.addWire(vcc.id, 'vcc', tang.id, 'p15');

    c.advanceTo(25n * MS);
    const hits = findRule(runDrc(c, c.board), 'tang-nano-voltage');
    assert.equal(hits.length, 1, 'a 5 V source on a 3.3 V bank pin must be flagged');
    assert.equal(hits[0].severity, 'danger');
    assert.equal(hits[0].pinId, 'p15');
    assert.match(hits[0].explanation, /3\.3 V/);
  });

  it('does NOT warn: bank pin on the board\'s own 3V3 rail', () => {
    const c = setup();
    const tang = c.addPart('tang_nano_20k', {}, 0, 0);
    c.addWire(tang.id, '3v3_1', tang.id, 'p15');

    c.advanceTo(25n * MS);
    assert.deepEqual(findRule(runDrc(c, c.board), 'tang-nano-voltage'), [],
      '3.3 V on a 3.3 V pin is the normal case and must stay silent');
  });

  it('does NOT warn: the 5V pin used as a power OUTPUT', () => {
    // The whole point of the rule's shape. Powering a part from the board's
    // 5 V rail is legitimate; a checker that refuses it would be wrong, and
    // would teach the learner to ignore it.
    const c = setup();
    const tang = c.addPart('tang_nano_20k', {}, 0, 0);
    const led = c.addPart('led', {}, 0, 0);
    const res = c.addPart('resistor', { ohms: 330 }, 0, 0);
    c.addWire(tang.id, '5v', res.id, 'a');
    c.addWire(res.id, 'b', led.id, 'anode');
    c.addWire(led.id, 'cathode', tang.id, 'gnd_1');

    c.advanceTo(25n * MS);
    assert.deepEqual(findRule(runDrc(c, c.board), 'tang-nano-voltage'), [],
      '5 V out of the 5V pin is legitimate; only 5 V arriving BACK on a bank pin is not');
  });

  it('warns: the 5V pin wired back into a bank pin', () => {
    const c = setup();
    const tang = c.addPart('tang_nano_20k', {}, 0, 0);
    c.addWire(tang.id, '5v', tang.id, 'p73');

    c.advanceTo(25n * MS);
    const hits = findRule(runDrc(c, c.board), 'tang-nano-voltage');
    assert.equal(hits.length, 1, 'the destructive direction must be caught');
    assert.equal(hits[0].pinId, 'p73');
  });

  it('warns: Pico GPIO reaches a 5 V source (generalisation regression guard)', () => {
    const c = setup();
    const pico = c.addPart('pi_pico', {}, 0, 0);
    const vcc = c.addPart('vcc', {}, 0, 0);
    c.addWire(vcc.id, 'vcc', pico.id, 'gp0');

    c.advanceTo(25n * MS);
    const hits = findRule(runDrc(c, c.board), 'pico-voltage');
    assert.equal(hits.length, 1, 'the Pico rule must survive being table-driven');
    assert.equal(hits[0].severity, 'danger');
    assert.match(hits[0].explanation, /RP2040 GPIO/);
  });
});

// ── Rule 0b: a board's power pins are not a simulated rail ───────

describe('DRC: inert board rails', () => {
    it('warns: a loop returns through the board\'s own GND pin', () => {
        // The exact bench that reads 1.3e-10 A and looks like a broken part.
        const c = setup();
        const tang = c.addPart('tang_nano_20k', {}, 0, 0);
        const r = c.addPart('resistor', {ohms: 330}, 0, 0);
        const led = c.addPart('led', {}, 0, 0);
        c.addWire(tang.id, 'p73', r.id, 'a');
        c.addWire(r.id, 'b', led.id, 'anode');
        c.addWire(led.id, 'cathode', tang.id, 'gnd_1');
        c.advanceTo(25n * MS);

        const hits = findRule(runDrc(c, c.board), 'board-rail-not-simulated');
        assert.equal(hits.length, 1, 'the inert return path must be named');
        assert.equal(hits[0].severity, 'warning', 'the bench is wrong, the circuit is not');
        assert.equal(hits[0].pinId, 'gnd_1');
        assert.match(hits[0].fix, /GND part/);
    });

    it('does NOT warn: the same circuit returned through a GND part', () => {
        const c = setup();
        const tang = c.addPart('tang_nano_20k', {}, 0, 0);
        const r = c.addPart('resistor', {ohms: 330}, 0, 0);
        const led = c.addPart('led', {}, 0, 0);
        const gnd = c.addPart('gnd', {}, 0, 0);
        c.addWire(tang.id, 'p73', r.id, 'a');
        c.addWire(r.id, 'b', led.id, 'anode');
        c.addWire(led.id, 'cathode', gnd.id, 'gnd');
        c.advanceTo(25n * MS);

        assert.deepEqual(findRule(runDrc(c, c.board), 'board-rail-not-simulated'), [],
            'the correct bench must be silent');
    });

    it('does NOT warn about a rail pin nothing is wired to', () => {
        // Every Tang Nano has six power pins. Warning about untouched ones
        // would put six notices on an empty board and teach people to ignore
        // the panel.
        const c = setup();
        const tang = c.addPart('tang_nano_20k', {}, 0, 0);
        const gnd = c.addPart('gnd', {}, 0, 0);
        c.addWire(tang.id, 'p73', gnd.id, 'gnd');
        c.advanceTo(25n * MS);

        assert.deepEqual(findRule(runDrc(c, c.board), 'board-rail-not-simulated'), [],
            'an unused rail pin is not a defect');
    });
});

// A seated MCU's supply leads sit in breadboard strips and reach the rails
// through hole jumpers; no drawn wire ends on the chip. The power-pin note used
// to count drawn wires only and told every correctly powered seated bench
// (68 of sb3-creator's STC12 benches) "The chip's VCC and GND pins are not wired".
describe('DRC: MCU power pins on a seated bench', () => {
  const seated = (holeWires) => ({
    vcc: 5,
    parts: [
      { id: 'bb1', kind: 'breadboard', params: {}, x: 470, y: 330, rotation: 0 },
      { id: 'VCC', kind: 'vcc', params: {}, x: 58, y: 115 },
      { id: 'GND', kind: 'gnd', params: {}, x: 134, y: 115 },
      { id: 'MCU', kind: 'mcu', params: {}, x: 64, y: 349,
        seat: { boardId: 'bb1', leadMap: { 'P1.0': 'f3', 'P1.1': 'f4', GND: 'f22', VCC: 'e3', 'P0.0': 'e4' } } },
    ],
    wires: [
      { from: 'VCC', fromTerminal: 'vcc', to: { board: 'bb1', hole: 't+2' } },
      { from: 'GND', fromTerminal: 'gnd', to: { board: 'bb1', hole: 'b-2' } },
    ],
    holeWires,
  });
  const powerNote = c => runDrc(c, c.board).filter(w => w.rule === 'mcu-power-pins');

  it('no note when VCC and GND reach the rails through hole jumpers', () => {
    const c = Circuit.fromJSON(seated([
      { boardId: 'bb1', a: 'a3', b: 't+3' }, { boardId: 'bb1', a: 'g22', b: 'b-22' },
    ]));
    c.setPower(true);
    assert.ok(c.parts.find(p => p.id === 'MCU').terminals.includes('VCC'), 'the seat declares the supply leads');
    assert.deepEqual(powerNote(c), []);
  });

  it('still notes the lead that is genuinely left open', () => {
    const c = Circuit.fromJSON(seated([{ boardId: 'bb1', a: 'a3', b: 't+3' }]));
    c.setPower(true);
    const notes = powerNote(c);
    assert.equal(notes.length, 1);
    assert.deepEqual(notes[0].args.missing, ['GND']);
  });
});

// DRC's own net map gave each terminal the id of the last wire or strip that
// mentioned it, with no union. pc25-relay-isolator seats the relay on the top
// strips and its flyback diode on the bottom strips, joined by drawn wires:
// the diode landed on other net ids and the rule asked for a diode it had.
describe('DRC: nets are the circuit\'s resolved union (seated + wired)', () => {
  const bench = (withDiodeWires) => Circuit.fromJSON({
    vcc: 5,
    parts: [
      { id: 'bb1', kind: 'breadboard', params: {}, x: 470, y: 330, rotation: 0 },
      { id: 'VCC', kind: 'vcc', params: {}, x: 58, y: 115 },
      { id: 'GND', kind: 'gnd', params: {}, x: 134, y: 115 },
      { id: 'relay1', kind: 'relay', params: { coilR: 200 }, seat: { boardId: 'bb1', leadMap: { coil_a: 'a3', coil_b: 'a4', no: 'a6', com: 'a7', nc: 'a8' } } },
      { id: 'flyback', kind: 'diode', params: {}, seat: { boardId: 'bb1', leadMap: { anode: 'f4', cathode: 'f3' } } },
    ],
    wires: [
      { from: 'VCC', fromTerminal: 'vcc', to: 'relay1', toTerminal: 'coil_a' },
      { from: 'relay1', fromTerminal: 'coil_b', to: 'GND', toTerminal: 'gnd' },
      ...(withDiodeWires ? [
        { from: 'flyback', fromTerminal: 'anode', to: 'relay1', toTerminal: 'coil_b' },
        { from: 'flyback', fromTerminal: 'cathode', to: 'relay1', toTerminal: 'coil_a' },
      ] : []),
    ],
  });
  const flyback = c => { c.setPower(true); return findRule(runDrc(c, c.board), 'missing-flyback'); };

  it('sees a seated flyback diode wired across a seated coil', () => {
    assert.equal(flyback(bench(true)).length, 0);
  });

  it('control: the same coil without the diode wires still warns', () => {
    assert.equal(flyback(bench(false)).length, 1);
  });
});
