/**
 * Spectrum analysis & CSP-safe waveform math (UI-SIGNALS-SPECTRUM):
 * - Pure JS Radix-2 Cooley–Tukey FFT with Hann, Blackman, and Rectangular windows
 * - Spectral quality metrics: fundamental, THD (dB & %), SNR, SINAD, SFDR, ENOB,
 *   and harmonic table
 * - Zero-eval / zero-Function recursive-descent waveform expression evaluator
 *   supporting V(a) - V(b), V(out)*I(r1), abs(), sqrt(), db(), deriv(), integ()
 *
 * Zero dependencies; safe in both browser and Node.js.
 * @module
 */

const DB_FLOOR = 1e-15;

const WINDOW_FNS = Object.freeze({
  rect: () => 1,
  hann: (i, n) => 0.5 * (1 - Math.cos((2 * Math.PI * i) / n)),
  blackman: (i, n) =>
    0.42 - 0.5 * Math.cos((2 * Math.PI * i) / n) + 0.08 * Math.cos((4 * Math.PI * i) / n),
});

const WINDOW_LOBE_RADIUS = Object.freeze({
  rect: 0,
  hann: 2,
  blackman: 3,
});

function nextPow2(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * In-place radix-2 Cooley–Tukey FFT.
 * @param {Float64Array} re
 * @param {Float64Array} im
 */
function radix2FftInPlace(re, im) {
  const n = re.length;
  if (n <= 1) return;

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let tmp = re[i]; re[i] = re[j]; re[j] = tmp;
      tmp = im[i]; im[i] = im[j]; im[j] = tmp;
    }
  }

  // Butterfly stages
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const tRe = re[i + k + half] * wRe - im[i + k + half] * wIm;
        const tIm = re[i + k + half] * wIm + im[i + k + half] * wRe;

        re[i + k] = uRe + tRe;
        im[i + k] = uIm + tIm;
        re[i + k + half] = uRe - tRe;
        im[i + k + half] = uIm - tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
}

/**
 * Compute a single-sided Radix-2 Cooley–Tukey FFT of a real-valued time series.
 *
 * Non-power-of-two sample arrays are zero-padded to the next power of two.
 * Single-sided peak amplitudes are normalized by the window's coherent gain so
 * a pure sine of amplitude `A` on a bin center reports `magnitude ≈ A`.
 *
 * @param {ArrayLike<number>} samples
 * @param {number} sampleRate Sampling frequency in Hz (> 0)
 * @param {{ window?: 'hann' | 'blackman' | 'rect' }} [options]
 * @returns {{
 *   fftSize: number,
 *   inputLength: number,
 *   sampleRate: number,
 *   window: 'hann' | 'blackman' | 'rect',
 *   binWidthHz: number,
 *   coherentGain: number,
 *   enbw: number,
 *   frequencies: Float64Array,
 *   magnitudes: Float64Array,
 *   magnitudesDb: Float64Array,
 *   phases: Float64Array,
 *   real: Float64Array,
 *   imag: Float64Array,
 * }}
 */
