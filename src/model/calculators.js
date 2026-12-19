/**
 * Engineering calculators & E-series standard value stepping (UI-INSPECTOR-CALC):
 * - E24 / E96 IEC 60063 standard resistor series snapper & decade-safe stepper
 * - Bidirectional calculators: voltage divider, RC filter, LC filter, op-amp gain,
 *   LED current-limiting resistor, buck/boost converter
 * - One-step circuit stamper returning valid cw-circuit-ui circuit JSON + .measure limits
 *
 * Zero dependencies; safe in both browser and Node.js.
 * @module
 */

/** IEC 60063 E24 (5%) preferred value mantissas. */
export const E24_VALUES = Object.freeze([
  1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0,
  3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1,
]);

/** IEC 60063 E96 (1%) preferred value mantissas. */
export const E96_VALUES = Object.freeze([
  1.00, 1.02, 1.05, 1.07, 1.10, 1.13, 1.15, 1.18, 1.21, 1.24, 1.27, 1.30,
  1.33, 1.37, 1.40, 1.43, 1.47, 1.50, 1.54, 1.58, 1.62, 1.65, 1.69, 1.74,
  1.78, 1.82, 1.87, 1.91, 1.96, 2.00, 2.05, 2.10, 2.15, 2.21, 2.26, 2.32,
  2.37, 2.43, 2.49, 2.55, 2.61, 2.67, 2.74, 2.80, 2.87, 2.94, 3.01, 3.09,
  3.16, 3.24, 3.32, 3.40, 3.48, 3.57, 3.65, 3.74, 3.83, 3.92, 4.02, 4.12,
  4.22, 4.32, 4.42, 4.53, 4.64, 4.75, 4.87, 4.99, 5.11, 5.23, 5.36, 5.49,
  5.62, 5.76, 5.90, 6.04, 6.19, 6.34, 6.49, 6.65, 6.81, 6.98, 7.15, 7.32,
  7.50, 7.68, 7.87, 8.06, 8.25, 8.45, 8.66, 8.87, 9.09, 9.31, 9.53, 9.76,
]);

function getSeriesTable(series) {
  const key = String(series || 'E24').toUpperCase();
  if (key === 'E24') return E24_VALUES;
  if (key === 'E96') return E96_VALUES;
  throw new Error(`Unsupported E-series "${series}" (expected 'E24' or 'E96')`);
}

function cleanSigFigs(value, sigFigs = 4) {
  return Number(value.toPrecision(sigFigs));
}

function findNearestSeriesPos(ohms, table) {
  if (typeof ohms !== 'number' || !Number.isFinite(ohms) || ohms <= 0) {
    throw new Error('E-series value must be a positive finite number');
  }
  const decade = Math.floor(Math.log10(ohms));
  const logTarget = Math.log10(ohms);

  let bestDecade = decade;
  let bestIdx = 0;
  let bestDist = Infinity;

  // Check current decade, plus last element of previous decade and first of next
  const candidates = [
    { d: decade - 1, idx: table.length - 1 },
    ...table.map((_, idx) => ({ d: decade, idx })),
    { d: decade + 1, idx: 0 },
  ];

  for (const c of candidates) {
    const val = table[c.idx] * Math.pow(10, c.d);
    const dist = Math.abs(Math.log10(val) - logTarget);
    if (dist < bestDist) {
      bestDist = dist;
      bestDecade = c.d;
      bestIdx = c.idx;
    }
  }

  return { decade: bestDecade, idx: bestIdx };
}

/**
 * Snap a positive resistance (or component value) to the nearest IEC 60063
 * E24 or E96 standard value using logarithmic distance.
 *
 * @param {number} ohms
 * @param {'E24' | 'E96'} [series='E24']
 * @returns {number}
 */
export function snapToESeries(ohms, series = 'E24') {
  const table = getSeriesTable(series);
  const { decade, idx } = findNearestSeriesPos(ohms, table);
  return cleanSigFigs(table[idx] * Math.pow(10, decade), series.toUpperCase() === 'E96' ? 3 : 2);
}

