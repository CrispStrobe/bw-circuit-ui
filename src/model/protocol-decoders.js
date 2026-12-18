// SPDX-License-Identifier: MPL-2.0
/**
 * Clean-room digital bus protocol decoders (UART, I2C, SPI, 1-Wire)
 * operating directly on ScopePanel sample arrays (`[{ tNs, v }]`,
 * parallel `{ timesNs, values }`, or ScopePanel ring-buffer captures).
 *
 * Zero external dependencies.
 * @module
 */
import { availableSampleCount } from './scope-tools.js';

/**
 * Normalize supported sample input formats into parallel sorted arrays.
 * @param {Array<{tNs:number, v:number}>|{timesNs:ArrayLike<number>, values:ArrayLike<number>}|object} input
 * @returns {{ timesNs: number[], values: number[], length: number }}
 */
function normalizeSamples(input) {
  if (!input) return { timesNs: [], values: [], length: 0 };

  const timesNs = [];
  const values = [];

  if (Array.isArray(input)) {
    for (let i = 0; i < input.length; i++) {
      const s = input[i];
      if (!s) continue;
      const t = Number(s.tNs);
      const v = Number(s.v);
      if (Number.isFinite(t) && Number.isFinite(v)) {
        timesNs.push(t);
        values.push(v);
      }
    }
  } else if (input.timesNs && input.values) {
    const n = Math.min(input.timesNs.length, input.values.length);
    for (let i = 0; i < n; i++) {
      const t = Number(input.timesNs[i]);
      const v = Number(input.values[i]);
      if (Number.isFinite(t) && Number.isFinite(v)) {
        timesNs.push(t);
        values.push(v);
      }
    }
  } else if (input.samples && Number.isFinite(Number(input.sampleIntervalNs))) {
    const depth = Math.floor(input.samples.length / 2);
    const count = availableSampleCount(input);
    if (depth > 0 && count > 0) {
      const oldest = ((Number(input.writeIndex || 0) - count) % depth + depth) % depth;
      const intervalNs = Number(input.sampleIntervalNs);
      const startTNs = Number(input.startTNs || 0);
      const isPoint = input.capture === 'sample';
      for (let offset = 0; offset < count; offset++) {
        const index = (oldest + offset) % depth;
        const lo = input.samples[index * 2];
        const hi = input.samples[index * 2 + 1];
        const v = isPoint ? lo : (lo + hi) / 2;
        if (Number.isFinite(v)) {
          timesNs.push(startTNs + offset * intervalNs);
          values.push(v);
        }
      }
    }
  }

  return { timesNs, values, length: timesNs.length };
}

/**
 * Zero-order-hold logic level lookup at timestamp `tNs`.
 * Returns 1 when voltage >= threshold, 0 otherwise.
 */
function sampleLogicAt(series, tNs, threshold) {
  const { timesNs, values, length } = series;
  if (length === 0) return 0;
  if (tNs <= timesNs[0]) return values[0] >= threshold ? 1 : 0;
  if (tNs >= timesNs[length - 1]) return values[length - 1] >= threshold ? 1 : 0;

  let lo = 0;
  let hi = length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >>> 1;
    if (timesNs[mid] <= tNs) lo = mid;
    else hi = mid - 1;
  }
  return values[lo] >= threshold ? 1 : 0;
}

/**
 * Merge unique sorted timestamps from two normalized sample series.
 */
function mergeTimestamps(a, b) {
  const out = [];
  let i = 0;
  let j = 0;
  const na = a.length;
  const nb = b.length;
  while (i < na && j < nb) {
    const ta = a.timesNs[i];
    const tb = b.timesNs[j];
    let t;
    if (ta < tb) {
      t = ta;
      i++;
    } else if (tb < ta) {
      t = tb;
      j++;
    } else {
      t = ta;
      i++;
      j++;
    }
    if (out.length === 0 || out[out.length - 1] !== t) out.push(t);
  }
  while (i < na) {
    const t = a.timesNs[i++];
    if (out.length === 0 || out[out.length - 1] !== t) out.push(t);
  }
  while (j < nb) {
    const t = b.timesNs[j++];
    if (out.length === 0 || out[out.length - 1] !== t) out.push(t);
  }
  return out;
}