export function computeFft(samples, sampleRate, options = {}) {
  if (!samples || typeof samples.length !== 'number' || samples.length < 2) {
    throw new Error('computeFft: samples must contain at least 2 numeric values');
  }
  if (typeof sampleRate !== 'number' || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error('computeFft: sampleRate must be a positive finite number');
  }

  const windowName = options.window ?? 'hann';
  const winFn = WINDOW_FNS[windowName];
  if (!winFn) {
    throw new Error(`computeFft: unsupported window "${windowName}" (expected 'hann', 'blackman', or 'rect')`);
  }

  const inputLength = samples.length;
  const fftSize = nextPow2(inputLength);
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);

  let winSum = 0;
  let winSqSum = 0;
  for (let i = 0; i < inputLength; i++) {
    const x = samples[i];
    if (typeof x !== 'number' || !Number.isFinite(x)) {
      throw new Error(`computeFft: non-finite sample at index ${i}`);
    }
    const w = winFn(i, inputLength);
    re[i] = x * w;
    winSum += w;
    winSqSum += w * w;
  }

  radix2FftInPlace(re, im);

  const coherentGain = winSum / inputLength;
  const enbw = inputLength * winSqSum / (winSum * winSum);
  const halfBins = (fftSize >> 1) + 1;
  const binWidthHz = sampleRate / fftSize;

  const frequencies = new Float64Array(halfBins);
  const magnitudes = new Float64Array(halfBins);
  const magnitudesDb = new Float64Array(halfBins);
  const phases = new Float64Array(halfBins);
  const real = new Float64Array(halfBins);
  const imag = new Float64Array(halfBins);

  for (let k = 0; k < halfBins; k++) {
    frequencies[k] = k * binWidthHz;
    real[k] = re[k];
    imag[k] = im[k];
    const rawMag = Math.hypot(re[k], im[k]);
    // DC and Nyquist appear once; interior bins represent +/- frequency pairs
    const scale = (k === 0 || k === halfBins - 1) ? (1 / winSum) : (2 / winSum);
    const mag = rawMag * scale;
    magnitudes[k] = mag;
    magnitudesDb[k] = 20 * Math.log10(Math.max(mag, DB_FLOOR));
    phases[k] = Math.atan2(im[k], re[k]);
  }

  return {
    fftSize,
    inputLength,
    sampleRate,
    window: windowName,
    binWidthHz,
    coherentGain,
    enbw,
    frequencies,
    magnitudes,
    magnitudesDb,
    phases,
    real,
    imag,
  };
}

/**
 * Compute spectral quality metrics (fundamental, THD, SNR, SINAD, SFDR, ENOB,
 * and harmonic table) for a real-valued time series.
 *
 * @param {ArrayLike<number>} samples
 * @param {number} sampleRate Sampling frequency in Hz
 * @param {{ window?: 'hann' | 'blackman' | 'rect', maxHarmonics?: number }} [options]
 * @returns {{
 *   fundamentalHz: number,
 *   fundamentalBin: number,
 *   fundamentalMag: number,
 *   thdDb: number,
 *   thdPct: number,
 *   snrDb: number,
 *   sinadDb: number,
 *   sfdrDb: number,
 *   enob: number,
 *   harmonics: Array<{
 *     order: number,
 *     bin: number,
 *     frequencyHz: number,
 *     magnitude: number,
 *     magnitudeDb: number,
 *     relativeDb: number,
 *   }>,
 *   fft: ReturnType<typeof computeFft>,
 * }}
 */
