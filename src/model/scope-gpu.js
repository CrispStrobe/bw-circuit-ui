/**
 * GPU-accelerated scope trace decimation, smart offset-base axis formatting,
 * deduplicated solver-notes legend chip aggregation, and WebGL2/Canvas2D
 * trace renderer (UI-SCOPE-GPU).
 *
 * Zero dependencies; safe in both browser and Node.js.
 * @module
 */

/** Minimum configurable significant digits for smart axis formatting. */
export const MIN_AXIS_SIG_FIGS = 3;

/** Maximum configurable significant digits for smart axis formatting. */
export const MAX_AXIS_SIG_FIGS = 9;

/** Default significant digits for smart axis formatting. */
export const DEFAULT_AXIS_SIG_FIGS = 4;

/**
 * Ratio threshold (`|mid| / span`) above which offset-base axis mode engages
 * so small ripples on large DC biases show compact delta ticks instead of
 * repeating identical leading digits on every tick.
 */
const OFFSET_RATIO_THRESHOLD = 10;

const SI_PREFIXES = Object.freeze([
  { exp: 12, scale: 1e12, prefix: 'T' },
  { exp: 9, scale: 1e9, prefix: 'G' },
  { exp: 6, scale: 1e6, prefix: 'M' },
  { exp: 3, scale: 1e3, prefix: 'k' },
  { exp: 0, scale: 1, prefix: '' },
  { exp: -3, scale: 1e-3, prefix: 'm' },
  { exp: -6, scale: 1e-6, prefix: 'µ' },
  { exp: -9, scale: 1e-9, prefix: 'n' },
  { exp: -12, scale: 1e-12, prefix: 'p' },
  { exp: -15, scale: 1e-15, prefix: 'f' },
]);

/**
 * Pick an SI prefix table entry for a given positive magnitude.
 *
 * @param {number} magnitude
 * @returns {{ exp: number, scale: number, prefix: string }}
 */
function pickSiPrefix(magnitude) {
  const abs = Math.abs(magnitude);
  if (!Number.isFinite(abs) || abs === 0) return SI_PREFIXES[4]; // base unit
  for (let i = 0; i < SI_PREFIXES.length; i++) {
    if (abs >= SI_PREFIXES[i].scale * 0.999999999) {
      return SI_PREFIXES[i];
    }
  }
  return SI_PREFIXES[SI_PREFIXES.length - 1];
}

/**
 * Clamp significant digits to `[MIN_AXIS_SIG_FIGS, MAX_AXIS_SIG_FIGS]`.
 *
 * @param {number} [sigFigs]
 * @returns {number}
 */
function clampSigFigs(sigFigs) {
  const n = Number(sigFigs);
  if (!Number.isFinite(n)) return DEFAULT_AXIS_SIG_FIGS;
  return Math.min(MAX_AXIS_SIG_FIGS, Math.max(MIN_AXIS_SIG_FIGS, Math.round(n)));
}

/**
 * Format an already SI-scaled finite number to `sigFigs` significant figures
 * without scientific notation, respecting an optional minimum decimal floor.
 *
 * @param {number} scaled
 * @param {number} sigFigs
 * @param {number} [minDecimals=0]
 * @returns {string}
 */
function formatScaledSigFigs(scaled, sigFigs, minDecimals = 0) {
  const abs = Math.abs(scaled);
  if (abs === 0) return minDecimals > 0 ? (0).toFixed(minDecimals) : '0';
  const intDigits = abs >= 1 ? Math.floor(Math.log10(abs)) + 1 : 0;
  const leadingFracZeros = abs < 1 ? Math.max(0, -Math.floor(Math.log10(abs)) - 1) : 0;
  const decimals = Math.max(minDecimals, Math.max(0, sigFigs - intDigits + leadingFracZeros));
  const capped = Math.min(12, decimals);
  const fixed = scaled.toFixed(capped);
  // Avoid "-0.00" artifacts from tiny negative floating-point residuals.
  return /^-(?:0(?:\.0+)?)$/.test(fixed) ? fixed.slice(1) : fixed;
}

// ---------------------------------------------------------------------------
// 1. Pixel-column min/max decimation & incremental live-scope append
// ---------------------------------------------------------------------------

