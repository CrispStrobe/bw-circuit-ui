/**
 * SPICE3 netlist deck import/export bridge tests (SPICE-DECK-IMPORT-UI).
 *
 * Verifies `importSpiceDeckToCircuit` and `exportCircuitToSpiceDeck` across:
 *   - Canonical analog circuits: RC low-pass filter, voltage divider,
 *     diode rectifier, BJT CE amplifier, and VCVS op-amp amplifier
 *   - Round-trip net-partition preservation and ngspice validity
 *   - SI suffixes (10k, 100n, 4.7u, 1meg, 1M, T, G, p, f), continuation lines,
 *     `.title`, `*`/`;` comments, and ground node `0`/`GND`
 *   - Deterministic grid auto-layout and wire routing
 *   - Unsupported/malformed card warning reporting (never silently dropped)
 *   - Additional elements: L, I, M (NMOS/PMOS), G (VCCS), H (CCVS), F (CCCS)
 *
 * @module
 */

import './_setup.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { Circuit } from '../src/model/circuit.js';
import {
  importSpiceDeckToCircuit,
  exportCircuitToSpiceDeck,
  parseSpiceDeckValue,
  formatSpiceDeckValue,
} from '../src/model/spice-deck-io.js';

/**
 * Canonical net partition string from parts + wires (topology invariant).
 * Compares electrical connectivity independent of wire chaining order or
 * arbitrary net names.
 */
function netPartition(parts, wires) {
  const parent = new Map();
  const find = (k) => {
    if (!parent.has(k)) parent.set(k, k);
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r);
    return r;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const p of parts) {
    for (const t of p.terminals || []) {
      find(`${p.id}:${t}`);
    }
  }
  const byNet = new Map();
  for (const w of wires) {
    const fk = `${w.from.part}:${w.from.terminal}`;
    const tk = `${w.to.part}:${w.to.terminal}`;
    union(fk, tk);
    if (w.netId) {
      if (byNet.has(w.netId)) union(byNet.get(w.netId), fk);
      else byNet.set(w.netId, fk);
    }
  }

  const groups = new Map();
  for (const k of parent.keys()) {
    const r = find(k);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(k);
  }
  return [...groups.values()]
    .filter(g => g.length > 1)
    .map(g => g.sort().join(','))
    .sort()
    .join(' | ');
}

