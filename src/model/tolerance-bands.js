/**
 * Live Tolerance-Band Envelope Shading helpers (UI-TOLERANCE-BANDS):
 * - Deterministic worst-case tolerance corner parameter set generation
 *   for resistors, capacitors, inductors, and explicitly toleranced parts
 * - Per-sample min/max/nominal/spread envelope computation across corner traces
 * - SVG <polygon points="..."> generator for shading tolerance bands behind scope traces
 *
 * Zero dependencies; safe in both browser and Node.js.
 * @module
 */

/** Default relative tolerances (fractional) when a passive part omits an explicit tolerance. */
export const DEFAULT_TOLERANCES = Object.freeze({
  resistor: 0.05,
  potentiometer: 0.10,
  capacitor: 0.10,
  inductor: 0.10,
});

const PASSIVE_PARAM_KEYS = Object.freeze({
  resistor: ['ohms', 'resistance', 'value'],
  potentiometer: ['ohms', 'resistance', 'value'],
  capacitor: ['farads', 'capacitance', 'value'],
  inductor: ['henries', 'inductance', 'value'],
});

const FALLBACK_PARAM_KEYS = Object.freeze([
  'value', 'ohms', 'resistance', 'farads', 'capacitance', 'henries', 'inductance',
  'volts', 'amps', 'gain', 'beta',
]);

/**
 * Parse a tolerance specification into a fractional tolerance in (0, 0.99].
 * Returns `null` if unspecified, or `0` if explicitly zero.
 *
 * Accepts:
 * - `tolerancePct`: number or string (always interpreted as percent, e.g. `5` -> `0.05`)
 * - `tolerance`: fractional number `(0, 1)` (e.g. `0.05` -> `0.05`), percentage number `>= 1`
 *   (e.g. `5` -> `0.05`), or string like `"5%"`, `"±1%"`, `"0.05"`
 *
 * @param {object} part
 * @param {Record<string, number>} defaultTolerances
 * @returns {number | null}
 */
function resolvePartTolerance(part, defaultTolerances) {
  const params = part?.params && typeof part.params === 'object' ? part.params : {};
  const rawPct = params.tolerancePct ?? part?.tolerancePct;
  if (rawPct !== undefined && rawPct !== null && rawPct !== '') {
    const cleaned = typeof rawPct === 'string' ? rawPct.replace(/[±%+\s]/g, '') : rawPct;
    const num = Number(cleaned);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.min(0.99, num / 100);
  }

  const rawTol = params.tolerance ?? part?.tolerance;
  if (rawTol !== undefined && rawTol !== null && rawTol !== '') {
    if (typeof rawTol === 'string') {
      const trimmed = rawTol.trim();
      const isPct = trimmed.includes('%');
      const cleaned = trimmed.replace(/[±%+\s]/g, '');
      const num = Number(cleaned);
      if (!Number.isFinite(num) || num <= 0) return 0;
      const frac = (isPct || num >= 1) ? num / 100 : num;
      return Math.min(0.99, frac);
    }
    if (typeof rawTol === 'number') {
      if (!Number.isFinite(rawTol) || rawTol <= 0) return 0;
      const frac = rawTol >= 1 ? rawTol / 100 : rawTol;
      return Math.min(0.99, frac);
    }
  }

  const kind = String(part?.kind || '').toLowerCase();
  const def = defaultTolerances?.[kind];
  if (typeof def === 'number' && Number.isFinite(def) && def > 0) {
    return Math.min(0.99, def);
  }
  return null;
}

/**
 * Locate the primary numeric value and parameter key for a part.
 *
 * @param {object} part
 * @returns {{ key: string, value: number } | null}
 */
function resolvePrimaryParam(part) {
  const kind = String(part?.kind || '').toLowerCase();
  const keys = PASSIVE_PARAM_KEYS[kind] ?? FALLBACK_PARAM_KEYS;
  const params = part?.params && typeof part.params === 'object' ? part.params : null;

  if (params) {
    for (const key of keys) {
      const v = params[key];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        return { key, value: v };
      }
    }
  }
  for (const key of keys) {
    const v = part?.[key];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      return { key, value: v };
    }
  }
  return null;
}