/**
 * Allocate an empty pixel-column min/max buffer for incremental live updates.
 * Unwritten columns hold `NaN` in `colMin`/`colMax` and `0` in `colCount` so
 * gaps remain honest gaps when rendered.
 *
 * @param {number} widthPx
 * @param {{ xMin?: number, xMax?: number }} [opts]
 * @returns {{
 *   colMin: Float32Array,
 *   colMax: Float32Array,
 *   colCount: Uint32Array,
 *   xMin: number,
 *   xMax: number,
 *   widthPx: number,
 * }}
 */
export function createColumnBuffer(widthPx, opts = {}) {
  const width = Math.max(0, Math.floor(Number(widthPx) || 0));
  const colMin = new Float32Array(width);
  const colMax = new Float32Array(width);
  const colCount = new Uint32Array(width);
  colMin.fill(NaN);
  colMax.fill(NaN);
  const xMin = Number.isFinite(opts?.xMin) ? Number(opts.xMin) : NaN;
  const xMax = Number.isFinite(opts?.xMax) ? Number(opts.xMax) : NaN;
  return { colMin, colMax, colCount, xMin, xMax, widthPx: width };
}

/**
 * Incrementally fold `(times, values)` samples into an existing pixel-column
 * min/max buffer in O(ΔN) time with zero allocations.
 *
 * Preserves exact per-column min/max extrema so narrow spikes are never dropped.
 *
 * @param {{
 *   colMin: Float32Array,
 *   colMax: Float32Array,
 *   colCount: Uint32Array,
 *   xMin?: number,
 *   xMax?: number,
 *   widthPx?: number,
 * }} columns
 * @param {ArrayLike<number>} times
 * @param {ArrayLike<number>} values
 * @param {{ xMin?: number, xMax?: number }} [opts]
 * @returns {{
 *   colMin: Float32Array,
 *   colMax: Float32Array,
 *   colCount: Uint32Array,
 *   xMin: number,
 *   xMax: number,
 *   widthPx: number,
 * }}
 */
export function appendColumnSamples(columns, times, values, opts = {}) {
  if (!columns || !columns.colMin || !columns.colMax || !columns.colCount) {
    throw new TypeError('appendColumnSamples requires a column buffer with colMin, colMax, and colCount');
  }
  const width = columns.colMin.length;
  const n = Math.min(times?.length ?? 0, values?.length ?? 0);
  if (width === 0 || n === 0) return columns;

  let xMin = Number.isFinite(opts?.xMin) ? Number(opts.xMin) : columns.xMin;
  let xMax = Number.isFinite(opts?.xMax) ? Number(opts.xMax) : columns.xMax;

  if (!Number.isFinite(xMin) || !Number.isFinite(xMax)) {
    let tLo = Infinity;
    let tHi = -Infinity;
    for (let i = 0; i < n; i++) {
      const t = times[i];
      if (!Number.isFinite(t)) continue;
      if (t < tLo) tLo = t;
      if (t > tHi) tHi = t;
    }
    if (!Number.isFinite(xMin)) xMin = Number.isFinite(tLo) ? tLo : 0;
    if (!Number.isFinite(xMax)) xMax = Number.isFinite(tHi) ? tHi : xMin;
    columns.xMin = xMin;
    columns.xMax = xMax;
  }

  const span = xMax - xMin;
  const invSpan = span > 0 ? width / span : 0;
  const { colMin, colMax, colCount } = columns;
  const lastCol = width - 1;

  for (let i = 0; i < n; i++) {
    const t = times[i];
    const v = values[i];
    if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
    if (t < xMin || t > xMax) continue;

    let col = invSpan > 0 ? Math.floor((t - xMin) * invSpan) : 0;
    if (col < 0) col = 0;
    else if (col > lastCol) col = lastCol;

    const count = colCount[col];
    if (count === 0) {
      colMin[col] = v;
      colMax[col] = v;
      colCount[col] = 1;
    } else {
      if (v < colMin[col]) colMin[col] = v;
      if (v > colMax[col]) colMax[col] = v;
      colCount[col] = count + 1;
    }
  }

  return columns;
}

/**
 * Decimate an arbitrarily large `(times, values)` trace (1M+ points) into
 * compact per-pixel-column `Float32Array` min/max envelopes.
 *
 * Every sample inside `[xMin, xMax]` updates its pixel column's min and max,
 * guaranteeing that single-sample spikes and narrow glitches are preserved.
 *
 * @param {ArrayLike<number>} times
 * @param {ArrayLike<number>} values
 * @param {{ xMin?: number, xMax?: number, widthPx?: number }} [opts]
 * @returns {{
 *   colMin: Float32Array,
 *   colMax: Float32Array,
 *   colCount: Uint32Array,
 *   xMin: number,
 *   xMax: number,
 *   widthPx: number,
 * }}
 */