/** Verify a SPICE3 deck is accepted and simulated cleanly by ngspice. */
function assertNgspiceValid(deck, label) {
  const res = spawnSync('ngspice', ['-b', '-n', '-r', '/dev/null'], {
    input: deck,
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.equal(res.error, undefined, `${label}: ngspice failed to launch`);
  assert.equal(res.status, 0, `${label}: ngspice rejected deck:\n${deck}\nSTDERR:\n${res.stderr}`);
  return res.stdout;
}

describe('SPICE3 SI suffix parsing and formatting', () => {
  it('parses standard SPICE3 SI suffixes accurately including 1meg vs 1M', () => {
    assert.equal(parseSpiceDeckValue('10k'), 10000);
    assert.equal(parseSpiceDeckValue('100n'), 1e-7);
    assert.equal(parseSpiceDeckValue('4.7u'), 4.7e-6);
    assert.equal(parseSpiceDeckValue('1meg'), 1e6);
    assert.equal(parseSpiceDeckValue('1MEG'), 1e6);
    assert.equal(parseSpiceDeckValue('1M'), 1e-3);
    assert.equal(parseSpiceDeckValue('2.2T'), 2.2e12);
    assert.equal(parseSpiceDeckValue('1.5G'), 1.5e9);
    assert.equal(parseSpiceDeckValue('22p'), 2.2e-11);
    assert.equal(parseSpiceDeckValue('100f'), 1e-13);
    assert.equal(parseSpiceDeckValue('4.7kOhm'), 4700);
    assert.equal(parseSpiceDeckValue('100nF'), 1e-7);
  });

  it('formats SPICE values unambiguously (MEG for mega, m for milli)', () => {
    assert.equal(formatSpiceDeckValue(1e6), '1MEG');
    assert.equal(formatSpiceDeckValue(1e-3), '1m');
    assert.equal(formatSpiceDeckValue(10e3), '10k');
    assert.equal(formatSpiceDeckValue(100e-9), '100n');
    assert.equal(formatSpiceDeckValue(4.7e-6), '4.7u');
  });
});

describe('SPICE3 deck syntax: .title, comments, continuation lines, ground 0/GND', () => {
  it('handles .title, * and ; comments, + continuation lines, and 0/GND aliasing', () => {
    const deck = [
      '* Initial comment header',
      '.title Continuation & Ground Alias Test',
      '; full-line semicolon comment',
      'V1 in GND',
      '+ DC 10 ; inline comment after continuation',
      'R1 in mid',
      '* comment between continuation lines',
      '+ 10k',
      'R2 mid 0 10k ; inline comment',
      '.op',
      '.end',
      'Rignored should not be parsed after .end',
    ].join('\n');

    const cj = importSpiceDeckToCircuit(deck);
    assert.deepEqual(cj.warnings, []);
    assert.equal(cj.title, 'Continuation & Ground Alias Test');
    assert.equal(cj.annotations.length, 1);
    assert.equal(cj.annotations[0].text, 'Continuation & Ground Alias Test');

    // Only one ground part, unifying GND and 0
    const gnds = cj.parts.filter(p => p.kind === 'gnd');
    assert.equal(gnds.length, 1);
    const r1 = cj.parts.find(p => p.id === 'R1');
    const r2 = cj.parts.find(p => p.id === 'R2');
    const v1 = cj.parts.find(p => p.id === 'V1');
    assert.equal(r1.params.ohms, 10000);
    assert.equal(r2.params.ohms, 10000);
    assert.equal(v1.params.volts, 10);
    assert.equal(cj.parts.find(p => p.id === 'Rignored'), undefined);

    // Loads cleanly into Circuit.fromJSON and solves to 5 V at mid
    const circuit = Circuit.fromJSON(cj);
    assert.equal(circuit.netlistError, null);
    const op = circuit.operatingPoint();
    assert.ok(Math.abs(op.nodeVoltages.get('mid') - 5.0) < 1e-6);
  });

  it('produces deterministic grid auto-layout and deterministic wire routing', () => {
    const deck = [
      'RC Filter Layout Test',
      'V1 in 0 DC 5',
      'R1 in out 10k',
      'C1 out 0 100n',
      '.op',
      '.end',
    ].join('\n');

    const a = importSpiceDeckToCircuit(deck);
    const b = importSpiceDeckToCircuit(deck);
    assert.deepEqual(a, b, 'repeated imports must be byte-for-byte deterministic');

    // Every part sits on a distinct 20px grid coordinate
    const coords = new Set();
    for (const p of a.parts) {
      assert.equal(p.x % 20, 0, `${p.id}.x should be grid-snapped`);
      assert.equal(p.y % 20, 0, `${p.id}.y should be grid-snapped`);
      const key = `${p.x},${p.y}`;
      assert.ok(!coords.has(key), `part ${p.id} overlaps another part at ${key}`);
      coords.add(key);
    }
    assert.ok(a.wires.length >= 3);
  });
});

describe('Canonical circuit import -> circuit JSON -> export round-trips', () => {
  it('1. RC low-pass filter round-trip + ngspice validation', () => {
    const deck = [
      '* RC Low-Pass Filter',
      'V1 in 0 DC 5 AC 1',
      'R1 in out 10k',
      'C1 out 0 100n',
      '.ac dec 10 1 1MEG',
      '.end',
    ].join('\n');

    const imported = importSpiceDeckToCircuit(deck);
    assert.deepEqual(imported.warnings, []);
    assert.equal(imported.parts.length, 4); // V1, R1, C1, GND1
    assert.equal(imported.parts.find(p => p.id === 'R1').params.ohms, 10000);
    assert.equal(imported.parts.find(p => p.id === 'C1').params.farads, 1e-7);

    const circuit = Circuit.fromJSON(imported);
    assert.equal(circuit.netlistError, null);

    const exported = exportCircuitToSpiceDeck(imported);
    assert.ok(exported.startsWith('* RC Low-Pass Filter\n'));
    assert.ok(exported.includes('R1 in out 10k'));
    assert.ok(exported.includes('C1 out 0 100n'));
    assert.ok(exported.includes('.ac dec 10 1 1MEG'));
    assert.ok(exported.trimEnd().endsWith('.end'));

    const reimported = importSpiceDeckToCircuit(exported);
    assert.deepEqual(reimported.warnings, []);
    assert.equal(
      netPartition(reimported.parts, reimported.wires),
      netPartition(imported.parts, imported.wires),
    );
    assertNgspiceValid(exported, 'RC low-pass filter');
  });

  it('2. Voltage divider round-trip + operating point + ngspice validation', () => {
    const deck = [
      'Voltage Divider',
      'V1 vin 0 DC 12',
      'R1 vin vout 1meg',
      'R2 vout 0 1meg',
      '.op',
      '.end',
    ].join('\n');

    const imported = importSpiceDeckToCircuit(deck);
    assert.deepEqual(imported.warnings, []);
    assert.equal(imported.parts.find(p => p.id === 'R1').params.ohms, 1e6);
    assert.equal(imported.parts.find(p => p.id === 'R2').params.ohms, 1e6);

    const circuit = Circuit.fromJSON(imported);
    assert.equal(circuit.netlistError, null);
    const op = circuit.operatingPoint();
    assert.ok(Math.abs(op.nodeVoltages.get('vout') - 6.0) < 1e-6);

    const exported = exportCircuitToSpiceDeck(imported);
    assert.ok(exported.includes('1MEG'));
    const reimported = importSpiceDeckToCircuit(exported);
    assert.equal(
      netPartition(reimported.parts, reimported.wires),
      netPartition(imported.parts, imported.wires),
    );
    assertNgspiceValid(exported, 'Voltage divider');
  });

  it('3. Diode half-wave rectifier round-trip + ngspice validation', () => {
    const deck = [
      '* Half-Wave Diode Rectifier',
      'V1 ac_in 0 SIN(0 5 1k)',
      'D1 ac_in out D1N4148',
      'R1 out 0 1k',
      'C1 out 0 4.7u',
      '.model D1N4148 D(IS=2.52n N=1.752 RS=0.568)',
      '.tran 10u 2m',
      '.end',
    ].join('\n');

    const imported = importSpiceDeckToCircuit(deck);
    assert.deepEqual(imported.warnings, []);
    const d1 = imported.parts.find(p => p.id === 'D1');
    assert.equal(d1.kind, 'diode');
    assert.equal(d1.params.modelName, 'D1N4148');
    assert.equal(imported.parts.find(p => p.id === 'C1').params.farads, 4.7e-6);

    const exported = exportCircuitToSpiceDeck(imported);
    assert.ok(exported.includes('D1 ac_in out D1N4148'));
    assert.ok(exported.includes('.model D1N4148 D('));
    assert.ok(exported.includes('.tran 10u 2m'));

    const reimported = importSpiceDeckToCircuit(exported);
    assert.deepEqual(reimported.warnings, []);
    assert.equal(
      netPartition(reimported.parts, reimported.wires),
      netPartition(imported.parts, imported.wires),
    );
    assertNgspiceValid(exported, 'Diode rectifier');
  });

  it('4. BJT common-emitter amplifier round-trip + ngspice validation', () => {
    const deck = [
      '* BJT Common-Emitter Amplifier',
      'VCC vcc 0 DC 12',
      'VIN in 0 DC 0 AC 10m',
      'C1 in base 4.7u',
      'R1 vcc base 47k',
      'R2 base 0 10k',
      'RC vcc coll 2.2k',
      'RE emit 0 470',
      'Q1 coll base emit Q2N2222',
      'C2 coll out 4.7u',
      'RL out 0 10k',
      '.model Q2N2222 NPN(BF=200 IS=1e-14)',
      '.op',
      '.end',
    ].join('\n');

    const imported = importSpiceDeckToCircuit(deck);
    assert.deepEqual(imported.warnings, []);
    const q1 = imported.parts.find(p => p.id === 'Q1');
    assert.equal(q1.kind, 'npn');
    assert.equal(q1.params.beta, 200);
    assert.equal(q1.params.modelName, 'Q2N2222');

    const circuit = Circuit.fromJSON(imported);
    assert.equal(circuit.netlistError, null);

    const exported = exportCircuitToSpiceDeck(imported);
    assert.ok(exported.includes('Q1 coll base emit Q2N2222'));
    assert.ok(exported.includes('.model Q2N2222 NPN('));

    const reimported = importSpiceDeckToCircuit(exported);
    assert.deepEqual(reimported.warnings, []);
    assert.equal(
      netPartition(reimported.parts, reimported.wires),
      netPartition(imported.parts, imported.wires),
    );
    assertNgspiceValid(exported, 'BJT CE amplifier');
  });

  it('5. VCVS op-amp inverting amplifier round-trip + gain check + ngspice validation', () => {
    const deck = [
      '* VCVS Op-Amp Inverting Amplifier (Gain = -10)',
      'V1 in 0 DC 1',
      'R1 in inv 1k',
      'RF inv out 10k',
      'E1 out 0 0 inv 100k',
      '.op',
      '.end',
    ].join('\n');

    const imported = importSpiceDeckToCircuit(deck);
    assert.deepEqual(imported.warnings, []);
    const e1 = imported.parts.find(p => p.id === 'E1');
    assert.equal(e1.kind, 'vcvs');
    assert.equal(e1.params.gain, 100000);

    const circuit = Circuit.fromJSON(imported);
    assert.equal(circuit.netlistError, null);
    const op = circuit.operatingPoint();
    // Closed-loop gain: -Rf/R1 = -10 V (within finite open-loop gain 1e5)
    assert.ok(Math.abs(op.nodeVoltages.get('out') - (-10.0)) < 0.01,
      `expected ~-10V, got ${op.nodeVoltages.get('out')}`);

    const exported = exportCircuitToSpiceDeck(imported);
    assert.ok(exported.includes('E1 out 0 0 inv 100k'));

    const reimported = importSpiceDeckToCircuit(exported);
    assert.deepEqual(reimported.warnings, []);
    assert.equal(
      netPartition(reimported.parts, reimported.wires),
      netPartition(imported.parts, imported.wires),
    );
    assertNgspiceValid(exported, 'VCVS op-amp amplifier');
  });
});

describe('Additional SPICE3 elements (L, I, M, G, H, F) and analysis options', () => {
  it('imports and exports L, I, M (NMOS/PMOS), G, H, F cleanly and validates in ngspice', () => {
    const deck = [
      '* Extended SPICE3 Elements',
      'V1 vdd 0 DC 5',
      'Vsense vdd n1 DC 0',
      'L1 n1 n2 10m',
      'R1 n2 0 1k',
      'I1 0 n3 DC 2m',
      'R2 n3 0 1k',
      'M1 d1 n3 0 0 MN1 W=10u L=1u',
      'Rd vdd d1 1k',
      'G1 n4 0 n2 0 5m',
      'Rg n4 0 1k',
      'H1 n5 0 Vsense 100',
      'Rh n5 0 1k',
      'F1 n6 0 Vsense 2',
      'Rf n6 0 1k',
      '.model MN1 NMOS(VTO=1 KP=2m)',
      '.op',
      '.end',
    ].join('\n');

    const imported = importSpiceDeckToCircuit(deck);
    assert.deepEqual(imported.warnings, []);
    assert.equal(imported.parts.find(p => p.id === 'L1').kind, 'inductor');
    assert.equal(imported.parts.find(p => p.id === 'L1').params.henrys, 0.01);
    assert.equal(imported.parts.find(p => p.id === 'I1').kind, 'isource');
    assert.equal(imported.parts.find(p => p.id === 'I1').params.amps, 0.002);
    assert.equal(imported.parts.find(p => p.id === 'M1').kind, 'nmos');
    assert.equal(imported.parts.find(p => p.id === 'G1').kind, 'vccs');
    assert.equal(imported.parts.find(p => p.id === 'G1').params.gm, 0.005);
    assert.equal(imported.parts.find(p => p.id === 'H1').kind, 'ccvs');
    assert.equal(imported.parts.find(p => p.id === 'H1').params.controlSource, 'Vsense');
    assert.equal(imported.parts.find(p => p.id === 'H1').params.transresistance, 100);
    assert.equal(imported.parts.find(p => p.id === 'F1').kind, 'cccs');
    assert.equal(imported.parts.find(p => p.id === 'F1').params.controlSource, 'Vsense');
    assert.equal(imported.parts.find(p => p.id === 'F1').params.gain, 2);

    const exported = exportCircuitToSpiceDeck(imported, {
      analysis: { type: 'tran', step: '1u', stop: '1m' },
    });
    assert.ok(exported.includes('.tran 1u 1m'));
    assert.ok(exported.includes('H1 n5 0 Vsense 100'));
    assert.ok(exported.includes('F1 n6 0 Vsense 2'));
    assertNgspiceValid(exported, 'Extended SPICE3 elements');
  });
});

describe('Unsupported and malformed card warning reporting', () => {
  it('never silently drops unsupported elements, directives, or malformed cards', () => {
    const deck = [
      '* Unsupported Cards Test',
      'V1 in 0 DC 5',
      'R1 in out 1k',
      'X1 out 0 MY_SUBCKT',
      'K1 L1 L2 0.99',
      'B1 bnode 0 V=v(in)*2',
      'Rbad out 0 not_a_number',
      '.include models.lib',
      '.meas tran vmax MAX v(out)',
      '.op',
      '.end',
    ].join('\n');

    const imported = importSpiceDeckToCircuit(deck);
    // Valid parts still imported cleanly
    assert.ok(imported.parts.some(p => p.id === 'V1'));
    assert.ok(imported.parts.some(p => p.id === 'R1'));

    // Every single unsupported/malformed card must produce a warning
    assert.equal(imported.warnings.length, 6);
    const codes = imported.warnings.map(w => w.code);
    assert.deepEqual(codes, [
      'unsupported-directive',
      'unsupported-directive',
      'unsupported-element',
      'unsupported-element',
      'unsupported-element',
      'invalid-value',
    ]);
    for (const w of imported.warnings) {
      assert.ok(Number.isInteger(w.line) && w.line > 0);
      assert.ok(typeof w.card === 'string' && w.card.length > 0);
      assert.ok(typeof w.message === 'string' && w.message.length > 0);
    }
  });
});
