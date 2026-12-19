import './_setup.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  VOLTAGE_COLOR_LEGEND,
  voltageToLogColor,
  currentToDashSpec,
  computeEnergyLedger,
} from '../src/model/energy-view.js';
import {
  computeFft,
  analyzeSpectrum,
  evaluateWaveformExpr,
} from '../src/model/spectrum.js';
import {
  E24_VALUES,
  E96_VALUES,
  snapToESeries,
  stepESeries,
  calcVoltageDivider,
  calcRcFilter,
  calcLcFilter,
  calcOpAmpGain,
  calcLedResistor,
  calcBuckBoost,
  stampCalculatorCircuit,
} from '../src/model/calculators.js';
import { Circuit } from '../src/model/circuit.js';

describe('UI-ENERGY-CANVAS: energy-view.js', () => {
  it('maps voltages across 1 mV - 1 kV logarithmically with polarity separation', () => {
    assert.equal(VOLTAGE_COLOR_LEGEND.length, 15);
    assert.equal(VOLTAGE_COLOR_LEGEND[0].volts, -1000);
    assert.equal(VOLTAGE_COLOR_LEGEND[7].volts, 0);
    assert.equal(VOLTAGE_COLOR_LEGEND[14].volts, 1000);

    const cZero = voltageToLogColor(0);
    assert.equal(cZero, '#64748b');
    assert.equal(voltageToLogColor(1e-4), cZero);
    assert.equal(voltageToLogColor(NaN), cZero);

    const cPos1mV = voltageToLogColor(1e-3);
    const cPos1V = voltageToLogColor(1);
    const cPos1kV = voltageToLogColor(1000);
    const cNeg1V = voltageToLogColor(-1);
    const cNeg1kV = voltageToLogColor(-1000);

    assert.match(cPos1mV, /^#[0-9a-f]{6}$/);
    assert.match(cPos1V, /^#[0-9a-f]{6}$/);
    assert.match(cNeg1V, /^#[0-9a-f]{6}$/);

    // Distinct colors across decades and polarities
    assert.notEqual(cPos1mV, cPos1V);
    assert.notEqual(cPos1V, cPos1kV);
    assert.notEqual(cPos1V, cNeg1V);
    assert.notEqual(cNeg1V, cNeg1kV);

    // Clamping beyond 1 kV stays at 1 kV stop
    assert.equal(voltageToLogColor(5000), cPos1kV);
    assert.equal(voltageToLogColor(-5000), cNeg1kV);
  });

  it('scales wire dash animation monotonically with current magnitude and sign', () => {
    const idle = currentToDashSpec(0);
    assert.equal(idle.active, false);
    assert.equal(idle.direction, 0);
    assert.equal(idle.speed, 0);
    assert.equal(idle.strokeDasharray, 'none');

    const small = currentToDashSpec(1e-5);
    const med = currentToDashSpec(1e-2);
    const large = currentToDashSpec(2.0);
    const rev = currentToDashSpec(-1e-2);

    assert.equal(small.active, true);
    assert.equal(small.direction, 1);
    assert.equal(rev.direction, -1);
    assert.equal(rev.speed, med.speed);
    assert.ok(small.speed < med.speed && med.speed < large.speed);
    assert.ok(small.dashLength < med.dashLength && med.dashLength < large.dashLength);
    assert.ok(small.gap > med.gap && med.gap > large.gap);
  });

  it('computes balanced energy ledger with efficiency and over-rating flags', () => {
    // 5 V source driving R1 (150 ohm, 3V drop, 20mA -> 60mW) + LED1 (2V drop, 20mA -> 40mW)
    const parts = [
      { id: 'V1', kind: 'vsource', params: { volts: 5 }, terminals: ['pos', 'neg'] },
      { id: 'R1', kind: 'resistor', params: { ohms: 150, maxPowerW: 0.25 }, terminals: ['a', 'b'] },
      { id: 'LED1', kind: 'led', params: { vf: 2.0 }, terminals: ['anode', 'cathode'] },
    ];
    const nodeVoltages = {
      'V1:pos': 5, 'V1:neg': 0,
      'R1:a': 5, 'R1:b': 2,
      'LED1:anode': 2, 'LED1:cathode': 0,
    };
    const branchCurrents = {
      V1: -0.02, // passive sign convention: current leaving pos
      R1: 0.02,
      LED1: 0.02,
    };

    const ledger = computeEnergyLedger(parts, branchCurrents, nodeVoltages);
    assert.ok(Math.abs(ledger.totalSourcedW - 0.1) < 1e-12);
    assert.ok(Math.abs(ledger.totalDissipatedW - 0.06) < 1e-12);
    assert.ok(Math.abs(ledger.totalLoadW - 0.04) < 1e-12);
    assert.ok(Math.abs(ledger.conservationResidualW) < 1e-12);
    assert.ok(Math.abs(ledger.efficiencyPct - 40) < 1e-9);
    assert.equal(ledger.hasOverRating, false);

    // Over-rated resistor: 10 ohm across 5 V -> 0.5 A -> 2.5 W vs 0.25 W rating (10x)
    const hotLedger = computeEnergyLedger(
      [
        { id: 'V1', kind: 'vsource', params: { volts: 5 }, terminals: ['pos', 'neg'] },
        { id: 'R_HOT', kind: 'resistor', params: { ohms: 10 }, terminals: ['a', 'b'] },
      ],
      { V1: { pos: -0.5, neg: 0.5 }, R_HOT: { a: 0.5, b: -0.5 } },
      { 'V1:pos': 5, 'V1:neg': 0, 'R_HOT:a': 5, 'R_HOT:b': 0 },
    );
    assert.equal(hotLedger.hasOverRating, true);
    assert.equal(hotLedger.overRatedParts.length, 1);
    assert.equal(hotLedger.overRatedParts[0].id, 'R_HOT');
    assert.ok(Math.abs(hotLedger.overRatedParts[0].overRatingRatio - 10) < 1e-9);
    assert.ok(Math.abs(hotLedger.conservationResidualW) < 1e-12);
  });
});

describe('UI-SIGNALS-SPECTRUM: spectrum.js', () => {
  it('computes accurate Radix-2 FFT peak frequency and amplitude across windows', () => {
    const fs = 10240;
    const n = 1024;
    const f0 = 1000; // exact bin 100
    const amp = 2.5;
    const samples = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      samples[i] = amp * Math.sin((2 * Math.PI * f0 * i) / fs);
    }

    for (const win of ['rect', 'hann', 'blackman']) {
      const fft = computeFft(samples, fs, { window: win });
      assert.equal(fft.fftSize, 1024);
      assert.equal(fft.binWidthHz, 10);
      assert.equal(fft.frequencies[100], 1000);
      assert.ok(Math.abs(fft.magnitudes[100] - amp) < 1e-2, `window=${win} mag=${fft.magnitudes[100]}`);
    }
  });

  it('measures THD, SNR, SINAD, SFDR, and ENOB accurately on pure and distorted sines', () => {
    const fs = 16384;
    const n = 1024;
    const f0 = 1024; // bin 64
    const pure = new Float64Array(n);
    const distorted = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      const ph = (2 * Math.PI * f0 * i) / fs;
      pure[i] = Math.sin(ph);
      // Add 10% 3rd harmonic (-20 dBc) -> expected THD = 10% (-20 dB)
      distorted[i] = Math.sin(ph) + 0.1 * Math.sin(3 * ph);
    }

    const pureMetrics = analyzeSpectrum(pure, fs, { window: 'hann' });
    assert.ok(Math.abs(pureMetrics.fundamentalHz - f0) < 1);
    assert.equal(pureMetrics.fundamentalBin, 64);
    assert.ok(pureMetrics.thdPct < 1e-6);
    assert.ok(pureMetrics.snrDb > 120);
    assert.ok(pureMetrics.enob > 18);

    const distMetrics = analyzeSpectrum(distorted, fs, { window: 'hann' });
    assert.ok(Math.abs(distMetrics.thdPct - 10) < 0.2, `thdPct=${distMetrics.thdPct}`);
    assert.ok(Math.abs(distMetrics.thdDb - (-20)) < 0.2, `thdDb=${distMetrics.thdDb}`);
    assert.ok(Math.abs(distMetrics.sfdrDb - 20) < 0.5, `sfdrDb=${distMetrics.sfdrDb}`);
    assert.ok(Math.abs(distMetrics.sinadDb - 20) < 0.5, `sinadDb=${distMetrics.sinadDb}`);
    assert.ok(Math.abs(distMetrics.enob - ((20 - 1.76) / 6.02)) < 0.15);

    const h3 = distMetrics.harmonics.find((h) => h.order === 3);
    assert.ok(h3);
    assert.ok(Math.abs(h3.frequencyHz - 3072) < 1);
    assert.ok(Math.abs(h3.relativeDb - (-20)) < 0.3);
  });

  it('evaluates CSP-safe waveform math expressions without eval/Function', () => {
    const traces = {
      'V(a)': [5, 4, 3, 2],
      'V(b)': [1, 1, 1, 1],
      'V(out)': [2, -2, 4, -4],
      'I(r1)': [0.5, 0.5, 0.25, 0.25],
      time: [0, 1, 2, 3],
    };

    const diff = evaluateWaveformExpr('V(a) - V(b)', traces);
    assert.deepEqual([...diff], [4, 3, 2, 1]);

    const diffShort = evaluateWaveformExpr('V(a, b)', traces);
    assert.deepEqual([...diffShort], [4, 3, 2, 1]);

    const pwr = evaluateWaveformExpr('V(out) * I(r1)', traces);
    assert.deepEqual([...pwr], [1, -1, 1, -1]);

    const absSq = evaluateWaveformExpr('sqrt(abs(V(out)))', traces);
    assert.ok(Math.abs(absSq[0] - Math.SQRT2) < 1e-12);
    assert.ok(Math.abs(absSq[2] - 2) < 1e-12);

    const dbOut = evaluateWaveformExpr('db(V(out))', traces);
    assert.ok(Math.abs(dbOut[0] - 20 * Math.log10(2)) < 1e-9);

    // Derivative of linear ramp V(a) = 5 - t is -1 everywhere
    const dVa = evaluateWaveformExpr('deriv(V(a))', traces);
    for (const v of dVa) assert.ok(Math.abs(v - (-1)) < 1e-12);

    // Integral of constant V(b) = 1 over t = [0,1,2,3] is [0,1,2,3]
    const intVb = evaluateWaveformExpr('integ(V(b))', traces);
    assert.deepEqual([...intVb], [0, 1, 2, 3]);

    // Rejects injection / invalid syntax
    assert.throws(() => evaluateWaveformExpr('process.exit(1)', traces));
    assert.throws(() => evaluateWaveformExpr('V(a) + ;', traces));
  });
});

describe('UI-INSPECTOR-CALC: calculators.js', () => {
  it('snaps and steps E24 and E96 resistor values cleanly across decade boundaries', () => {
    assert.equal(E24_VALUES.length, 24);
    assert.equal(E96_VALUES.length, 96);

    assert.equal(snapToESeries(4650, 'E24'), 4700);
    assert.equal(snapToESeries(9900, 'E24'), 10000);
    assert.equal(snapToESeries(4995, 'E96'), 4990);
    assert.equal(snapToESeries(332, 'E96'), 332);

    // Step across decade boundary 9.1k -> 10k -> 11k and back
    assert.equal(stepESeries(9100, 1, 'E24'), 10000);
    assert.equal(stepESeries(10000, -1, 'E24'), 9100);
    assert.equal(stepESeries(976, 1, 'E96'), 1000);
    assert.equal(stepESeries(1000, -1, 'E96'), 976);
  });

  it('solves bidirectional voltage divider, RC, LC, op-amp, LED, and buck/boost calculators', () => {
    // Voltage divider
    const div1 = calcVoltageDivider({ vin: 10, r1: 1000, r2: 1000 });
    assert.equal(div1.vout, 5);
    const div2 = calcVoltageDivider({ vin: 12, vout: 3.3, targetCurrent: 1e-3 });
    assert.ok(Math.abs(div2.r1 + div2.r2 - 12000) < 1e-6);
    assert.ok(Math.abs(div2.vin * div2.r2 / (div2.r1 + div2.r2) - 3.3) < 1e-9);
    const div3 = calcVoltageDivider({ vin: 5, vout: 2.5, r1: 4700 });
    assert.ok(Math.abs(div3.r2 - 4700) < 1e-9);

    // RC filter
    const rc1 = calcRcFilter({ r: 1000, c: 100e-9 });
    assert.ok(Math.abs(rc1.fc - 1591.5494) < 1e-2);
    const rc2 = calcRcFilter({ c: 100e-9, fc: rc1.fc });
    assert.ok(Math.abs(rc2.r - 1000) < 1e-6);

    // LC filter
    const lc1 = calcLcFilter({ l: 100e-6, c: 100e-9 });
    assert.ok(Math.abs(lc1.f0 - 50329.212) < 1e-1);
    const lc2 = calcLcFilter({ l: 100e-6, f0: lc1.f0 });
    assert.ok(Math.abs(lc2.c - 100e-9) < 1e-15);

    // Op-amp gain
    const opNonInv = calcOpAmpGain({ mode: 'noninverting', gain: 11, rIn: 1000 });
    assert.equal(opNonInv.rFb, 10000);
    const opInv = calcOpAmpGain({ mode: 'inverting', rIn: 2000, rFb: 10000 });
    assert.equal(opInv.gain, -5);

    // LED resistor
    const led = calcLedResistor({ vsupply: 5, vf: 2.0, targetMa: 15 });
    assert.ok(Math.abs(led.r - 200) < 1e-9);
    assert.equal(led.rE24, 200);
    assert.ok(led.recommendedPowerRatingW >= 0.125);

    // Buck & Boost
    const buck = calcBuckBoost({ mode: 'buck', vin: 12, vout: 5, fsw: 100e3, iLoad: 1, ripplePct: 30 });
    assert.ok(Math.abs(buck.duty - 5 / 12) < 1e-9);
    assert.ok(buck.l > 0 && buck.c > 0);

    const boost = calcBuckBoost({ mode: 'boost', vin: 5, vout: 12, fsw: 100e3, iLoad: 0.5, ripplePct: 30 });
    assert.ok(Math.abs(boost.duty - (1 - 5 / 12)) < 1e-9);
    assert.ok(boost.l > 0 && boost.c > 0);
  });

  it('stamps valid cw-circuit-ui circuit JSON snippets loadable by Circuit.fromJSON', () => {
    const cases = [
      ['voltage-divider', { vin: 12, vout: 3.3 }],
      ['rc-filter', { r: 1000, fc: 1000 }],
      ['lc-filter', { l: 100e-6, c: 100e-9 }],
      ['opamp-gain', { mode: 'noninverting', gain: 11, rIn: 1000 }],
      ['opamp-gain', { mode: 'inverting', gain: -5, rIn: 2000 }],
      ['led-resistor', { vsupply: 5, vf: 2.0, targetMa: 10 }],
      ['buck-boost', { mode: 'buck', vin: 12, vout: 5, iLoad: 1 }],
      ['buck-boost', { mode: 'boost', vin: 5, vout: 12, iLoad: 0.5 }],
    ];

    for (const [kind, params] of cases) {
      const snippet = stampCalculatorCircuit(kind, params);
      assert.ok(Array.isArray(snippet.parts) && snippet.parts.length >= 4, kind);
      assert.ok(Array.isArray(snippet.wires) && snippet.wires.length >= 4, kind);
      assert.ok(Array.isArray(snippet.measures) && snippet.measures.length >= 1, kind);

      const loaded = Circuit.fromJSON(snippet);
      assert.equal(loaded.parts.length, snippet.parts.length, `${kind} parts round-trip`);
      assert.equal(loaded.wires.length, snippet.wires.length, `${kind} wires round-trip`);
    }
  });
});