export function analyzeSpectrum(samples, sampleRate, options = {}) {
  const fft = computeFft(samples, sampleRate, options);
  const maxHarmonics = Math.max(2, Math.floor(options.maxHarmonics ?? 10));
  const lobeRadius = WINDOW_LOBE_RADIUS[fft.window] ?? 2;
  const dcSkip = lobeRadius;

  const { real, imag, frequencies, magnitudes, magnitudesDb, binWidthHz } = fft;
  const halfBins = frequencies.length;
  const nyquistBin = halfBins - 1;

  // One-sided bin power (Parseval-consistent weights: interior = 2, DC/Nyquist = 1)
  const binPower = new Float64Array(halfBins);
  for (let k = 0; k < halfBins; k++) {
    const p = real[k] * real[k] + imag[k] * imag[k];
    binPower[k] = (k === 0 || k === nyquistBin) ? p : 2 * p;
  }

  // Locate fundamental peak outside DC skirt
  let fundBin = Math.min(dcSkip + 1, nyquistBin - 1);
  let bestPower = -1;
  for (let k = dcSkip + 1; k < nyquistBin; k++) {
    if (binPower[k] > bestPower) {
      bestPower = binPower[k];
      fundBin = k;
    }
  }

  // Parabolic interpolation on log-magnitude for refined frequency estimate
  let refinedBin = fundBin;
  if (fundBin > 1 && fundBin < nyquistBin - 1) {
    const a = magnitudesDb[fundBin - 1];
    const b = magnitudesDb[fundBin];
    const c = magnitudesDb[fundBin + 1];
    const denom = a - 2 * b + c;
    if (Math.abs(denom) > 1e-12) {
      const delta = 0.5 * (a - c) / denom;
      if (Math.abs(delta) <= 0.5) refinedBin = fundBin + delta;
    }
  }
  const fundamentalHz = refinedBin * binWidthHz;
  const fundamentalMag = magnitudes[fundBin];

  // Track claimed bins (DC skirt, fundamental lobe, harmonic lobes)
  const claimed = new Uint8Array(halfBins);
  for (let k = 0; k <= Math.min(dcSkip, nyquistBin); k++) claimed[k] = 1;

  // Fundamental power across its window main lobe
  let fundPower = 0;
  const fLo = Math.max(dcSkip + 1, fundBin - lobeRadius);
  const fHi = Math.min(nyquistBin, fundBin + lobeRadius);
  for (let k = fLo; k <= fHi; k++) {
    fundPower += binPower[k];
    claimed[k] = 1;
  }

  const harmonics = [
    {
      order: 1,
      bin: fundBin,
      frequencyHz: fundamentalHz,
      magnitude: fundamentalMag,
      magnitudeDb: magnitudesDb[fundBin],
      relativeDb: 0,
    },
  ];

  // Harmonics h = 2 .. maxHarmonics (in-band only)
  let harmPower = 0;
  for (let h = 2; h <= maxHarmonics; h++) {
    const targetBin = Math.round(h * refinedBin);
    if (targetBin <= dcSkip || targetBin >= nyquistBin) continue;

    // Refine local peak within +/- 1 bin
    let peakBin = targetBin;
    for (let k = Math.max(dcSkip + 1, targetBin - 1); k <= Math.min(nyquistBin - 1, targetBin + 1); k++) {
      if (!claimed[k] && binPower[k] > binPower[peakBin]) peakBin = k;
    }

    let hPower = 0;
    const hLo = Math.max(dcSkip + 1, peakBin - lobeRadius);
    const hHi = Math.min(nyquistBin, peakBin + lobeRadius);
    for (let k = hLo; k <= hHi; k++) {
      if (!claimed[k]) {
        hPower += binPower[k];
        claimed[k] = 1;
      }
    }

    harmPower += hPower;
    const hMag = magnitudes[peakBin];
    const relDb = fundPower > 0 && hPower > 0
      ? 10 * Math.log10(hPower / fundPower)
      : (fundamentalMag > 0 ? 20 * Math.log10(Math.max(hMag, DB_FLOOR) / fundamentalMag) : -Infinity);

    harmonics.push({
      order: h,
      bin: peakBin,
      frequencyHz: frequencies[peakBin],
      magnitude: hMag,
      magnitudeDb: magnitudesDb[peakBin],
      relativeDb: relDb,
    });
  }

  // Remaining unclaimed bins contribute to noise power
  let noisePower = 0;
  for (let k = dcSkip + 1; k <= nyquistBin; k++) {
    if (!claimed[k]) noisePower += binPower[k];
  }

  // Highest non-fundamental, non-DC spur for SFDR
  let maxSpurPower = 0;
  for (let k = dcSkip + 1; k <= nyquistBin; k++) {
    if (k >= fLo && k <= fHi) continue;
    if (binPower[k] > maxSpurPower) maxSpurPower = binPower[k];
  }

  const thdRatio = fundPower > 0 ? Math.sqrt(harmPower / fundPower) : 0;
  const thdPct = thdRatio * 100;
  const thdDb = (fundPower > 0 && harmPower > 0) ? 10 * Math.log10(harmPower / fundPower) : -Infinity;
  const snrDb = (fundPower > 0 && noisePower > 0) ? 10 * Math.log10(fundPower / noisePower) : Infinity;
  const totalDistNoise = harmPower + noisePower;
  const sinadDb = (fundPower > 0 && totalDistNoise > 0)
    ? 10 * Math.log10(fundPower / totalDistNoise)
    : Infinity;
  const sfdrDb = (binPower[fundBin] > 0 && maxSpurPower > 0)
    ? 10 * Math.log10(binPower[fundBin] / maxSpurPower)
    : Infinity;
  const enob = Number.isFinite(sinadDb) ? (sinadDb - 1.76) / 6.02 : Infinity;

  return {
    fundamentalHz,
    fundamentalBin: fundBin,
    fundamentalMag,
    thdDb,
    thdPct,
    snrDb,
    sinadDb,
    sfdrDb,
    enob,
    harmonics,
    fft,
  };
}

