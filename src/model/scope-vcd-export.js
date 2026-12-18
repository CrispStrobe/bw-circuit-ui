// SPDX-License-Identifier: MPL-2.0
/**
 * Clean-room IEEE-1364 Value Change Dump (.vcd) exporter for ScopePanel traces.
 * Supports 1-bit digital (`wire 1`) and 64-bit analog (`real 64`) channels,
 * directly from ScopePanel ring-buffer trace objects or `{ tNs, v }` /
 * `{ timesNs, values }` sample arrays.
 *
 * Zero external dependencies.
 * @module
 */
import { availableSampleCount } from './scope-tools.js';

/**
 * Generate a valid IEEE-1364 printable ASCII VCD identifier code (ASCII 33..126).
 * @param {number} index - Zero-based channel index
 * @returns {string}
 */
function vcdIdentifier(index) {
  let n = index;
  let id = '';
  do {
    id = String.fromCharCode(33 + (n % 94)) + id;
    n = Math.floor(n / 94) - 1;
  } while (n >= 0);
  return id;
}

/**
 * Sanitize a net/channel name into a whitespace-free VCD signal identifier.
 * @param {string} raw
 * @param {number} index
 * @param {Set<string>} used
 * @returns {string}
 */
function sanitizeSignalName(raw, index, used) {
  let base = String(raw ?? '').trim().replace(/\s+/g, '_').replace(/[^\w.\[\]:/-]/g, '_');
  if (!base) base = `ch${index}`;
  if (/^\d/.test(base)) base = `n_${base}`;
  let name = base;
  let suffix = 2;
  while (used.has(name)) {
    name = `${base}_${suffix++}`;
  }
  used.add(name);
  return name;
}

/**
 * Extract `{ timesNs, values }` points from a ScopePanel trace object.
 * Supports:
 *   - `{ netId, data: { samples, sampleIntervalNs, writeIndex, count, startTNs, capture } }`
 *   - `{ netId, samples: [{ tNs, v }] }`
 *   - `{ netId, timesNs, values }`
 */
function extractTracePoints(trace) {
  const timesNs = [];
  const values = [];
  if (!trace) return { timesNs, values };

  const data = trace.data;
  if (data?.samples && Number.isFinite(Number(data.sampleIntervalNs))) {
    const depth = Math.floor(data.samples.length / 2);
    const count = availableSampleCount(data);
    if (depth > 0 && count > 0) {
      const oldest = ((Number(data.writeIndex || 0) - count) % depth + depth) % depth;
      const intervalNs = Number(data.sampleIntervalNs);
      const startTNs = Number(data.startTNs || 0);
      const isPoint = data.capture === 'sample';
      for (let offset = 0; offset < count; offset++) {
        const index = (oldest + offset) % depth;
        const lo = data.samples[index * 2];
        const hi = data.samples[index * 2 + 1];
        const v = isPoint ? lo : (Number.isNaN(lo) || Number.isNaN(hi) ? NaN : (lo + hi) / 2);
        timesNs.push(startTNs + offset * intervalNs);
        values.push(v);
      }
    }
    return { timesNs, values };
  }

  if (Array.isArray(trace.samples)) {
    for (let i = 0; i < trace.samples.length; i++) {
      const s = trace.samples[i];
      if (!s) continue;
      const t = Number(s.tNs);
      if (!Number.isFinite(t)) continue;
      timesNs.push(t);
      values.push(Number(s.v));
    }
    return { timesNs, values };
  }

  if (trace.timesNs && trace.values) {
    const n = Math.min(trace.timesNs.length, trace.values.length);
    for (let i = 0; i < n; i++) {
      const t = Number(trace.timesNs[i]);
      if (!Number.isFinite(t)) continue;
      timesNs.push(t);
      values.push(Number(trace.values[i]));
    }
  }

  return { timesNs, values };
}

/** Format a single channel value change token according to IEEE-1364. */
function formatVcdValue(value, isReal, threshold, id) {
  if (isReal) {
    const num = Number.isFinite(value) ? value : 0;
    const str = Object.is(num, -0) ? '0' : String(num);
    return `r${str} ${id}`;
  }
  if (!Number.isFinite(value)) return `x${id}`;
  return `${value >= threshold ? '1' : '0'}${id}`;
}

/**
 * Serialize ScopePanel trace objects into an IEEE-1364 `.vcd` string.
 *
 * @param {Array<object>} traces - ScopePanel traces (`{ netId, data }`, `{ netId, samples }`, or `{ netId, timesNs, values }`)
 * @param {{
 *   mode?: 'digital'|'real'|'analog',
 *   threshold?: number,
 *   timescale?: string,
 *   moduleName?: string,
 *   date?: string,
 *   version?: string,
 *   relativeTime?: boolean,
 * }} [options]
 * @returns {string} Valid IEEE-1364 VCD document, or `''` if no samples are present.
 */