export function decimateToPixelColumns(times, values, opts = {}) {
  const widthPx = opts?.widthPx !== undefined ? Math.max(0, Math.floor(Number(opts.widthPx) || 0)) : 256;
  const buffer = createColumnBuffer(widthPx, { xMin: opts?.xMin, xMax: opts?.xMax });
  return appendColumnSamples(buffer, times, values, opts);
}

// ---------------------------------------------------------------------------
// 2. Smart offset-base axis formatter
// ---------------------------------------------------------------------------

/**
 * Choose a clean round base offset inside `[min, max]` by selecting the
 * coarsest power-of-10 step `q` for which `round(mid / q) * q` falls inside
 * `[min, max]`.
 *
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function pickCleanOffset(min, max) {
  const mid = (min + max) / 2;
  const span = max - min;
  if (span <= 0 || !Number.isFinite(mid)) return mid;

  const maxExp = Math.floor(Math.log10(Math.max(Math.abs(mid), span)));
  const minExp = Math.floor(Math.log10(span)) - 2;

  for (let exp = maxExp; exp >= minExp; exp--) {
    const q = 10 ** exp;
    const candidate = Math.round(mid / q) * q;
    if (candidate >= min - span * 1e-9 && candidate <= max + span * 1e-9) {
      return Number(candidate.toPrecision(12));
    }
  }
  return Number(mid.toPrecision(12));
}

/**
 * Pick a nice tick step from `{1, 2, 2.5, 5, 10} * 10^k` for `[lo, hi]`
 * producing at most `maxTicks` ticks.
 *
 * @param {number} lo
 * @param {number} hi
 * @param {number} maxTicks
 * @returns {number}
 */
function pickNiceStep(lo, hi, maxTicks) {
  const span = hi - lo;
  if (!(span > 0) || !Number.isFinite(span)) return 1;
  const targetIntervals = Math.max(1, maxTicks - 1);
  const rawStep = span / targetIntervals;
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const multipliers = [1, 2, 2.5, 5, 10, 20];

  for (const m of multipliers) {
    const step = m * mag;
    const eps = step * 1e-9;
    const first = Math.ceil((lo - eps) / step);
    const last = Math.floor((hi + eps) / step);
    const count = last - first + 1;
    if (count >= 2 && count <= maxTicks) {
      return step;
    }
  }
  return 10 * mag;
}

/**
 * Generate tick values inside `[lo, hi]` aligned to multiples of `step`.
 *
 * @param {number} lo
 * @param {number} hi
 * @param {number} step
 * @returns {number[]}
 */
function generateTickValues(lo, hi, step) {
  const eps = step * 1e-9;
  const first = Math.ceil((lo - eps) / step);
  const last = Math.floor((hi + eps) / step);
  const out = [];
  for (let k = first; k <= last; k++) {
    const raw = k * step;
    const cleaned = Math.abs(raw) <= eps ? 0 : Number(raw.toPrecision(12));
    out.push(cleaned);
  }
  return out;
}

/**
 * Format a smart scope Y-axis for `[min, max]`.
 *
 * When `|offset| >> span` (e.g. `12.000 V ± 5 mV` ripple or `3.300 V ± 20 µV`),
 * extracts a clean base offset (`baseLabel: "+12.00 V"` / `"+12.0000 V"`) and
 * formats ticks as compact signed deltas (`"-5.0 mV"`, `"0"`, `"+5.0 mV"`).
 * Otherwise formats standard SI-scaled ticks cleanly.
 *
 * `sigFigs` is clamped to `[3, 9]`.
 *
 * @param {number} min
 * @param {number} max
 * @param {{ unit?: string, sigFigs?: number, maxTicks?: number }} [opts]
 * @returns {{
 *   useOffset: boolean,
 *   offset: number,
 *   baseLabel: string | null,
 *   unit: string,
 *   tickUnit: string,
 *   sigFigs: number,
 *   min: number,
 *   max: number,
 *   step: number,
 *   ticks: Array<{ value: number, delta: number, label: string }>,
 * }}
 */