// ── CSP-Safe Waveform Math Expression Evaluator ─────────────────────────────
// Zero eval(), zero new Function(): hand-written tokenizer + recursive descent.

function tokenizeExpr(src) {
  const tokens = [];
  let i = 0;
  const n = src.length;

  while (i < n) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Number literal (integer, decimal, scientific notation)
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < n && /[0-9]/.test(src[i + 1]))) {
      const start = i;
      while (i < n && /[0-9]/.test(src[i])) i++;
      if (i < n && src[i] === '.') {
        i++;
        while (i < n && /[0-9]/.test(src[i])) i++;
      }
      if (i < n && (src[i] === 'e' || src[i] === 'E')) {
        let j = i + 1;
        if (j < n && (src[j] === '+' || src[j] === '-')) j++;
        if (j < n && /[0-9]/.test(src[j])) {
          i = j;
          while (i < n && /[0-9]/.test(src[i])) i++;
        }
      }
      const raw = src.slice(start, i);
      const num = Number(raw);
      if (!Number.isFinite(num)) {
        throw new Error(`evaluateWaveformExpr: invalid number "${raw}"`);
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }

    // Identifier (function name, V/I/P probe, constant, or bare trace name)
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < n && /[A-Za-z0-9_.:$]/.test(src[i])) i++;
      tokens.push({ type: 'ident', value: src.slice(start, i) });
      continue;
    }

    // Two-character power operator **
    if (ch === '*' && src[i + 1] === '*') {
      tokens.push({ type: 'op', value: '^' });
      i += 2;
      continue;
    }

    if ('+-*/^(),'.includes(ch)) {
      tokens.push({
        type: ch === '(' ? 'lparen' : ch === ')' ? 'rparen' : ch === ',' ? 'comma' : 'op',
        value: ch,
      });
      i++;
      continue;
    }

    throw new Error(`evaluateWaveformExpr: unexpected character "${ch}" at position ${i}`);
  }

  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

function getTraceFromMap(traces, key) {
  if (!traces) return undefined;
  if (traces instanceof Map) {
    if (traces.has(key)) return traces.get(key);
    const lower = key.toLowerCase();
    for (const [k, v] of traces.entries()) {
      if (String(k).toLowerCase() === lower) return v;
    }
    return undefined;
  }
  if (Object.prototype.hasOwnProperty.call(traces, key)) return traces[key];
  const lower = key.toLowerCase();
  for (const k of Object.keys(traces)) {
    if (k.toLowerCase() === lower) return traces[k];
  }
  return undefined;
}

function toFloat64Array(arr, name) {
  if (arr instanceof Float64Array) return arr;
  if (ArrayBuffer.isView(arr) || Array.isArray(arr)) {
    return Float64Array.from(arr);
  }
  throw new Error(`evaluateWaveformExpr: trace "${name}" is not an array`);
}