/** Count set bits in an integer. */
function popcount(n) {
  let c = 0;
  let v = n >>> 0;
  while (v) {
    v &= v - 1;
    c++;
  }
  return c;
}

/**
 * Decode asynchronous UART frames from a single channel.
 *
 * Detects START falling edges, samples data bits mid-bit LSB-first,
 * verifies optional parity and STOP bit(s).
 *
 * @param {Array<{tNs:number, v:number}>|{timesNs:ArrayLike<number>, values:ArrayLike<number>}|object} samples
 * @param {{ baud: number, dataBits?: number, parity?: 'none'|'even'|'odd', stopBits?: number, threshold?: number }} options
 * @returns {Array<{ startNs: number, endNs: number, byte: number, framingError: boolean, parityError: boolean }>}
 */
export function decodeUart(
  samples,
  { baud, dataBits = 8, parity = 'none', stopBits = 1, threshold = 1.65 } = {},
) {
  if (!Number.isFinite(baud) || baud <= 0) return [];
  const series = normalizeSamples(samples);
  if (series.length < 2) return [];

  const bitNs = 1e9 / baud;
  const parityBits = parity === 'even' || parity === 'odd' ? 1 : 0;
  const lastTNs = series.timesNs[series.length - 1];
  const frames = [];

  let prevLogic = series.values[0] >= threshold ? 1 : 0;

  for (let i = 1; i < series.length; i++) {
    const currLogic = series.values[i] >= threshold ? 1 : 0;

    if (prevLogic === 1 && currLogic === 0) {
      const tStart = series.timesNs[i];
      if (tStart >= lastTNs) break;

      // Verify START bit is still low at mid-bit (reject narrow glitches).
      if (sampleLogicAt(series, tStart + 0.5 * bitNs, threshold) !== 0) {
        prevLogic = currLogic;
        continue;
      }

      // Sample data bits LSB-first at mid-bit.
      let byte = 0;
      for (let b = 0; b < dataBits; b++) {
        const bit = sampleLogicAt(series, tStart + (1.5 + b) * bitNs, threshold);
        byte |= bit << b;
      }

      // Optional parity verification.
      let parityError = false;
      if (parityBits === 1) {
        const parityBit = sampleLogicAt(series, tStart + (1.5 + dataBits) * bitNs, threshold);
        const ones = popcount(byte);
        const expected = parity === 'even' ? (ones & 1) : ((ones + 1) & 1);
        parityError = parityBit !== expected;
      }

      // STOP bit verification.
      const tStop1 = tStart + (1.5 + dataBits + parityBits) * bitNs;
      let framingError = sampleLogicAt(series, tStop1, threshold) !== 1;
      if (stopBits >= 2) {
        const tStop2 = tStart + (2.5 + dataBits + parityBits) * bitNs;
        if (sampleLogicAt(series, tStop2, threshold) !== 1) framingError = true;
      }

      const endNs = tStart + (1 + dataBits + parityBits + stopBits) * bitNs;
      frames.push({ startNs: tStart, endNs, byte, framingError, parityError });

      // Advance past the stop-bit sample point so the next START edge is caught cleanly.
      const resumeNs = tStart + (1 + dataBits + parityBits + 0.5 * stopBits) * bitNs;
      while (i + 1 < series.length && series.timesNs[i + 1] < resumeNs) {
        i++;
      }
      prevLogic = sampleLogicAt(series, resumeNs, threshold);
      continue;
    }

    prevLogic = currLogic;
  }

  return frames;
}

/**
 * Decode I2C bus transactions from SCL and SDA sample series.
 *
 * Detects START, REPEATED_START, STOP, 7-bit address + R/W bit,
 * 8-bit data bytes (MSB-first), and ACK/NACK bits.
 *
 * @param {object|Array} sclSamples
 * @param {object|Array} sdaSamples
 * @param {{ threshold?: number }} [options]
 * @returns {Array<{ startNs: number, endNs: number, address: number, read: boolean, ack: boolean, bytes: Array<{ value: number, ack: boolean, startNs: number, endNs: number }> }>}
 */