export function formatSmartAxis(min, max, opts = {}) {
  const unit = opts?.unit !== undefined ? String(opts.unit) : 'V';
  const sigFigs = clampSigFigs(opts?.sigFigs);
  const maxTicks = Math.max(2, Math.floor(Number(opts?.maxTicks) || 6));

  let lo = Number(min);
  let hi = Number(max);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0;
    hi = 1;
  }
  if (lo > hi) {
    const tmp = lo;
    lo = hi;
    hi = tmp;
  }

  const span = hi - lo;
  const mid = (lo + hi) / 2;

  // Flat DC trace (zero span): return a single truthful tick at `lo`.
  if (span === 0) {
    const si = pickSiPrefix(Math.abs(lo) || 1);
    const scaled = lo / si.scale;
    const tickUnit = `${si.prefix}${unit}`;
    const label = lo === 0
      ? (unit ? `0 ${unit}` : '0')
      : `${formatScaledSigFigs(scaled, sigFigs)}${tickUnit ? ` ${tickUnit}` : ''}`;
    return {
      useOffset: false,
      offset: 0,
      baseLabel: null,
      unit,
      tickUnit,
      sigFigs,
      min: lo,
      max: hi,
      step: 0,
      ticks: [{ value: lo, delta: lo, label }],
    };
  }

  const useOffset = Math.abs(mid) >= span * OFFSET_RATIO_THRESHOLD;

  if (useOffset) {
    const offset = pickCleanOffset(lo, hi);
    const dLo = lo - offset;
    const dHi = hi - offset;
    const step = pickNiceStep(dLo, dHi, maxTicks);
    const deltaValues = generateTickValues(dLo, dHi, step);

    // Format base offset label with explicit sign and configured sigFigs.
    const baseSi = pickSiPrefix(Math.abs(offset));
    const baseScaled = offset / baseSi.scale;
    const baseSign = offset >= 0 ? '+' : '-';
    const baseUnit = `${baseSi.prefix}${unit}`;
    const baseNum = formatScaledSigFigs(Math.abs(baseScaled), sigFigs);
    const baseLabel = `${baseSign}${baseNum}${baseUnit ? ` ${baseUnit}` : ''}`;

    // Single SI unit across all delta ticks, chosen from peak delta magnitude.
    const maxDelta = Math.max(Math.abs(dLo), Math.abs(dHi), step);
    const tickSi = pickSiPrefix(maxDelta);
    const tickUnit = `${tickSi.prefix}${unit}`;
    const stepScaled = step / tickSi.scale;
    const stepDecimals = stepScaled < 1
      ? Math.min(6, Math.max(1, -Math.floor(Math.log10(stepScaled))))
      : (Math.abs(stepScaled - Math.round(stepScaled)) > 1e-6 ? 1 : 0);

    const ticks = deltaValues.map((delta) => {
      const value = Number((offset + delta).toPrecision(12));
      if (delta === 0) {
        return { value: offset, delta: 0, label: '0' };
      }
      const sign = delta > 0 ? '+' : '-';
      const scaled = Math.abs(delta) / tickSi.scale;
      const numStr = formatDeltaNumber(scaled, sigFigs, stepDecimals);
      const label = `${sign}${numStr}${tickUnit ? ` ${tickUnit}` : ''}`;
      return { value, delta, label };
    });

    return {
      useOffset: true,
      offset,
      baseLabel,
      unit,
      tickUnit,
      sigFigs,
      min: lo,
      max: hi,
      step,
      ticks,
    };
  }

  // Standard SI-scaled axis mode
  const step = pickNiceStep(lo, hi, maxTicks);
  const rawValues = generateTickValues(lo, hi, step);
  const maxMag = Math.max(Math.abs(lo), Math.abs(hi), step);
  const tickSi = pickSiPrefix(maxMag);
  const tickUnit = `${tickSi.prefix}${unit}`;
  const stepScaled = step / tickSi.scale;
  const stepDecimals = stepScaled < 1
    ? Math.min(6, Math.max(1, -Math.floor(Math.log10(stepScaled))))
    : (Math.abs(stepScaled - Math.round(stepScaled)) > 1e-6 ? 1 : 0);

  const ticks = rawValues.map((value) => {
    if (value === 0) {
      return { value: 0, delta: 0, label: tickUnit ? `0 ${tickUnit}` : '0' };
    }
    const sign = value < 0 ? '-' : '';
    const scaled = Math.abs(value) / tickSi.scale;
    const numStr = formatDeltaNumber(scaled, sigFigs, stepDecimals);
    const label = `${sign}${numStr}${tickUnit ? ` ${tickUnit}` : ''}`;
    return { value, delta: value, label };
  });

  return {
    useOffset: false,
    offset: 0,
    baseLabel: null,
    unit,
    tickUnit,
    sigFigs,
    min: lo,
    max: hi,
    step,
    ticks,
  };
}