/**
 * Step a component value by `delta` standard E24/E96 steps (e.g. +1 / -1 for
 * Alt+Wheel inspector stepping), crossing decade boundaries cleanly.
 *
 * @param {number} ohms
 * @param {number} delta Integer step offset
 * @param {'E24' | 'E96'} [series='E24']
 * @returns {number}
 */
export function stepESeries(ohms, delta, series = 'E24') {
  if (typeof delta !== 'number' || !Number.isFinite(delta)) {
    throw new Error('stepESeries: delta must be a finite number');
  }
  const table = getSeriesTable(series);
  const { decade, idx } = findNearestSeriesPos(ohms, table);
  const n = table.length;
  const totalSteps = decade * n + idx + Math.trunc(delta);
  const newDecade = Math.floor(totalSteps / n);
  const newIdx = ((totalSteps % n) + n) % n;
  return cleanSigFigs(table[newIdx] * Math.pow(10, newDecade), series.toUpperCase() === 'E96' ? 3 : 2);
}

function isPosNum(x) {
  return typeof x === 'number' && Number.isFinite(x) && x > 0;
}

function isFiniteNum(x) {
  return typeof x === 'number' && Number.isFinite(x);
}

/**
 * Bidirectional resistive voltage divider calculator.
 *
 * Supported solve modes:
 * - `{ vin, r1, r2 }` → solves `vout`
 * - `{ vin, vout, r1 }` → solves `r2`
 * - `{ vin, vout, r2 }` → solves `r1`
 * - `{ vout, r1, r2 }` → solves `vin`
 * - `{ vin, vout, targetCurrent? }` → solves `r1` and `r2` (default `targetCurrent = 1 mA`)
 *
 * @param {{ vin?: number, vout?: number, r1?: number, r2?: number, targetCurrent?: number }} params
 */
export function calcVoltageDivider(params = {}) {
  let { vin, vout, r1, r2, targetCurrent } = params;
  const hasVin = isFiniteNum(vin);
  const hasVout = isFiniteNum(vout);
  const hasR1 = isPosNum(r1);
  const hasR2 = isPosNum(r2);

  let solved = '';

  if (hasVin && hasR1 && hasR2 && !hasVout) {
    vout = vin * (r2 / (r1 + r2));
    solved = 'vout';
  } else if (hasVout && hasR1 && hasR2 && !hasVin) {
    vin = vout * ((r1 + r2) / r2);
    solved = 'vin';
  } else if (hasVin && hasVout && hasR1 && !hasR2) {
    if (vin === vout || vout === 0 || (vin > 0 && (vout <= 0 || vout >= vin))) {
      throw new Error('calcVoltageDivider: vout must lie strictly between 0 and vin');
    }
    r2 = r1 * (vout / (vin - vout));
    solved = 'r2';
  } else if (hasVin && hasVout && hasR2 && !hasR1) {
    if (vout === 0 || (vin > 0 && (vout <= 0 || vout >= vin))) {
      throw new Error('calcVoltageDivider: vout must lie strictly between 0 and vin');
    }
    r1 = r2 * ((vin - vout) / vout);
    solved = 'r1';
  } else if (hasVin && hasVout && !hasR1 && !hasR2) {
    if (vin <= 0 || vout <= 0 || vout >= vin) {
      throw new Error('calcVoltageDivider: require 0 < vout < vin when solving both r1 and r2');
    }
    const iTarget = isPosNum(targetCurrent) ? targetCurrent : 1e-3;
    const rTotal = vin / iTarget;
    r2 = rTotal * (vout / vin);
    r1 = rTotal - r2;
    solved = 'r1,r2';
  } else if (hasVin && hasVout && hasR1 && hasR2) {
    solved = 'check';
  } else {
    throw new Error('calcVoltageDivider: provide at least { vin, vout } or three of { vin, vout, r1, r2 }');
  }

  const current = vin / (r1 + r2);
  const ratio = r2 / (r1 + r2);
  const rThevenin = (r1 * r2) / (r1 + r2);
  const powerR1 = current * current * r1;
  const powerR2 = current * current * r2;

  const r1E24 = snapToESeries(r1, 'E24');
  const r2E24 = snapToESeries(r2, 'E24');
  const voutE24 = vin * (r2E24 / (r1E24 + r2E24));

  const r1E96 = snapToESeries(r1, 'E96');
  const r2E96 = snapToESeries(r2, 'E96');
  const voutE96 = vin * (r2E96 / (r1E96 + r2E96));

  return {
    solved,
    vin,
    vout,
    r1,
    r2,
    ratio,
    current,
    rThevenin,
    powerR1,
    powerR2,
    r1E24,
    r2E24,
    voutE24,
    r1E96,
    r2E96,
    voutE96,
  };
}