function inferTraceLength(traces) {
  if (!traces) return 1;
  const values = traces instanceof Map ? [...traces.values()] : Object.values(traces);
  for (const v of values) {
    if (Array.isArray(v) || ArrayBuffer.isView(v)) {
      if (v.length > 0) return v.length;
    }
  }
  return 1;
}

function resolveDt(traces, options) {
  if (typeof options.dt === 'number' && Number.isFinite(options.dt) && options.dt > 0) {
    return { dt: options.dt, time: null };
  }
  if (typeof options.sampleRate === 'number' && Number.isFinite(options.sampleRate) && options.sampleRate > 0) {
    return { dt: 1 / options.sampleRate, time: null };
  }
  const timeTrace = getTraceFromMap(traces, 'time') ?? getTraceFromMap(traces, 't');
  if (timeTrace && timeTrace.length >= 2) {
    return { dt: null, time: toFloat64Array(timeTrace, 'time') };
  }
  return { dt: 1, time: null };
}

function asArray(val, len) {
  if (val instanceof Float64Array) return val;
  const out = new Float64Array(len);
  out.fill(val);
  return out;
}

function applyBinary(op, left, right, len) {
  const lIsNum = typeof left === 'number';
  const rIsNum = typeof right === 'number';
  if (lIsNum && rIsNum) {
    switch (op) {
      case '+': return left + right;
      case '-': return left - right;
      case '*': return left * right;
      case '/': return left / right;
      case '^': return Math.pow(left, right);
    }
  }
  const a = asArray(left, len);
  const b = asArray(right, len);
  const n = Math.min(a.length, b.length);
  const out = new Float64Array(n);
  switch (op) {
    case '+': for (let i = 0; i < n; i++) out[i] = a[i] + b[i]; break;
    case '-': for (let i = 0; i < n; i++) out[i] = a[i] - b[i]; break;
    case '*': for (let i = 0; i < n; i++) out[i] = a[i] * b[i]; break;
    case '/': for (let i = 0; i < n; i++) out[i] = a[i] / b[i]; break;
    case '^': for (let i = 0; i < n; i++) out[i] = Math.pow(a[i], b[i]); break;
  }
  return out;
}

function applyUnaryMath(val, fn, len) {
  if (typeof val === 'number') return fn(val);
  const out = new Float64Array(val.length);
  for (let i = 0; i < val.length; i++) out[i] = fn(val[i]);
  return out;
}

function computeDerivative(val, len, dtInfo) {
  const arr = asArray(val, len);
  const n = arr.length;
  const out = new Float64Array(n);
  if (n < 2) return out;

  const { dt, time } = dtInfo;
  if (time && time.length >= n) {
    out[0] = (arr[1] - arr[0]) / (time[1] - time[0]);
    for (let i = 1; i < n - 1; i++) {
      out[i] = (arr[i + 1] - arr[i - 1]) / (time[i + 1] - time[i - 1]);
    }
    out[n - 1] = (arr[n - 1] - arr[n - 2]) / (time[n - 1] - time[n - 2]);
  } else {
    out[0] = (arr[1] - arr[0]) / dt;
    for (let i = 1; i < n - 1; i++) {
      out[i] = (arr[i + 1] - arr[i - 1]) / (2 * dt);
    }
    out[n - 1] = (arr[n - 1] - arr[n - 2]) / dt;
  }
  return out;
}

function computeIntegral(val, len, dtInfo) {
  const arr = asArray(val, len);
  const n = arr.length;
  const out = new Float64Array(n);
  if (n === 0) return out;
  out[0] = 0;

  const { dt, time } = dtInfo;
  if (time && time.length >= n) {
    for (let i = 1; i < n; i++) {
      out[i] = out[i - 1] + 0.5 * (arr[i] + arr[i - 1]) * (time[i] - time[i - 1]);
    }
  } else {
    for (let i = 1; i < n; i++) {
      out[i] = out[i - 1] + 0.5 * (arr[i] + arr[i - 1]) * dt;
    }
  }
  return out;
}