/**
 * Format a positive SI-scaled tick magnitude cleanly: uses at least
 * `minDecimals`, caps significant figures at `sigFigs`, and strips redundant
 * trailing zeros beyond `minDecimals`.
 *
 * @param {number} scaled
 * @param {number} sigFigs
 * @param {number} minDecimals
 * @returns {string}
 */
function formatDeltaNumber(scaled, sigFigs, minDecimals) {
  const intDigits = scaled >= 1 ? Math.floor(Math.log10(scaled)) + 1 : 0;
  const maxDecimals = Math.max(minDecimals, Math.max(0, sigFigs - intDigits));
  const fixed = scaled.toFixed(Math.min(12, maxDecimals));
  if (!fixed.includes('.')) return fixed;
  const [whole, frac] = fixed.split('.');
  let trimmed = frac.replace(/0+$/, '');
  if (trimmed.length < minDecimals) {
    trimmed = trimmed.padEnd(minDecimals, '0');
  }
  return trimmed.length > 0 ? `${whole}.${trimmed}` : whole;
}

// ---------------------------------------------------------------------------
// 3. Deduplicated solver-notes legend chip helper
// ---------------------------------------------------------------------------

const SEVERITY_RANK = Object.freeze({ error: 3, warn: 2, info: 1 });

const KNOWN_NOTE_RULES = Object.freeze([
  { re: /gmin[\s_-]*step/i, code: 'gmin-stepping', label: 'Gmin stepping rescue', severity: 'warn' },
  { re: /source[\s_-]*step/i, code: 'source-stepping', label: 'Source stepping rescue', severity: 'warn' },
  { re: /\brescue\b/i, code: 'solver-rescue', label: 'Solver rescue', severity: 'warn' },
  { re: /\bdamp(?:ing|ed)?\b/i, code: 'damping', label: 'Newton damping', severity: 'warn' },
  { re: /\bclip(?:ping|ped)?\b|\brail[\s_-]*clamp/i, code: 'clipping', label: 'Output clipping', severity: 'warn' },
  { re: /\btime[\s_-]*step\b|\bdt[\s_-]*reduc/i, code: 'timestep-reduced', label: 'Timestep reduced', severity: 'info' },
  { re: /\bsingular\b|\bnan\b|\bdiverge/i, code: 'solver-failure', label: 'Solver divergence', severity: 'error' },
  { re: /\bconverg/i, code: 'convergence', label: 'Convergence fallback', severity: 'warn' },
]);

/**
 * Normalize severity strings into `'error' | 'warn' | 'info'`.
 *
 * @param {string} [raw]
 * @returns {'error' | 'warn' | 'info'}
 */
function normalizeSeverity(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'error' || s === 'fatal' || s === 'err') return 'error';
  if (s === 'warn' || s === 'warning' || s === 'caution') return 'warn';
  return 'info';
}

/**
 * Turn an arbitrary string into a stable kebab-case note code.
 *
 * @param {string} text
 * @returns {string}
 */
function slugifyNote(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'note';
}

/**
 * Normalize one raw solver note (string or object) into `{ code, label, count, severity }`.
 *
 * @param {string | object} entry
 * @returns {{ code: string, label: string, count: number, severity: 'error' | 'warn' | 'info' } | null}
 */
function normalizeSolverNote(entry) {
  if (entry === null || entry === undefined) return null;

  if (typeof entry === 'string') {
    const text = entry.trim();
    if (!text) return null;
    for (const rule of KNOWN_NOTE_RULES) {
      if (rule.re.test(text)) {
        return { code: rule.code, label: rule.label, count: 1, severity: rule.severity };
      }
    }
    return { code: slugifyNote(text), label: text, count: 1, severity: 'info' };
  }

  if (typeof entry === 'object') {
    const rawText = String(entry.label ?? entry.message ?? entry.text ?? entry.code ?? '').trim();
    const rawCode = entry.code !== undefined && entry.code !== null ? String(entry.code).trim() : '';
    if (!rawText && !rawCode) return null;

    let matchedRule = null;
    const probe = `${rawCode} ${rawText}`;
    for (const rule of KNOWN_NOTE_RULES) {
      if (rule.re.test(probe)) {
        matchedRule = rule;
        break;
      }
    }

    const code = rawCode ? slugifyNote(rawCode) : (matchedRule ? matchedRule.code : slugifyNote(rawText));
    const label = String(entry.label ?? entry.message ?? (matchedRule ? matchedRule.label : rawCode)).trim();
    const severity = entry.severity !== undefined
      ? normalizeSeverity(entry.severity)
      : (matchedRule ? matchedRule.severity : 'info');
    const rawCount = Number(entry.count);
    const count = Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 1;

    return { code, label, count, severity };
  }

  return null;
}