/**
 * Bidirectional first-order RC filter calculator (`fc = 1 / (2πRC)`).
 * Provide any two of `{ r, c, fc }`.
 *
 * @param {{ r?: number, c?: number, fc?: number }} params
 */
export function calcRcFilter(params = {}) {
  let { r, c, fc } = params;
  const hasR = isPosNum(r);
  const hasC = isPosNum(c);
  const hasFc = isPosNum(fc);

  let solved = '';
  if (hasR && hasC && !hasFc) {
    fc = 1 / (2 * Math.PI * r * c);
    solved = 'fc';
  } else if (hasR && hasFc && !hasC) {
    c = 1 / (2 * Math.PI * r * fc);
    solved = 'c';
  } else if (hasC && hasFc && !hasR) {
    r = 1 / (2 * Math.PI * c * fc);
    solved = 'r';
  } else if (hasR && hasC && hasFc) {
    solved = 'check';
  } else {
    throw new Error('calcRcFilter: provide any two positive values from { r, c, fc }');
  }

  const tau = r * c;
  const omegaC = 2 * Math.PI * fc;
  const rE24 = snapToESeries(r, 'E24');
  const rE96 = snapToESeries(r, 'E96');
  const fcE24 = 1 / (2 * Math.PI * rE24 * c);

  return { solved, r, c, fc, tau, omegaC, rE24, rE96, fcE24 };
}

/**
 * Bidirectional second-order LC resonant filter calculator (`f0 = 1 / (2π√(LC))`).
 * Provide any two of `{ l, c, f0 }`.
 *
 * @param {{ l?: number, c?: number, f0?: number }} params
 */
export function calcLcFilter(params = {}) {
  let { l, c, f0 } = params;
  const hasL = isPosNum(l);
  const hasC = isPosNum(c);
  const hasF0 = isPosNum(f0);

  let solved = '';
  if (hasL && hasC && !hasF0) {
    f0 = 1 / (2 * Math.PI * Math.sqrt(l * c));
    solved = 'f0';
  } else if (hasL && hasF0 && !hasC) {
    const w = 2 * Math.PI * f0;
    c = 1 / (w * w * l);
    solved = 'c';
  } else if (hasC && hasF0 && !hasL) {
    const w = 2 * Math.PI * f0;
    l = 1 / (w * w * c);
    solved = 'l';
  } else if (hasL && hasC && hasF0) {
    solved = 'check';
  } else {
    throw new Error('calcLcFilter: provide any two positive values from { l, c, f0 }');
  }

  const z0 = Math.sqrt(l / c);
  const omega0 = 2 * Math.PI * f0;
  return { solved, l, c, f0, z0, omega0 };
}

/**
 * Bidirectional op-amp gain calculator for inverting (`-rFb/rIn`) and
 * non-inverting (`1 + rFb/rIn`) topologies.
 *
 * @param {{ mode?: 'inverting' | 'noninverting', gain?: number, rIn?: number, rFb?: number }} params
 */