/**
 * Evaluate a waveform math expression safely without `eval` or `new Function`.
 *
 * Supported syntax:
 * - Probes: `V(node)`, `V(n1, n2)` (differential), `I(part)`, `P(part)`
 * - Arithmetic: `+`, `-`, `*`, `/`, `^` / `**`, unary `+/-`, parentheses
 * - Functions: `abs`, `sqrt`, `db`, `log10`, `ln`, `exp`, `sin`, `cos`,
 *   `min`, `max`, `deriv`, `integ`, `rms`, `avg`
 * - Constants: `pi`, `e`
 *
 * @param {string} expr
 * @param {Map<string, ArrayLike<number>>|Record<string, ArrayLike<number>>} traces
 * @param {{ dt?: number, sampleRate?: number }} [options]
 * @returns {Float64Array}
 */
export function evaluateWaveformExpr(expr, traces = {}, options = {}) {
  if (typeof expr !== 'string' || !expr.trim()) {
    throw new Error('evaluateWaveformExpr: expression must be a non-empty string');
  }

  const tokens = tokenizeExpr(expr);
  const len = inferTraceLength(traces);
  const dtInfo = resolveDt(traces, options);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function lookupProbe(kind, argName) {
    const key1 = `${kind}(${argName})`;
    const found = getTraceFromMap(traces, key1)
      ?? getTraceFromMap(traces, `${kind.toUpperCase()}(${argName})`)
      ?? getTraceFromMap(traces, `${kind.toLowerCase()}(${argName})`)
      ?? getTraceFromMap(traces, argName);
    if (found === undefined) {
      throw new Error(`evaluateWaveformExpr: unknown trace "${key1}"`);
    }
    return toFloat64Array(found, key1);
  }

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMulDiv();
      left = applyBinary(op, left, right, len);
    }
    return left;
  }

  function parseMulDiv() {
    let left = parsePower();
    while (peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parsePower();
      left = applyBinary(op, left, right, len);
    }
    return left;
  }

  function parsePower() {
    const base = parseUnary();
    if (peek().type === 'op' && peek().value === '^') {
      consume();
      const exp = parsePower(); // right-associative
      return applyBinary('^', base, exp, len);
    }
    return base;
  }

  function parseUnary() {
    if (peek().type === 'op' && peek().value === '+') {
      consume();
      return parseUnary();
    }
    if (peek().type === 'op' && peek().value === '-') {
      consume();
      const v = parseUnary();
      return applyUnaryMath(v, (x) => -x, len);
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'lparen') {
      consume();
      const inner = parseAddSub();
      if (peek().type !== 'rparen') {
        throw new Error('evaluateWaveformExpr: missing closing parenthesis ")"');
      }
      consume();
      return inner;
    }

    if (tok.type === 'ident') {
      const name = consume().value;
      const lower = name.toLowerCase();

      // Function call or probe V(...), I(...), P(...)
      if (peek().type === 'lparen') {
        consume(); // '('

        if (lower === 'v' || lower === 'i' || lower === 'p') {
          const arg1Tok = peek();
          if (arg1Tok.type !== 'ident' && arg1Tok.type !== 'number') {
            throw new Error(`evaluateWaveformExpr: expected node/part name inside ${name}(...)`);
          }
          const arg1 = String(consume().value);
          if (lower === 'v' && peek().type === 'comma') {
            consume(); // ','
            const arg2Tok = peek();
            if (arg2Tok.type !== 'ident' && arg2Tok.type !== 'number') {
              throw new Error('evaluateWaveformExpr: expected second node name in V(a, b)');
            }
            const arg2 = String(consume().value);
            if (peek().type !== 'rparen') {
              throw new Error('evaluateWaveformExpr: expected ")" after V(a, b)');
            }
            consume();
            const v1 = lookupProbe('V', arg1);
            const v2 = lookupProbe('V', arg2);
            return applyBinary('-', v1, v2, len);
          }
          if (peek().type !== 'rparen') {
            throw new Error(`evaluateWaveformExpr: expected ")" after ${name}(${arg1})`);
          }
          consume();
          return lookupProbe(name.toUpperCase(), arg1);
        }

        // Standard math / waveform function arguments
        const args = [];
        if (peek().type !== 'rparen') {
          args.push(parseAddSub());
          while (peek().type === 'comma') {
            consume();
            args.push(parseAddSub());
          }
        }
        if (peek().type !== 'rparen') {
          throw new Error(`evaluateWaveformExpr: expected ")" for function "${name}"`);
        }
        consume();
        return evalFunction(lower, args);
      }

      // Constants
      if (lower === 'pi') return Math.PI;
      if (lower === 'e') return Math.E;

      // Bare trace identifier
      const direct = getTraceFromMap(traces, name);
      if (direct !== undefined) return toFloat64Array(direct, name);

      throw new Error(`evaluateWaveformExpr: unknown identifier "${name}"`);
    }

    throw new Error(`evaluateWaveformExpr: unexpected token "${tok.value || tok.type}"`);
  }

  function evalFunction(name, args) {
    const requireArity = (expected) => {
      if (args.length !== expected) {
        throw new Error(`evaluateWaveformExpr: ${name}() expects ${expected} argument(s), got ${args.length}`);
      }
    };

    switch (name) {
      case 'abs':
        requireArity(1);
        return applyUnaryMath(args[0], Math.abs, len);
      case 'sqrt':
        requireArity(1);
        return applyUnaryMath(args[0], Math.sqrt, len);
      case 'db':
        requireArity(1);
        return applyUnaryMath(args[0], (x) => 20 * Math.log10(Math.max(Math.abs(x), DB_FLOOR)), len);
      case 'log10':
        requireArity(1);
        return applyUnaryMath(args[0], Math.log10, len);
      case 'ln':
        requireArity(1);
        return applyUnaryMath(args[0], Math.log, len);
      case 'exp':
        requireArity(1);
        return applyUnaryMath(args[0], Math.exp, len);
      case 'sin':
        requireArity(1);
        return applyUnaryMath(args[0], Math.sin, len);
      case 'cos':
        requireArity(1);
        return applyUnaryMath(args[0], Math.cos, len);
      case 'min': {
        requireArity(2);
        const a = asArray(args[0], len);
        const b = asArray(args[1], len);
        const out = new Float64Array(Math.min(a.length, b.length));
        for (let i = 0; i < out.length; i++) out[i] = Math.min(a[i], b[i]);
        return out;
      }
      case 'max': {
        requireArity(2);
        const a = asArray(args[0], len);
        const b = asArray(args[1], len);
        const out = new Float64Array(Math.min(a.length, b.length));
        for (let i = 0; i < out.length; i++) out[i] = Math.max(a[i], b[i]);
        return out;
      }
      case 'deriv':
        requireArity(1);
        return computeDerivative(args[0], len, dtInfo);
      case 'integ':
        requireArity(1);
        return computeIntegral(args[0], len, dtInfo);
      case 'avg': {
        requireArity(1);
        const a = asArray(args[0], len);
        let sum = 0;
        for (let i = 0; i < a.length; i++) sum += a[i];
        return a.length > 0 ? sum / a.length : 0;
      }
      case 'rms': {
        requireArity(1);
        const a = asArray(args[0], len);
        let sq = 0;
        for (let i = 0; i < a.length; i++) sq += a[i] * a[i];
        return a.length > 0 ? Math.sqrt(sq / a.length) : 0;
      }
      default:
        throw new Error(`evaluateWaveformExpr: unsupported function "${name}"`);
    }
  }

  const result = parseAddSub();
  if (peek().type !== 'eof') {
    throw new Error(`evaluateWaveformExpr: unexpected trailing token "${peek().value}"`);
  }

  return asArray(result, len);
}