/**
 * Deduplicate repeated solver rescue, damping, clipping, and convergence notes
 * into a compact summary suitable for a scope legend chip.
 *
 * @param {Array<string | { code?: string, label?: string, message?: string, count?: number, severity?: string }>} notes
 * @returns {{
 *   total: number,
 *   badge: string,
 *   items: Array<{ code: string, label: string, count: number, severity: 'error' | 'warn' | 'info' }>,
 * }}
 */
export function summarizeSolverNotes(notes) {
  if (!Array.isArray(notes) || notes.length === 0) {
    return { total: 0, badge: '', items: [] };
  }

  const byCode = new Map();
  for (const entry of notes) {
    const norm = normalizeSolverNote(entry);
    if (!norm) continue;
    const existing = byCode.get(norm.code);
    if (existing) {
      existing.count += norm.count;
      if (SEVERITY_RANK[norm.severity] > SEVERITY_RANK[existing.severity]) {
        existing.severity = norm.severity;
      }
    } else {
      byCode.set(norm.code, { ...norm });
    }
  }

  const items = [...byCode.values()].sort((a, b) => {
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    if (b.count !== a.count) return b.count - a.count;
    return a.code.localeCompare(b.code);
  });

  const total = items.reduce((acc, item) => acc + item.count, 0);
  let badge = '';
  if (items.length === 1) {
    const only = items[0];
    badge = only.count > 1 ? `${only.label} (×${only.count})` : only.label;
  } else if (items.length > 1) {
    badge = `${items.length} solver notes (${total})`;
  }

  return { total, badge, items };
}

// ---------------------------------------------------------------------------
// 4. WebGL2 column-strip vertex buffer builder & WebGL2/Canvas2D renderer
// ---------------------------------------------------------------------------

/**
 * Map a scalar Y value into clamped NDC `[-1, 1]`.
 *
 * @param {number} value
 * @param {number} yMin
 * @param {number} ySpan
 * @returns {number}
 */
function toNdcY(value, yMin, ySpan) {
  if (!(ySpan > 0) || !Number.isFinite(ySpan)) return 0;
  const ndc = ((value - yMin) / ySpan) * 2 - 1;
  if (ndc < -1) return -1;
  if (ndc > 1) return 1;
  return ndc;
}

/**
 * Build a `Float32Array` of `(x, y)` Normalized Device Coordinate (`[-1, 1]`)
 * triangle-strip vertices from pixel-column min/max envelopes.
 *
 * - Each valid column emits two vertices: `(x, yLo)` and `(x, yHi)`.
 * - Empty (`NaN`) columns are omitted; when a gap separates two valid runs,
 *   zero-area degenerate bridge vertices are inserted so the GPU never draws
 *   a spurious line across uncaptured gaps.
 * - Every emitted coordinate is guaranteed finite and within `[-1, 1]`.
 *
 * @param {ArrayLike<number>} colMin
 * @param {ArrayLike<number>} colMax
 * @param {{ yMin: number, yMax: number }} range
 * @returns {Float32Array}
 */