export function scopeTracesToVcd(traces, options = {}) {
  if (!Array.isArray(traces) || traces.length === 0) return '';

  const defaultMode = options.mode ?? 'digital';
  const defaultThreshold = options.threshold ?? 1.65;
  const timescale = String(options.timescale || '1ns').trim();
  const moduleName = String(options.moduleName || 'scope').trim().replace(/\s+/g, '_') || 'scope';
  const dateStr = String(options.date ?? new Date().toISOString()).replace(/[\r\n]+/g, ' ');
  const versionStr = String(options.version ?? 'CrispWright ScopePanel VCD Export').replace(/[\r\n]+/g, ' ');

  const usedNames = new Set();
  const channels = [];
  let minTNs = Infinity;

  for (let i = 0; i < traces.length; i++) {
    const trace = traces[i];
    const { timesNs, values } = extractTracePoints(trace);
    if (timesNs.length === 0) continue;

    const rawMode = trace.mode ?? trace.type ?? defaultMode;
    const isReal = rawMode === 'real' || rawMode === 'analog';
    const threshold = trace.threshold ?? defaultThreshold;
    const id = vcdIdentifier(channels.length);
    const name = sanitizeSignalName(trace.name ?? trace.netId, channels.length, usedNames);

    for (let k = 0; k < timesNs.length; k++) {
      if (timesNs[k] < minTNs) minTNs = timesNs[k];
    }

    channels.push({ id, name, isReal, threshold, timesNs, values });
  }

  if (channels.length === 0) return '';

  const timeOffset = options.relativeTime === true || minTNs < 0 ? minTNs : 0;

  // Header
  const lines = [
    '$date',
    `  ${dateStr}`,
    '$end',
    '$version',
    `  ${versionStr}`,
    '$end',
    `$timescale ${timescale} $end`,
    `$scope module ${moduleName} $end`,
  ];

  for (const ch of channels) {
    if (ch.isReal) {
      lines.push(`$var real 64 ${ch.id} ${ch.name} $end`);
    } else {
      lines.push(`$var wire 1 ${ch.id} ${ch.name} $end`);
    }
  }

  lines.push('$upscope $end');
  lines.push('$enddefinitions $end');

  // Collect all (timestamp, channelIndex, value) events sorted by timestamp.
  const eventsByTime = new Map();
  for (let ci = 0; ci < channels.length; ci++) {
    const ch = channels[ci];
    for (let k = 0; k < ch.timesNs.length; k++) {
      const t = Math.max(0, Math.round(ch.timesNs[k] - timeOffset));
      let bucket = eventsByTime.get(t);
      if (!bucket) {
        bucket = [];
        eventsByTime.set(t, bucket);
      }
      bucket.push([ci, ch.values[k]]);
    }
  }

  const sortedTimes = Array.from(eventsByTime.keys()).sort((a, b) => a - b);
  const lastToken = new Array(channels.length).fill(null);

  // Initial state at earliest timestamp inside $dumpvars.
  const t0 = sortedTimes[0];
  lines.push(`#${t0}`);
  lines.push('$dumpvars');

  const initialValues = new Array(channels.length).fill(undefined);
  for (const [ci, val] of eventsByTime.get(t0)) {
    initialValues[ci] = val;
  }
  for (let ci = 0; ci < channels.length; ci++) {
    const ch = channels[ci];
    const v = initialValues[ci] !== undefined ? initialValues[ci] : ch.values[0];
    const token = formatVcdValue(v, ch.isReal, ch.threshold, ch.id);
    lastToken[ci] = token;
    lines.push(token);
  }
  lines.push('$end');

  // Subsequent value changes (delta-compressed).
  for (let ti = 1; ti < sortedTimes.length; ti++) {
    const t = sortedTimes[ti];
    const bucket = eventsByTime.get(t);
    const changed = [];
    for (let b = 0; b < bucket.length; b++) {
      const [ci, val] = bucket[b];
      const ch = channels[ci];
      const token = formatVcdValue(val, ch.isReal, ch.threshold, ch.id);
      if (token !== lastToken[ci]) {
        lastToken[ci] = token;
        changed.push(token);
      }
    }
    if (changed.length > 0) {
      lines.push(`#${t}`);
      for (let c = 0; c < changed.length; c++) lines.push(changed[c]);
    }
  }

  return `${lines.join('\n')}\n`;
}