function formatPct(tol) {
  const pct = tol * 100;
  const rounded = Number(pct.toFixed(2));
  return `${rounded}%`;
}

function makeCornerEntry(id, items, signs, isNominal = false) {
  const signMap = {};
  const overrides = {};
  const values = {};
  const labelParts = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const sign = signs[i];
    const factor = 1 + sign * item.tolerance;
    const val = item.nominal * factor;
    signMap[item.id] = sign;
    values[item.id] = val;
    overrides[item.id] = {
      param: item.param,
      nominal: item.nominal,
      value: val,
      tolerance: item.tolerance,
      sign,
    };
    if (!isNominal && sign !== 0) {
      labelParts.push(`${item.id}:${sign > 0 ? '+' : '-'}${formatPct(item.tolerance)}`);
    }
  }

  return {
    id,
    label: isNominal ? 'Nominal' : (labelParts.join(', ') || id),
    isNominal,
    signs: signMap,
    overrides,
    values,
  };
}

/**
 * Generate deterministic worst-case tolerance corner parameter combinations
 * (min/max resistor, capacitor, inductor, or explicitly toleranced parts)
 * for background corner evaluation.
 *
 * When `2^N <= maxCorners`, enumerates the exact full factorial extreme-value
 * corner set. When `2^N > maxCorners`, deterministically selects up to
 * `maxCorners` high-leverage worst-case corners: all-min, all-max, alternating
 * antithetic ratio corners, and full-factorial combinations over the highest-
 * tolerance parts.
 *
 * @param {Array<object>} parts Circuit parts array
 * @param {{
 *   maxCorners?: number,
 *   includeNominal?: boolean,
 *   defaultTolerances?: Record<string, number>,
 * }} [options]
 * @returns {Array<{
 *   id: string,
 *   label: string,
 *   isNominal: boolean,
 *   signs: Record<string, -1 | 0 | 1>,
 *   overrides: Record<string, { param: string, nominal: number, value: number, tolerance: number, sign: -1 | 0 | 1 }>,
 *   values: Record<string, number>,
 * }>}
 */