export function decodeI2c(sclSamples, sdaSamples, { threshold = 1.65 } = {}) {
  const sclSeries = normalizeSamples(sclSamples);
  const sdaSeries = normalizeSamples(sdaSamples);
  if (sclSeries.length === 0 || sdaSeries.length === 0) return [];

  const times = mergeTimestamps(sclSeries, sdaSeries);
  if (times.length < 2) return [];

  const transactions = [];
  let active = null;
  let bitCount = 0;
  let currentByte = 0;
  let byteStartNs = 0;

  let prevScl = sampleLogicAt(sclSeries, times[0], threshold);
  let prevSda = sampleLogicAt(sdaSeries, times[0], threshold);

  for (let i = 1; i < times.length; i++) {
    const t = times[i];
    const scl = sampleLogicAt(sclSeries, t, threshold);
    const sda = sampleLogicAt(sdaSeries, t, threshold);

    // START or REPEATED_START: SDA falls while SCL stays HIGH.
    if (prevScl === 1 && scl === 1 && prevSda === 1 && sda === 0) {
      if (active && active.address !== null) {
        active.endNs = t;
        transactions.push(active);
      }
      active = {
        startNs: t,
        endNs: t,
        address: null,
        read: false,
        ack: false,
        bytes: [],
      };
      bitCount = 0;
      currentByte = 0;
      byteStartNs = t;
    } else if (prevScl === 1 && scl === 1 && prevSda === 0 && sda === 1) {
      // STOP: SDA rises while SCL stays HIGH.
      if (active) {
        active.endNs = t;
        if (active.address !== null) transactions.push(active);
        active = null;
      }
      bitCount = 0;
      currentByte = 0;
    } else if (active && prevScl === 0 && scl === 1) {
      // Data/ACK sampled on SCL rising edge.
      if (bitCount < 8) {
        if (bitCount === 0) byteStartNs = t;
        currentByte = ((currentByte << 1) | sda) & 0xff;
        bitCount++;
      } else {
        // 9th clock: ACK (SDA LOW) / NACK (SDA HIGH).
        const ack = sda === 0;
        if (active.address === null) {
          active.address = (currentByte >> 1) & 0x7f;
          active.read = Boolean(currentByte & 1);
          active.ack = ack;
        } else {
          active.bytes.push({
            value: currentByte,
            ack,
            startNs: byteStartNs,
            endNs: t,
          });
        }
        active.endNs = t;
        bitCount = 0;
        currentByte = 0;
      }
    }

    prevScl = scl;
    prevSda = sda;
  }

  if (active && active.address !== null) {
    active.endNs = times[times.length - 1];
    transactions.push(active);
  }

  return transactions;
}

/**
 * Decode full-duplex SPI 8-bit transfers across active CS frames.
 *
 * Supports all 4 SPI modes via CPOL and CPHA, optional CS channel
 * (active-low by default), and optional MOSI/MISO channels.
 *
 * @param {object|Array} sckSamples
 * @param {object|Array|null} mosiSamples
 * @param {object|Array|null} misoSamples
 * @param {object|Array|null} csSamples
 * @param {{ cpol?: number, cpha?: number, csActiveLow?: boolean, threshold?: number }} [options]
 * @returns {Array<{ startNs: number, endNs: number, mosi: number, miso: number }>}
 */