export function buildColumnStripVertices(colMin, colMax, range = {}) {
  const n = Math.min(colMin?.length ?? 0, colMax?.length ?? 0);
  if (n === 0) return new Float32Array(0);

  let yMin = Number(range?.yMin);
  let yMax = Number(range?.yMax);
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    yMin = -1;
    yMax = 1;
  }
  if (yMin > yMax) {
    const tmp = yMin;
    yMin = yMax;
    yMax = tmp;
  }
  const ySpan = yMax - yMin;

  // First pass: count vertices including degenerate bridges across NaN gaps.
  let validCols = 0;
  let gapBridges = 0;
  let inRun = false;
  let hadRun = false;

  for (let c = 0; c < n; c++) {
    const lo = colMin[c];
    const hi = colMax[c];
    const valid = Number.isFinite(lo) && Number.isFinite(hi);
    if (valid) {
      if (!inRun && hadRun) gapBridges++;
      inRun = true;
      hadRun = true;
      validCols++;
    } else {
      inRun = false;
    }
  }

  if (validCols === 0) return new Float32Array(0);

  // 2 vertices per valid column + 2 degenerate bridge vertices per gap.
  const out = new Float32Array((validCols * 2 + gapBridges * 2) * 2);
  let offset = 0;
  inRun = false;
  hadRun = false;
  let lastX = 0;
  let lastY = 0;

  for (let c = 0; c < n; c++) {
    const lo = colMin[c];
    const hi = colMax[c];
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      inRun = false;
      continue;
    }

    const x = n === 1 ? 0 : -1 + (2 * c) / (n - 1);
    const yLo = toNdcY(Math.min(lo, hi), yMin, ySpan);
    const yHi = toNdcY(Math.max(lo, hi), yMin, ySpan);

    if (!inRun && hadRun) {
      // Degenerate bridge: repeat last vertex of previous run, then first of new run.
      out[offset++] = lastX;
      out[offset++] = lastY;
      out[offset++] = x;
      out[offset++] = yLo;
    }

    out[offset++] = x;
    out[offset++] = yLo;
    out[offset++] = x;
    out[offset++] = yHi;

    lastX = x;
    lastY = yHi;
    inRun = true;
    hadRun = true;
  }

  return out;
}

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision mediump float;
uniform vec4 u_color;
out vec4 outColor;
void main() {
  outColor = u_color;
}
`;

/**
 * Parse a `#rgb`, `#rrggbb`, `#rrggbbaa`, or `rgba(...)` CSS color string into
 * normalized `[r, g, b, a]` floats in `[0, 1]`.
 *
 * @param {string} [cssColor]
 * @returns {[number, number, number, number]}
 */
function parseCssColor(cssColor) {
  if (typeof cssColor !== 'string') return [0.18, 0.8, 0.44, 1];
  const s = cssColor.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
  if (hex) {
    const h = hex[1];
    if (h.length === 3) {
      return [
        parseInt(h[0] + h[0], 16) / 255,
        parseInt(h[1] + h[1], 16) / 255,
        parseInt(h[2] + h[2], 16) / 255,
        1,
      ];
    }
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return [r, g, b, a];
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(s);
  if (rgb) {
    return [
      Math.min(1, Math.max(0, Number(rgb[1]) / 255)),
      Math.min(1, Math.max(0, Number(rgb[2]) / 255)),
      Math.min(1, Math.max(0, Number(rgb[3]) / 255)),
      rgb[4] !== undefined ? Math.min(1, Math.max(0, Number(rgb[4]))) : 1,
    ];
  }
  return [0.18, 0.8, 0.44, 1];
}

/**
 * Compile a WebGL2 shader and return it, or null on failure.
 *
 * @param {WebGL2RenderingContext} gl
 * @param {number} type
 * @param {string} source
 * @returns {WebGLShader | null}
 */
function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader?.(shader);
    return null;
  }
  return shader;
}

/**
 * Create a WebGL2-backed scope trace renderer if the context supports it.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {WebGL2RenderingContext} gl
 * @returns {object | null}
 */