export function buildCornerParameterSets(parts = [], options = {}) {
  const partList = Array.isArray(parts) ? parts : [];
  const rawMax = options.maxCorners ?? 16;
  const maxCorners = Number.isFinite(rawMax) ? Math.max(0, Math.floor(rawMax)) : 16;
  const includeNominal = options.includeNominal === true;
  const defaultTolerances = options.defaultTolerances ?? DEFAULT_TOLERANCES;

  if (maxCorners === 0) return [];

  const items = [];
  for (const part of partList) {
    if (!part || !part.id) continue;
    const tol = resolvePartTolerance(part, defaultTolerances);
    if (tol == null || tol <= 0) continue;
    const primary = resolvePrimaryParam(part);
    if (!primary) continue;
    items.push({
      id: String(part.id),
      kind: String(part.kind || 'unknown'),
      param: primary.key,
      nominal: primary.value,
      tolerance: tol,
    });
  }

  const results = [];
  if (includeNominal) {
    results.push(makeCornerEntry('nominal', items, new Array(items.length).fill(0), true));
  }

  const n = items.length;
  const budget = maxCorners - results.length;
  if (n === 0 || budget <= 0) return results;

  const seen = new Set();
  const pushSignVector = (signs) => {
    if (results.length >= maxCorners) return;
    const key = signs.join(',');
    if (seen.has(key)) return;
    seen.add(key);
    const idx = results.length - (includeNominal ? 1 : 0);
    results.push(makeCornerEntry(`corner-${idx}`, items, signs, false));
  };

  // Full factorial when 2^n fits within budget
  if (n <= 20 && (1 << n) <= budget) {
    const total = 1 << n;
    for (let mask = 0; mask < total; mask++) {
      const signs = new Array(n);
      for (let j = 0; j < n; j++) {
        signs[j] = ((mask >> j) & 1) === 0 ? -1 : 1;
      }
      pushSignVector(signs);
    }
    return results;
  }

  // Deterministic reduced worst-case set for large part counts:
  // 1. All-min and all-max extremes
  pushSignVector(new Array(n).fill(-1));
  pushSignVector(new Array(n).fill(1));

  // 2. Alternating antithetic corners (worst-case for ratios / dividers / filters)
  if (n >= 2) {
    pushSignVector(items.map((_, i) => (i % 2 === 0 ? -1 : 1)));
    pushSignVector(items.map((_, i) => (i % 2 === 0 ? 1 : -1)));
  }

  // 3. Full factorial over the top-tolerance-ranked parts (tie-break by original index)
  const rankedIndices = items
    .map((item, idx) => ({ idx, tol: item.tolerance }))
    .sort((a, b) => (b.tol - a.tol) || (a.idx - b.idx))
    .map((entry) => entry.idx);

  const activeBits = Math.min(n, Math.max(1, Math.floor(Math.log2(Math.max(2, budget)))));
  const totalMasks = 1 << activeBits;
  for (let mask = 0; mask < totalMasks && results.length < maxCorners; mask++) {
    // Parity of mask sets the tail parts so both polarities are represented
    const tailSign = (mask & 1) === 0 ? -1 : 1;
    const signs = new Array(n).fill(tailSign);
    for (let b = 0; b < activeBits; b++) {
      signs[rankedIndices[b]] = ((mask >> b) & 1) === 0 ? -1 : 1;
    }
    pushSignVector(signs);
  }

  // 4. Fill any remaining slots with one-part-flipped-from-all-min corners
  for (let i = 0; i < n && results.length < maxCorners; i++) {
    const signs = new Array(n).fill(-1);
    signs[rankedIndices[i]] = 1;
    pushSignVector(signs);
  }

  return results;
}

/**
 * Normalize a trace input into `{ time: Float64Array, values: Float64Array, isNominal: boolean }`.
 */
function normalizeTrace(trace, fallbackTime, fallbackDt) {
  if (!trace) return null;

  // Format A: Array of { time, value } point objects
  if (Array.isArray(trace) && trace.length > 0 && typeof trace[0] === 'object' && trace[0] !== null) {
    const n = trace.length;
    const time = new Float64Array(n);
    const values = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const pt = trace[i];
      time[i] = typeof pt.time === 'number' ? pt.time : (typeof pt.t === 'number' ? pt.t : i * fallbackDt);
      values[i] = typeof pt.value === 'number' ? pt.value : (typeof pt.y === 'number' ? pt.y : NaN);
    }
    return { time, values, isNominal: false };
  }

  // Format B: Plain numeric array or TypedArray
  if (Array.isArray(trace) || ArrayBuffer.isView(trace)) {
    const n = trace.length;
    if (n === 0) return null;
    const values = Float64Array.from(trace);
    const time = new Float64Array(n);
    if (fallbackTime && fallbackTime.length >= n) {
      for (let i = 0; i < n; i++) time[i] = fallbackTime[i];
    } else {
      for (let i = 0; i < n; i++) time[i] = i * fallbackDt;
    }
    return { time, values, isNominal: false };
  }

  // Format C: Object with { points: [{ time, value }] } or { time, values/samples }
  if (typeof trace === 'object') {
    const isNominal = trace.isNominal === true;
    if (Array.isArray(trace.points) && trace.points.length > 0) {
      const norm = normalizeTrace(trace.points, fallbackTime, fallbackDt);
      if (norm) norm.isNominal = isNominal;
      return norm;
    }
    const rawVals = trace.values ?? trace.samples ?? trace.y;
    if (rawVals && (Array.isArray(rawVals) || ArrayBuffer.isView(rawVals)) && rawVals.length > 0) {
      const n = rawVals.length;
      const values = Float64Array.from(rawVals);
      const rawTime = trace.time ?? trace.t ?? fallbackTime;
      const time = new Float64Array(n);
      if (rawTime && rawTime.length >= n) {
        for (let i = 0; i < n; i++) time[i] = rawTime[i];
      } else {
        for (let i = 0; i < n; i++) time[i] = i * fallbackDt;
      }
      return { time, values, isNominal };
    }
  }

  return null;
}