export function calcOpAmpGain(params = {}) {
  const mode = params.mode === 'inverting' ? 'inverting' : 'noninverting';
  let { gain, rIn, rFb } = params;

  const hasGain = isFiniteNum(gain);
  const hasRin = isPosNum(rIn);
  const hasRfb = isPosNum(rFb);
  let solved = '';

  if (mode === 'noninverting') {
    if (hasRin && hasRfb && !hasGain) {
      gain = 1 + rFb / rIn;
      solved = 'gain';
    } else if (hasGain && hasRin && !hasRfb) {
      if (gain <= 1) throw new Error('calcOpAmpGain: non-inverting gain must be > 1');
      rFb = rIn * (gain - 1);
      solved = 'rFb';
    } else if (hasGain && hasRfb && !hasRin) {
      if (gain <= 1) throw new Error('calcOpAmpGain: non-inverting gain must be > 1');
      rIn = rFb / (gain - 1);
      solved = 'rIn';
    } else if (hasGain && !hasRin && !hasRfb) {
      if (gain <= 1) throw new Error('calcOpAmpGain: non-inverting gain must be > 1');
      rIn = 10000;
      rFb = rIn * (gain - 1);
      solved = 'rIn,rFb';
    } else if (hasGain && hasRin && hasRfb) {
      solved = 'check';
    } else {
      throw new Error('calcOpAmpGain: provide gain or both rIn and rFb');
    }
  } else {
    // Inverting: accept either negative gain (e.g. -10) or positive magnitude (10)
    const gainMag = hasGain ? Math.abs(gain) : undefined;
    if (hasRin && hasRfb && !hasGain) {
      gain = -(rFb / rIn);
      solved = 'gain';
    } else if (hasGain && hasRin && !hasRfb) {
      if (gainMag <= 0) throw new Error('calcOpAmpGain: inverting gain magnitude must be > 0');
      rFb = rIn * gainMag;
      gain = -gainMag;
      solved = 'rFb';
    } else if (hasGain && hasRfb && !hasRin) {
      if (gainMag <= 0) throw new Error('calcOpAmpGain: inverting gain magnitude must be > 0');
      rIn = rFb / gainMag;
      gain = -gainMag;
      solved = 'rIn';
    } else if (hasGain && !hasRin && !hasRfb) {
      if (gainMag <= 0) throw new Error('calcOpAmpGain: inverting gain magnitude must be > 0');
      rIn = 10000;
      rFb = rIn * gainMag;
      gain = -gainMag;
      solved = 'rIn,rFb';
    } else if (hasGain && hasRin && hasRfb) {
      gain = -Math.abs(gain);
      solved = 'check';
    } else {
      throw new Error('calcOpAmpGain: provide gain or both rIn and rFb');
    }
  }

  const rInE24 = snapToESeries(rIn, 'E24');
  const rFbE24 = snapToESeries(rFb, 'E24');
  const gainE24 = mode === 'noninverting' ? (1 + rFbE24 / rInE24) : -(rFbE24 / rInE24);
  const gainDb = 20 * Math.log10(Math.abs(gain));

  return {
    mode,
    solved,
    gain,
    gainMag: Math.abs(gain),
    gainDb,
    rIn,
    rFb,
    rInE24,
    rFbE24,
    gainE24,
  };
}

/**
 * Bidirectional LED current-limiting resistor calculator.
 *
 * @param {{ vsupply: number, vf?: number, targetMa?: number, r?: number }} params
 */
export function calcLedResistor(params = {}) {
  const { vsupply } = params;
  const vf = isFiniteNum(params.vf) ? params.vf : 2.0;
  if (!isPosNum(vsupply) || vsupply <= vf) {
    throw new Error('calcLedResistor: vsupply must be greater than vf');
  }

  const vDrop = vsupply - vf;
  let r = params.r;
  let targetMa = params.targetMa;
  let solved = '';

  if (isPosNum(r) && !isPosNum(targetMa)) {
    targetMa = (vDrop / r) * 1000;
    solved = 'targetMa';
  } else {
    targetMa = isPosNum(targetMa) ? targetMa : 10;
    r = vDrop / (targetMa / 1000);
    solved = 'r';
  }

  const currentA = targetMa / 1000;
  const powerW = vDrop * currentA;
  const ledPowerW = vf * currentA;
  const rE24 = snapToESeries(r, 'E24');
  const rE96 = snapToESeries(r, 'E96');
  const actualMaE24 = (vDrop / rE24) * 1000;
  const actualPowerE24 = (vDrop * vDrop) / rE24;

  // Standard 2x thermal derating recommendation
  const standardRatings = [0.125, 0.25, 0.5, 1, 2, 5];
  const recommendedPowerRatingW = standardRatings.find((w) => w >= powerW * 2) ?? Math.ceil(powerW * 2);

  return {
    solved,
    vsupply,
    vf,
    vDrop,
    targetMa,
    r,
    rE24,
    rE96,
    actualMaE24,
    powerW,
    actualPowerE24,
    ledPowerW,
    recommendedPowerRatingW,
  };
}