export function decodeSpi(
  sckSamples,
  mosiSamples,
  misoSamples,
  csSamples,
  { cpol = 0, cpha = 0, csActiveLow = true, threshold = 1.65 } = {},
) {
  const sckSeries = normalizeSamples(sckSamples);
  if (sckSeries.length < 2) return [];

  const mosiSeries = normalizeSamples(mosiSamples);
  const misoSeries = normalizeSamples(misoSamples);
  const csSeries = normalizeSamples(csSamples);

  const times = csSeries.length > 0 ? mergeTimestamps(sckSeries, csSeries) : sckSeries.timesNs;
  const sampleOnRising = Boolean(cpol) === Boolean(cpha);

  const isCsActiveAt = (t) => {
    if (csSeries.length === 0) return true;
    const level = sampleLogicAt(csSeries, t, threshold);
    return csActiveLow ? level === 0 : level === 1;
  };

  const frames = [];
  let bitCount = 0;
  let mosiByte = 0;
  let misoByte = 0;
  let byteStartNs = 0;

  let prevSck = sampleLogicAt(sckSeries, times[0], threshold);

  for (let i = 1; i < times.length; i++) {
    const t = times[i];
    const sck = sampleLogicAt(sckSeries, t, threshold);
    const csActive = isCsActiveAt(t);

    if (!csActive) {
      bitCount = 0;
      mosiByte = 0;
      misoByte = 0;
      prevSck = sck;
      continue;
    }

    const isSampleEdge = sampleOnRising
      ? (prevSck === 0 && sck === 1)
      : (prevSck === 1 && sck === 0);

    if (isSampleEdge) {
      const mosiBit = mosiSeries.length > 0 ? sampleLogicAt(mosiSeries, t, threshold) : 0;
      const misoBit = misoSeries.length > 0 ? sampleLogicAt(misoSeries, t, threshold) : 0;

      if (bitCount === 0) byteStartNs = t;
      mosiByte = ((mosiByte << 1) | mosiBit) & 0xff;
      misoByte = ((misoByte << 1) | misoBit) & 0xff;
      bitCount++;

      if (bitCount === 8) {
        frames.push({
          startNs: byteStartNs,
          endNs: t,
          mosi: mosiByte,
          miso: misoByte,
        });
        bitCount = 0;
        mosiByte = 0;
        misoByte = 0;
      }
    }

    prevSck = sck;
  }

  return frames;
}

/**
 * Decode 1-Wire reset/presence pulses and read/write byte time slots (LSB-first).
 *
 * Standard timing thresholds:
 * - Reset pulse: LOW >= 400 µs (nominal 480–960 µs)
 * - Presence pulse: LOW 30–300 µs starting 5–120 µs after reset release
 * - Data bit 1: LOW < 25 µs (nominal 1–15 µs)
 * - Data bit 0: LOW 25–400 µs (nominal 60–120 µs)
 *
 * @param {object|Array} dqSamples
 * @param {{ threshold?: number }} [options]
 * @returns {Array<{ kind: 'reset'|'byte', startNs: number, endNs: number, presence?: boolean, value?: number }>}
 */
export function decodeOneWire(dqSamples, { threshold = 1.65 } = {}) {
  const series = normalizeSamples(dqSamples);
  if (series.length < 2) return [];

  // Extract all LOW pulses (falling edge -> rising edge).
  const pulses = [];
  let prevLogic = series.values[0] >= threshold ? 1 : 0;
  let lowStartNs = null;

  for (let i = 1; i < series.length; i++) {
    const logic = series.values[i] >= threshold ? 1 : 0;
    if (prevLogic === 1 && logic === 0) {
      lowStartNs = series.timesNs[i];
    } else if (prevLogic === 0 && logic === 1 && lowStartNs !== null) {
      pulses.push({ startNs: lowStartNs, endNs: series.timesNs[i] });
      lowStartNs = null;
    }
    prevLogic = logic;
  }

  const events = [];
  let bitCount = 0;
  let byteVal = 0;
  let byteStartNs = 0;

  for (let i = 0; i < pulses.length; i++) {
    const p = pulses[i];
    const lowUs = (p.endNs - p.startNs) / 1000;

    if (lowUs >= 400) {
      // Reset pulse; check whether the next pulse is a slave presence pulse.
      let presence = false;
      let endNs = p.endNs;
      if (i + 1 < pulses.length) {
        const next = pulses[i + 1];
        const gapUs = (next.startNs - p.endNs) / 1000;
        const nextUs = (next.endNs - next.startNs) / 1000;
        if (gapUs >= 5 && gapUs <= 120 && nextUs >= 30 && nextUs <= 300) {
          presence = true;
          endNs = next.endNs;
          i++; // Consume presence pulse so it is not decoded as a data bit.
        }
      }
      events.push({ kind: 'reset', startNs: p.startNs, endNs, presence });
      bitCount = 0;
      byteVal = 0;
    } else if (lowUs > 0) {
      const bit = lowUs < 25 ? 1 : 0;
      if (bitCount === 0) byteStartNs = p.startNs;
      byteVal |= bit << bitCount;
      bitCount++;

      if (bitCount === 8) {
        events.push({
          kind: 'byte',
          startNs: byteStartNs,
          endNs: p.endNs,
          value: byteVal,
        });
        bitCount = 0;
        byteVal = 0;
      }
    }
  }

  return events;
}