/**
 * Linearly interpolate `trace` at target time `t` (clamped at endpoints).
 */
function sampleTraceAt(trace, t) {
  const { time, values } = trace;
  const n = time.length;
  if (n === 0) return NaN;
  if (n === 1 || t <= time[0]) return values[0];
  if (t >= time[n - 1]) return values[n - 1];

  // Binary search for bracketing interval [lo, lo + 1]
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (time[mid] <= t) lo = mid;
    else hi = mid;
  }

  const t0 = time[lo];
  const t1 = time[hi];
  const dt = t1 - t0;
  if (dt <= 0) return values[lo];
  const frac = (t - t0) / dt;
  return values[lo] + (values[hi] - values[lo]) * frac;
}

function sameTimeGrid(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > 1e-15 * Math.max(1, Math.abs(a[i]), Math.abs(b[i]))) {
      return false;
    }
  }
  return true;
}

/**
 * Compute per-sample `{ time, nominal, min, max, spread }` tolerance envelope
 * arrays from multiple corner simulation runs.
 *
 * Accepts corner traces in any of:
 * - `{ time: number[], values: number[] }` (or `samples`)
 * - `Array<{ time: number, value: number }>`
 * - `number[]` / `Float64Array` (paired with `options.time` or `options.dt`)
 *
 * If traces have different time grids (e.g. adaptive timesteps), each trace is
 * linearly resampled onto the common time grid (the explicit `options.time`,
 * the nominal trace's grid, or the first trace's grid).
 *
 * @param {Array<object|Array>} cornerTraces
 * @param {{
 *   nominalTrace?: object | Array,
 *   time?: ArrayLike<number>,
 *   dt?: number,
 * }} [options]
 * @returns {Array<{ time: number, nominal: number, min: number, max: number, spread: number }>}
 */