function createWebGL2Renderer(canvas, gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
  if (!vs || !fs) {
    gl.deleteShader?.(vs);
    gl.deleteShader?.(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader?.(vs);
    gl.deleteShader?.(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (gl.getProgramParameter && !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram?.(program);
    gl.deleteShader?.(vs);
    gl.deleteShader?.(fs);
    return null;
  }

  const posLoc = gl.getAttribLocation(program, 'a_pos');
  const colorLoc = gl.getUniformLocation(program, 'u_color');
  const buffer = gl.createBuffer();

  return {
    backend: 'webgl2',
    clear(bgColor = '#0d1420') {
      const [r, g, b, a] = parseCssColor(bgColor);
      gl.viewport(0, 0, canvas.width || 1, canvas.height || 1);
      gl.clearColor(r, g, b, a);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    drawTrace(columns, opts = {}) {
      if (!columns || !columns.colMin || !columns.colMax) return 0;
      const verts = buildColumnStripVertices(columns.colMin, columns.colMax, {
        yMin: opts.yMin,
        yMax: opts.yMax,
      });
      if (verts.length === 0) return 0;

      const [r, g, b, a] = parseCssColor(opts.color || '#2ecc71');
      gl.viewport(0, 0, canvas.width || 1, canvas.height || 1);
      gl.useProgram(program);
      gl.uniform4f(colorLoc, r, g, b, a);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      const vertexCount = verts.length / 2;
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, vertexCount);
      return vertexCount;
    },
    resize(width, height) {
      if (Number.isFinite(width) && width > 0) canvas.width = Math.floor(width);
      if (Number.isFinite(height) && height > 0) canvas.height = Math.floor(height);
      gl.viewport(0, 0, canvas.width || 1, canvas.height || 1);
    },
    dispose() {
      gl.deleteBuffer?.(buffer);
      gl.deleteProgram?.(program);
      gl.deleteShader?.(vs);
      gl.deleteShader?.(fs);
    },
  };
}

/**
 * Create a Canvas2D fallback renderer for pixel-column min/max traces.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {CanvasRenderingContext2D} ctx
 * @returns {object}
 */
function createCanvas2DRenderer(canvas, ctx) {
  return {
    backend: 'canvas2d',
    clear(bgColor = '#0d1420') {
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, canvas.width || 0, canvas.height || 0);
    },
    drawTrace(columns, opts = {}) {
      if (!columns || !columns.colMin || !columns.colMax) return 0;
      const { colMin, colMax } = columns;
      const n = Math.min(colMin.length, colMax.length);
      if (n === 0) return 0;

      const w = canvas.width || n;
      const h = canvas.height || 1;
      const yMin = Number.isFinite(opts.yMin) ? Number(opts.yMin) : -1;
      const yMax = Number.isFinite(opts.yMax) ? Number(opts.yMax) : 1;
      const ySpan = yMax - yMin || 1;

      ctx.strokeStyle = opts.color || '#2ecc71';
      ctx.fillStyle = opts.color || '#2ecc71';
      ctx.lineWidth = Number(opts.lineWidth) > 0 ? Number(opts.lineWidth) : 1;
      ctx.beginPath();

      let drawn = 0;
      let prevX = NaN;
      let prevMidY = NaN;
      for (let c = 0; c < n; c++) {
        const lo = colMin[c];
        const hi = colMax[c];
        if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
          prevX = NaN;
          prevMidY = NaN;
          continue;
        }
        const x = n === 1 ? w * 0.5 : (c / (n - 1)) * w;
        const yTop = h - ((Math.max(lo, hi) - yMin) / ySpan) * h;
        const yBot = h - ((Math.min(lo, hi) - yMin) / ySpan) * h;
        const yMid = (yTop + yBot) * 0.5;

        if (Number.isFinite(prevX)) {
          ctx.moveTo(prevX, prevMidY);
          ctx.lineTo(x, yMid);
        }
        ctx.moveTo(x, yTop);
        ctx.lineTo(x, Math.max(yBot, yTop + 1));

        prevX = x;
        prevMidY = yMid;
        drawn++;
      }
      ctx.stroke();
      return drawn;
    },
    resize(width, height) {
      if (Number.isFinite(width) && width > 0) canvas.width = Math.floor(width);
      if (Number.isFinite(height) && height > 0) canvas.height = Math.floor(height);
    },
    dispose() {},
  };
}

/**
 * Create a scope trace renderer that prefers WebGL2 when available on `canvas`
 * and falls back seamlessly to Canvas2D (or a safe no-op renderer in headless
 * environments without a canvas context).
 *
 * @param {HTMLCanvasElement | null | undefined} canvas
 * @returns {{
 *   backend: 'webgl2' | 'canvas2d' | 'noop',
 *   clear: (bgColor?: string) => void,
 *   drawTrace: (columns: object, opts?: { yMin?: number, yMax?: number, color?: string, lineWidth?: number }) => number,
 *   resize: (width: number, height: number) => void,
 *   dispose: () => void,
 * }}
 */
export function createScopeTraceRenderer(canvas) {
  if (canvas && typeof canvas.getContext === 'function') {
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', { antialias: true, alpha: true, preserveDrawingBuffer: false });
    } catch {
      gl = null;
    }
    if (gl) {
      const webglRenderer = createWebGL2Renderer(canvas, gl);
      if (webglRenderer) return webglRenderer;
    }

    let ctx2d = null;
    try {
      ctx2d = canvas.getContext('2d');
    } catch {
      ctx2d = null;
    }
    if (ctx2d) {
      return createCanvas2DRenderer(canvas, ctx2d);
    }
  }

  return {
    backend: 'noop',
    clear() {},
    drawTrace() { return 0; },
    resize() {},
    dispose() {},
  };
}