/**
 * Buck / Boost DC-DC switching converter sizing calculator (CCM approximation).
 *
 * @param {{
 *   mode?: 'buck' | 'boost',
 *   vin: number,
 *   vout: number,
 *   fsw?: number,
 *   iLoad?: number,
 *   ripplePct?: number,
 *   vRipplePct?: number,
 * }} params
 */
export function calcBuckBoost(params = {}) {
  const mode = params.mode === 'boost' ? 'boost' : 'buck';
  const { vin, vout } = params;
  const fsw = isPosNum(params.fsw) ? params.fsw : 100e3;
  const iLoad = isPosNum(params.iLoad) ? params.iLoad : 0.5;
  const ripplePct = isPosNum(params.ripplePct) ? params.ripplePct : 30;
  const vRipplePct = isPosNum(params.vRipplePct) ? params.vRipplePct : 1;

  if (!isPosNum(vin) || !isPosNum(vout)) {
    throw new Error('calcBuckBoost: vin and vout must be positive numbers');
  }

  let duty;
  let iInductorAvg;
  let dIL;
  let l;
  let c;
  const vRipple = vout * (vRipplePct / 100);

  if (mode === 'buck') {
    if (vout >= vin) {
      throw new Error('calcBuckBoost: buck mode requires vout < vin');
    }
    duty = vout / vin;
    iInductorAvg = iLoad;
    dIL = iInductorAvg * (ripplePct / 100);
    l = ((vin - vout) * duty) / (fsw * dIL);
    c = dIL / (8 * fsw * vRipple);
  } else {
    if (vout <= vin) {
      throw new Error('calcBuckBoost: boost mode requires vout > vin');
    }
    duty = 1 - vin / vout;
    iInductorAvg = iLoad / (1 - duty);
    dIL = iInductorAvg * (ripplePct / 100);
    l = (vin * duty) / (fsw * dIL);
    c = (iLoad * duty) / (fsw * vRipple);
  }

  const iPeak = iInductorAvg + dIL / 2;
  const rLoad = vout / iLoad;
  const pOut = vout * iLoad;

  return {
    mode,
    vin,
    vout,
    fsw,
    iLoad,
    ripplePct,
    vRipplePct,
    duty,
    iInductorAvg,
    dIL,
    iPeak,
    l,
    c,
    rLoad,
    pOut,
  };
}

/**
 * Generate a valid `cw-circuit-ui` circuit JSON snippet (`{ vcc, parts, wires, measures }`)
 * ready to paste onto the canvas in a single undo step via `Circuit.fromJSON` or merge.
 *
 * @param {'voltage-divider'|'rc-filter'|'lc-filter'|'opamp-gain'|'led-resistor'|'buck-boost'} calcKind
 * @param {object} params Calculator parameters
 * @returns {{
 *   vcc: number,
 *   parts: Array<object>,
 *   wires: Array<object>,
 *   measures: Array<{ name: string, expr: string, target: number, min: number, max: number, unit: string, directive: string }>,
 *   calc: object,
 * }}
 */