export function computeToleranceEnvelope(cornerTraces = [], options = {}) {
  const rawList = Array.isArray(cornerTraces) ? cornerTraces : [];
  const fallbackDt = (typeof options.dt === 'number' && Number.isFinite(options.dt) && options.dt > 0)
    ? options.dt
    : 1;
  const explicitTime = options.time && options.time.length > 0 ? Float64Array.from(options.time) : null;

  const normalized = [];
  let nominalNorm = options.nominalTrace
    ? normalizeTrace(options.nominalTrace, explicitTime, fallbackDt)
    : null;

  for (const raw of rawList) {
    const tr = normalizeTrace(raw, explicitTime, fallbackDt);
    if (!tr) continue;
    if (tr.isNominal && !nominalNorm) nominalNorm = tr;
    normalized.push(tr);
  }

  if (normalized.length === 0 && nominalNorm) {
    normalized.push(nominalNorm);
  }
  if (normalized.length === 0) return [];

  const baseTime = explicitTime ?? (nominalNorm ? nominalNorm.time : normalized[0].time);
  const n = baseTime.length;

  // Pre-align each trace onto baseTime (fast path when grids already match)
  const aligned = normalized.map((tr) => {
    if (sameTimeGrid(tr.time, baseTime)) return tr.values;
    const resampled = new Float64Array(n);
    for (let i = 0; i < n; i++) resampled[i] = sampleTraceAt(tr, baseTime[i]);
    return resampled;
  });

  const alignedNominal = nominalNorm
    ? (sameTimeGrid(nominalNorm.time, baseTime)
      ? nominalNorm.values
      : Float64Array.from({ length: n }, (_, i) => sampleTraceAt(nominalNorm, baseTime[i])))
    : null;

  const envelope = new Array(n);
  for (let i = 0; i < n; i++) {
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let count = 0;

    for (let c = 0; c < aligned.length; c++) {
      const v = aligned[c][i];
      if (!Number.isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
      count++;
    }

    let nominal;
    if (alignedNominal && Number.isFinite(alignedNominal[i])) {
      nominal = alignedNominal[i];
      if (nominal < min) min = nominal;
      if (nominal > max) max = nominal;
      if (count === 0) count = 1;
    } else {
      nominal = count > 0 ? sum / count : NaN;
    }

    if (count === 0) {
      envelope[i] = { time: baseTime[i], nominal: NaN, min: NaN, max: NaN, spread: 0 };
    } else {
      const spread = Math.max(0, max - min);
      envelope[i] = { time: baseTime[i], nominal, min, max, spread };
    }
  }

  return envelope;
}

function escapeAttr(val) {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatCoord(n, precision) {
  const fixed = n.toFixed(precision);
  // Strip trailing zeros after decimal point for compact SVG paths
  return precision > 0 ? fixed.replace(/\.?0+$/, '') : fixed;
}

/**
 * Produce the raw SVG `points` attribute coordinate list for a tolerance
 * envelope (upper boundary left-to-right, then lower boundary right-to-left).
 *
 * @param {Array<{ time: number, min: number, max: number }>} envelope
 * @param {{
 *   xScale?: (time: number) => number,
 *   yScale?: (value: number) => number,
 *   precision?: number,
 * }} [options]
 * @returns {string}
 */
export function envelopeToSvgPoints(envelope = [], options = {}) {
  if (!Array.isArray(envelope) || envelope.length < 2) return '';
  const xScale = typeof options.xScale === 'function' ? options.xScale : (t) => t;
  const yScale = typeof options.yScale === 'function' ? options.yScale : (v) => v;
  const precision = Number.isInteger(options.precision) && options.precision >= 0 ? options.precision : 2;

  const upper = [];
  const lower = [];

  for (let i = 0; i < envelope.length; i++) {
    const pt = envelope[i];
    if (!pt) continue;
    const x = xScale(pt.time);
    const yMax = yScale(pt.max);
    const yMin = yScale(pt.min);
    if (!Number.isFinite(x) || !Number.isFinite(yMax) || !Number.isFinite(yMin)) continue;
    const xs = formatCoord(x, precision);
    upper.push(`${xs},${formatCoord(yMax, precision)}`);
    lower.push(`${xs},${formatCoord(yMin, precision)}`);
  }

  if (upper.length < 2) return '';
  lower.reverse();
  return `${upper.join(' ')} ${lower.join(' ')}`;
}

/**
 * Produce a clean SVG `<polygon points="...">` element string for shading
 * live tolerance bands behind scope traces.
 *
 * Returns an empty string if the envelope has fewer than 2 finite samples.
 *
 * @param {Array<{ time: number, min: number, max: number }>} envelope
 * @param {{
 *   xScale?: (time: number) => number,
 *   yScale?: (value: number) => number,
 *   precision?: number,
 *   fill?: string,
 *   fillOpacity?: number,
 *   stroke?: string,
 *   className?: string,
 * }} [options]
 * @returns {string}
 */
export function envelopeToSvgPolygon(envelope = [], options = {}) {
  const points = envelopeToSvgPoints(envelope, options);
  if (!points) return '';

  const attrs = [`points="${points}"`];
  const fill = options.fill ?? 'currentColor';
  const fillOpacity = options.fillOpacity ?? 0.18;
  const stroke = options.stroke ?? 'none';

  attrs.push(`fill="${escapeAttr(fill)}"`);
  if (typeof fillOpacity === 'number' && Number.isFinite(fillOpacity)) {
    attrs.push(`fill-opacity="${formatCoord(Math.max(0, Math.min(1, fillOpacity)), 3)}"`);
  }
  attrs.push(`stroke="${escapeAttr(stroke)}"`);
  if (options.className) {
    attrs.push(`class="${escapeAttr(options.className)}"`);
  }

  return `<polygon ${attrs.join(' ')} />`;
}