export function stampCalculatorCircuit(calcKind, params = {}) {
  const kind = String(calcKind || '').toLowerCase().replace(/_/g, '-');
  const wire = (id, p1, t1, p2, t2) => ({
    id,
    from: { part: p1, terminal: t1 },
    to: { part: p2, terminal: t2 },
  });

  switch (kind) {
    case 'voltage-divider': {
      const calc = calcVoltageDivider(params);
      const r1 = calc.r1E24;
      const r2 = calc.r2E24;
      const vExpected = calc.voutE24;
      return {
        vcc: calc.vin,
        parts: [
          { id: 'V1', kind: 'vsource', params: { volts: calc.vin }, terminals: ['pos', 'neg'], x: 100, y: 180, rotation: 0 },
          { id: 'R1', kind: 'resistor', params: { ohms: r1 }, terminals: ['a', 'b'], x: 240, y: 120, rotation: 0 },
          { id: 'R2', kind: 'resistor', params: { ohms: r2 }, terminals: ['a', 'b'], x: 240, y: 240, rotation: 0 },
          { id: 'GND1', kind: 'gnd', params: {}, terminals: ['gnd'], x: 160, y: 320, rotation: 0 },
        ],
        wires: [
          wire('w1', 'V1', 'pos', 'R1', 'a'),
          wire('w2', 'R1', 'b', 'R2', 'a'),
          wire('w3', 'R2', 'b', 'GND1', 'gnd'),
          wire('w4', 'V1', 'neg', 'GND1', 'gnd'),
        ],
        measures: [
          {
            name: 'vout_dc',
            expr: 'V(R2:a)',
            target: vExpected,
            min: vExpected * 0.95,
            max: vExpected * 1.05,
            unit: 'V',
            directive: `.meas dc vout_dc FIND V(R2:a)`,
          },
        ],
        calc,
      };
    }

    case 'rc-filter': {
      const calc = calcRcFilter(params);
      return {
        vcc: 5,
        parts: [
          { id: 'V1', kind: 'vsource', params: { volts: 1, acMag: 1 }, terminals: ['pos', 'neg'], x: 100, y: 180, rotation: 0 },
          { id: 'R1', kind: 'resistor', params: { ohms: calc.r }, terminals: ['a', 'b'], x: 220, y: 120, rotation: 0 },
          { id: 'C1', kind: 'capacitor', params: { farads: calc.c }, terminals: ['a', 'b'], x: 320, y: 200, rotation: 0 },
          { id: 'GND1', kind: 'gnd', params: {}, terminals: ['gnd'], x: 200, y: 300, rotation: 0 },
        ],
        wires: [
          wire('w1', 'V1', 'pos', 'R1', 'a'),
          wire('w2', 'R1', 'b', 'C1', 'a'),
          wire('w3', 'C1', 'b', 'GND1', 'gnd'),
          wire('w4', 'V1', 'neg', 'GND1', 'gnd'),
        ],
        measures: [
          {
            name: 'fc_3db',
            expr: 'db(V(C1:a))',
            target: calc.fc,
            min: calc.fc * 0.9,
            max: calc.fc * 1.1,
            unit: 'Hz',
            directive: `.meas ac fc_3db WHEN mag(V(C1:a))=0.7071`,
          },
        ],
        calc,
      };
    }

    case 'lc-filter': {
      const calc = calcLcFilter(params);
      return {
        vcc: 5,
        parts: [
          { id: 'V1', kind: 'vsource', params: { volts: 1, acMag: 1 }, terminals: ['pos', 'neg'], x: 100, y: 180, rotation: 0 },
          { id: 'L1', kind: 'inductor', params: { henrys: calc.l }, terminals: ['a', 'b'], x: 220, y: 120, rotation: 0 },
          { id: 'C1', kind: 'capacitor', params: { farads: calc.c }, terminals: ['a', 'b'], x: 340, y: 200, rotation: 0 },
          { id: 'R_LOAD', kind: 'resistor', params: { ohms: Math.round(calc.z0) || 50 }, terminals: ['a', 'b'], x: 440, y: 200, rotation: 0 },
          { id: 'GND1', kind: 'gnd', params: {}, terminals: ['gnd'], x: 240, y: 310, rotation: 0 },
        ],
        wires: [
          wire('w1', 'V1', 'pos', 'L1', 'a'),
          wire('w2', 'L1', 'b', 'C1', 'a'),
          wire('w3', 'C1', 'a', 'R_LOAD', 'a'),
          wire('w4', 'C1', 'b', 'GND1', 'gnd'),
          wire('w5', 'R_LOAD', 'b', 'GND1', 'gnd'),
          wire('w6', 'V1', 'neg', 'GND1', 'gnd'),
        ],
        measures: [
          {
            name: 'f0_resonant',
            expr: 'db(V(C1:a))',
            target: calc.f0,
            min: calc.f0 * 0.9,
            max: calc.f0 * 1.1,
            unit: 'Hz',
            directive: `.meas ac f0_resonant WHEN ph(V(C1:a))=-90`,
          },
        ],
        calc,
      };
    }

    case 'opamp-gain': {
      const calc = calcOpAmpGain(params);
      const isInv = calc.mode === 'inverting';
      const parts = [
        { id: 'V_IN', kind: 'vsource', params: { volts: 0.5 }, terminals: ['pos', 'neg'], x: 80, y: 180, rotation: 0 },
        { id: 'U1', kind: 'opamp', params: {}, terminals: ['inp', 'inn', 'out'], x: 300, y: 180, rotation: 0 },
        { id: 'R_IN', kind: 'resistor', params: { ohms: calc.rInE24 }, terminals: ['a', 'b'], x: 180, y: 220, rotation: 0 },
        { id: 'R_FB', kind: 'resistor', params: { ohms: calc.rFbE24 }, terminals: ['a', 'b'], x: 300, y: 90, rotation: 0 },
        { id: 'GND1', kind: 'gnd', params: {}, terminals: ['gnd'], x: 140, y: 310, rotation: 0 },
      ];
      const wires = isInv
        ? [
            wire('w1', 'V_IN', 'pos', 'R_IN', 'a'),
            wire('w2', 'R_IN', 'b', 'U1', 'inn'),
            wire('w3', 'U1', 'inn', 'R_FB', 'a'),
            wire('w4', 'R_FB', 'b', 'U1', 'out'),
            wire('w5', 'U1', 'inp', 'GND1', 'gnd'),
            wire('w6', 'V_IN', 'neg', 'GND1', 'gnd'),
          ]
        : [
            wire('w1', 'V_IN', 'pos', 'U1', 'inp'),
            wire('w2', 'U1', 'inn', 'R_IN', 'a'),
            wire('w3', 'R_IN', 'b', 'GND1', 'gnd'),
            wire('w4', 'U1', 'inn', 'R_FB', 'a'),
            wire('w5', 'R_FB', 'b', 'U1', 'out'),
            wire('w6', 'V_IN', 'neg', 'GND1', 'gnd'),
          ];
      const expectedVout = 0.5 * calc.gainE24;
      return {
        vcc: 5,
        parts,
        wires,
        measures: [
          {
            name: 'vout_gain',
            expr: 'V(U1:out)/V(V_IN:pos)',
            target: calc.gainE24,
            min: Math.min(calc.gainE24 * 0.95, calc.gainE24 * 1.05),
            max: Math.max(calc.gainE24 * 0.95, calc.gainE24 * 1.05),
            unit: 'V/V',
            directive: `.meas dc vout_gain FIND V(U1:out) PARAM expected=${expectedVout.toFixed(4)}`,
          },
        ],
        calc,
      };
    }

    case 'led-resistor': {
      const calc = calcLedResistor(params);
      return {
        vcc: calc.vsupply,
        parts: [
          { id: 'V1', kind: 'vsource', params: { volts: calc.vsupply }, terminals: ['pos', 'neg'], x: 100, y: 180, rotation: 0 },
          { id: 'R1', kind: 'resistor', params: { ohms: calc.rE24, maxPowerW: calc.recommendedPowerRatingW }, terminals: ['a', 'b'], x: 220, y: 120, rotation: 0 },
          { id: 'LED1', kind: 'led', params: { vf: calc.vf, color: params.color || 'red' }, terminals: ['anode', 'cathode'], x: 320, y: 200, rotation: 0 },
          { id: 'GND1', kind: 'gnd', params: {}, terminals: ['gnd'], x: 200, y: 300, rotation: 0 },
        ],
        wires: [
          wire('w1', 'V1', 'pos', 'R1', 'a'),
          wire('w2', 'R1', 'b', 'LED1', 'anode'),
          wire('w3', 'LED1', 'cathode', 'GND1', 'gnd'),
          wire('w4', 'V1', 'neg', 'GND1', 'gnd'),
        ],
        measures: [
          {
            name: 'i_led_ma',
            expr: 'I(R1)*1000',
            target: calc.actualMaE24,
            min: calc.actualMaE24 * 0.9,
            max: calc.actualMaE24 * 1.1,
            unit: 'mA',
            directive: `.meas dc i_led FIND I(R1)`,
          },
        ],
        calc,
      };
    }

    case 'buck-boost': {
      const calc = calcBuckBoost(params);
      const isBuck = calc.mode === 'buck';
      const parts = [
        { id: 'V_IN', kind: 'vsource', params: { volts: calc.vin }, terminals: ['pos', 'neg'], x: 80, y: 180, rotation: 0 },
        { id: 'M1', kind: 'nmos', params: {}, terminals: ['gate', 'drain', 'source'], x: 180, y: 120, rotation: 0 },
        { id: 'D1', kind: 'diode', params: { vf: 0.4 }, terminals: ['anode', 'cathode'], x: 240, y: 220, rotation: 0 },
        { id: 'L1', kind: 'inductor', params: { henrys: calc.l }, terminals: ['a', 'b'], x: 300, y: 120, rotation: 0 },
        { id: 'C_OUT', kind: 'capacitor', params: { farads: calc.c }, terminals: ['a', 'b'], x: 400, y: 200, rotation: 0 },
        { id: 'R_LOAD', kind: 'resistor', params: { ohms: calc.rLoad }, terminals: ['a', 'b'], x: 480, y: 200, rotation: 0 },
        { id: 'GND1', kind: 'gnd', params: {}, terminals: ['gnd'], x: 260, y: 320, rotation: 0 },
      ];
      const wires = isBuck
        ? [
            wire('w1', 'V_IN', 'pos', 'M1', 'drain'),
            wire('w2', 'M1', 'source', 'L1', 'a'),
            wire('w3', 'D1', 'cathode', 'L1', 'a'),
            wire('w4', 'D1', 'anode', 'GND1', 'gnd'),
            wire('w5', 'L1', 'b', 'C_OUT', 'a'),
            wire('w6', 'C_OUT', 'a', 'R_LOAD', 'a'),
            wire('w7', 'C_OUT', 'b', 'GND1', 'gnd'),
            wire('w8', 'R_LOAD', 'b', 'GND1', 'gnd'),
            wire('w9', 'V_IN', 'neg', 'GND1', 'gnd'),
          ]
        : [
            wire('w1', 'V_IN', 'pos', 'L1', 'a'),
            wire('w2', 'L1', 'b', 'M1', 'drain'),
            wire('w3', 'M1', 'source', 'GND1', 'gnd'),
            wire('w4', 'L1', 'b', 'D1', 'anode'),
            wire('w5', 'D1', 'cathode', 'C_OUT', 'a'),
            wire('w6', 'C_OUT', 'a', 'R_LOAD', 'a'),
            wire('w7', 'C_OUT', 'b', 'GND1', 'gnd'),
            wire('w8', 'R_LOAD', 'b', 'GND1', 'gnd'),
            wire('w9', 'V_IN', 'neg', 'GND1', 'gnd'),
          ];
      return {
        vcc: calc.vin,
        parts,
        wires,
        measures: [
          {
            name: 'vout_avg',
            expr: 'avg(V(C_OUT:a))',
            target: calc.vout,
            min: calc.vout * 0.95,
            max: calc.vout * 1.05,
            unit: 'V',
            directive: `.meas tran vout_avg AVG V(C_OUT:a)`,
          },
        ],
        calc,
      };
    }

    default:
      throw new Error(`stampCalculatorCircuit: unsupported calculator kind "${calcKind}"`);
  }
}
