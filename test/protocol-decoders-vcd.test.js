// SPDX-License-Identifier: MPL-2.0
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  decodeUart,
  decodeI2c,
  decodeSpi,
  decodeOneWire,
} from '../src/model/protocol-decoders.js';
import { scopeTracesToVcd } from '../src/model/scope-vcd-export.js';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..');

/** Synthesize a UART waveform as `[{ tNs, v }]` samples. */
function buildUartSamples(bytes, {
  baud = 115200,
  parity = 'none',
  forceFramingError = false,
  forceParityError = false,
  vHigh = 3.3,
  vLow = 0.0,
} = {}) {
  const bitNs = 1e9 / baud;
  const samples = [{ tNs: 0, v: vHigh }];
  let t = 2 * bitNs;

  for (const byte of bytes) {
    // START bit (LOW)
    samples.push({ tNs: t, v: vLow });
    t += bitNs;

    // 8 data bits LSB-first
    let ones = 0;
    for (let b = 0; b < 8; b++) {
      const bit = (byte >> b) & 1;
      ones += bit;
      samples.push({ tNs: t, v: bit ? vHigh : vLow });
      t += bitNs;
    }

    // Optional parity bit
    if (parity === 'even' || parity === 'odd') {
      let pBit = parity === 'even' ? (ones & 1) : ((ones + 1) & 1);
      if (forceParityError) pBit ^= 1;
      samples.push({ tNs: t, v: pBit ? vHigh : vLow });
      t += bitNs;
    }

    // STOP bit (HIGH unless forcing a framing error)
    samples.push({ tNs: t, v: forceFramingError ? vLow : vHigh });
    t += bitNs;

    // Return to idle HIGH before next frame
    if (forceFramingError) {
      samples.push({ tNs: t, v: vHigh });
      t += bitNs;
    }
  }

  samples.push({ tNs: t + bitNs, v: vHigh });
  return samples;
}

/** Synthesize an I2C bus waveform (SCL + SDA) from transaction steps. */
function buildI2cWaveform(ops, { halfClockNs = 5000, vHigh = 3.3, vLow = 0.0 } = {}) {
  const scl = [{ tNs: 0, v: vHigh }];
  const sda = [{ tNs: 0, v: vHigh }];
  let t = halfClockNs;

  const setScl = (high) => scl.push({ tNs: t, v: high ? vHigh : vLow });
  const setSda = (high) => sda.push({ tNs: t, v: high ? vHigh : vLow });

  const clockBit = (bitHigh) => {
    setScl(false);
    t += halfClockNs / 2;
    setSda(bitHigh);
    t += halfClockNs / 2;
    setScl(true);
    t += halfClockNs;
    setScl(false);
    t += halfClockNs / 2;
  };

  for (const op of ops) {
    if (op.type === 'start') {
      setSda(true);
      setScl(true);
      t += halfClockNs;
      setSda(false);
      t += halfClockNs;
      setScl(false);
      t += halfClockNs;
    } else if (op.type === 'stop') {
      setScl(false);
      setSda(false);
      t += halfClockNs;
      setScl(true);
      t += halfClockNs;
      setSda(true);
      t += halfClockNs;
    } else if (op.type === 'byte') {
      for (let b = 7; b >= 0; b--) {
        clockBit(Boolean((op.value >> b) & 1));
      }
      // ACK = SDA LOW (false), NACK = SDA HIGH (true)
      clockBit(!op.ack);
    }
  }

  return { scl, sda };
}

/** Synthesize a full-duplex SPI waveform for any CPOL/CPHA mode. */
function buildSpiWaveform(transfers, {
  cpol = 0,
  cpha = 0,
  halfClockNs = 500,
  vHigh = 3.3,
  vLow = 0.0,
} = {}) {
  const idleSck = cpol ? vHigh : vLow;
  const activeSck = cpol ? vLow : vHigh;

  const sck = [{ tNs: 0, v: idleSck }];
  const mosi = [{ tNs: 0, v: vLow }];
  const miso = [{ tNs: 0, v: vLow }];
  const cs = [{ tNs: 0, v: vHigh }];

  let t = halfClockNs;

  // Emit a spurious clock pulse while CS is inactive (must be ignored).
  sck.push({ tNs: t, v: activeSck });
  t += halfClockNs;
  sck.push({ tNs: t, v: idleSck });
  t += halfClockNs;

  // Assert CS (active-low)
  cs.push({ tNs: t, v: vLow });
  t += halfClockNs;

  for (const { mosi: tx, miso: rx } of transfers) {
    for (let b = 7; b >= 0; b--) {
      const mosiV = ((tx >> b) & 1) ? vHigh : vLow;
      const misoV = ((rx >> b) & 1) ? vHigh : vLow;

      if (cpha === 0) {
        // Data set up before leading edge, sampled on leading edge.
        mosi.push({ tNs: t, v: mosiV });
        miso.push({ tNs: t, v: misoV });
        t += halfClockNs / 2;
        sck.push({ tNs: t, v: activeSck });
        t += halfClockNs;
        sck.push({ tNs: t, v: idleSck });
        t += halfClockNs / 2;
      } else {
        // Leading edge shifts data, trailing edge samples data.
        sck.push({ tNs: t, v: activeSck });
        mosi.push({ tNs: t + halfClockNs / 4, v: mosiV });
        miso.push({ tNs: t + halfClockNs / 4, v: misoV });
        t += halfClockNs;
        sck.push({ tNs: t, v: idleSck });
        t += halfClockNs;
      }
    }
  }

  // Deassert CS
  t += halfClockNs;
  cs.push({ tNs: t, v: vHigh });
  sck.push({ tNs: t + halfClockNs, v: idleSck });

  return { sck, mosi, miso, cs };
}

/** Synthesize a 1-Wire DQ waveform (reset + optional presence + LSB-first bytes). */
function buildOneWireWaveform({ presence = true, bytes = [] } = {}, { vHigh = 3.3, vLow = 0.0 } = {}) {
  const dq = [{ tNs: 0, v: vHigh }];
  let t = 50_000; // 50 µs idle

  // Master reset pulse: 480 µs LOW
  dq.push({ tNs: t, v: vLow });
  t += 480_000;
  dq.push({ tNs: t, v: vHigh });

  if (presence) {
    // 30 µs gap, then 100 µs slave presence pulse LOW
    t += 30_000;
    dq.push({ tNs: t, v: vLow });
    t += 100_000;
    dq.push({ tNs: t, v: vHigh });
    t += 300_000; // finish reset slot
  } else {
    t += 480_000;
  }

  // Data bytes, LSB-first
  for (const byte of bytes) {
    for (let b = 0; b < 8; b++) {
      const bit = (byte >> b) & 1;
      const lowNs = bit ? 6_000 : 65_000; // 6 µs for '1', 65 µs for '0'
      dq.push({ tNs: t, v: vLow });
      t += lowNs;
      dq.push({ tNs: t, v: vHigh });
      t += (80_000 - lowNs); // 80 µs slot total
    }
  }

  dq.push({ tNs: t + 50_000, v: vHigh });
  return dq;
}

describe('protocol decoders', () => {
  test('UART decodes "OK" (0x4F, 0x4B) from object array and parallel arrays', () => {
    const samples = buildUartSamples([0x4f, 0x4b], { baud: 115200 });
    const frames = decodeUart(samples, { baud: 115200 });

    assert.equal(frames.length, 2);
    assert.equal(frames[0].byte, 0x4f);
    assert.equal(frames[1].byte, 0x4b);
    assert.equal(String.fromCharCode(frames[0].byte, frames[1].byte), 'OK');
    assert.equal(frames[0].framingError, false);
    assert.equal(frames[0].parityError, false);
    assert.equal(frames[1].framingError, false);
    assert.equal(frames[1].parityError, false);
    assert.ok(frames[0].endNs > frames[0].startNs);
    assert.ok(frames[1].startNs >= frames[0].endNs - 1);

    // Parallel { timesNs, values } input produces identical bytes.
    const parallel = {
      timesNs: samples.map((s) => s.tNs),
      values: samples.map((s) => s.v),
    };
    const framesParallel = decodeUart(parallel, { baud: 115200 });
    assert.deepEqual(framesParallel.map((f) => f.byte), [0x4f, 0x4b]);
  });

  test('UART detects framing errors and parity errors', () => {
    const badStop = buildUartSamples([0x55], { baud: 9600, forceFramingError: true });
    const stopFrames = decodeUart(badStop, { baud: 9600 });
    assert.equal(stopFrames.length, 1);
    assert.equal(stopFrames[0].byte, 0x55);
    assert.equal(stopFrames[0].framingError, true);
    assert.equal(stopFrames[0].parityError, false);

    const badParity = buildUartSamples([0x41], { baud: 9600, parity: 'even', forceParityError: true });
    const parityFrames = decodeUart(badParity, { baud: 9600, parity: 'even' });
    assert.equal(parityFrames.length, 1);
    assert.equal(parityFrames[0].byte, 0x41);
    assert.equal(parityFrames[0].parityError, true);
    assert.equal(parityFrames[0].framingError, false);
  });

  test('I2C decodes START + 0x3C write + 0xAE + ACK + STOP', () => {
    const { scl, sda } = buildI2cWaveform([
      { type: 'start' },
      { type: 'byte', value: (0x3c << 1) | 0, ack: true },
      { type: 'byte', value: 0xae, ack: true },
      { type: 'stop' },
    ]);

    const txs = decodeI2c(scl, sda, { threshold: 1.65 });
    assert.equal(txs.length, 1);
    assert.equal(txs[0].address, 0x3c);
    assert.equal(txs[0].read, false);
    assert.equal(txs[0].ack, true);
    assert.equal(txs[0].bytes.length, 1);
    assert.equal(txs[0].bytes[0].value, 0xae);
    assert.equal(txs[0].bytes[0].ack, true);
    assert.ok(txs[0].startNs < txs[0].bytes[0].startNs);
    assert.ok(txs[0].bytes[0].endNs < txs[0].endNs);
  });

  test('I2C decodes REPEATED_START write-then-read transaction with NACK', () => {
    const { scl, sda } = buildI2cWaveform([
      { type: 'start' },
      { type: 'byte', value: (0x68 << 1) | 0, ack: true },
      { type: 'byte', value: 0x00, ack: true },
      { type: 'start' },
      { type: 'byte', value: (0x68 << 1) | 1, ack: true },
      { type: 'byte', value: 0x42, ack: false },
      { type: 'stop' },
    ]);

    const txs = decodeI2c(scl, sda);
    assert.equal(txs.length, 2);
    assert.equal(txs[0].address, 0x68);
    assert.equal(txs[0].read, false);
    assert.equal(txs[0].bytes[0].value, 0x00);
    assert.equal(txs[1].address, 0x68);
    assert.equal(txs[1].read, true);
    assert.equal(txs[1].bytes[0].value, 0x42);
    assert.equal(txs[1].bytes[0].ack, false);
  });

  test('SPI decodes mode 0 full-duplex MOSI/MISO and ignores inactive CS', () => {
    const { sck, mosi, miso, cs } = buildSpiWaveform([
      { mosi: 0x9f, miso: 0xef },
      { mosi: 0xa5, miso: 0x5a },
    ], { cpol: 0, cpha: 0 });

    const frames = decodeSpi(sck, mosi, miso, cs, {
      cpol: 0,
      cpha: 0,
      csActiveLow: true,
      threshold: 1.65,
    });

    assert.equal(frames.length, 2);
    assert.equal(frames[0].mosi, 0x9f);
    assert.equal(frames[0].miso, 0xef);
    assert.equal(frames[1].mosi, 0xa5);
    assert.equal(frames[1].miso, 0x5a);
    assert.ok(frames[0].startNs < frames[0].endNs);
    assert.ok(frames[0].endNs < frames[1].startNs);
  });

  test('SPI supports mode 1 (CPOL=0, CPHA=1)', () => {
    const { sck, mosi, miso, cs } = buildSpiWaveform([
      { mosi: 0x3c, miso: 0xc3 },
    ], { cpol: 0, cpha: 1 });

    const frames = decodeSpi(sck, mosi, miso, cs, { cpol: 0, cpha: 1 });
    assert.equal(frames.length, 1);
    assert.equal(frames[0].mosi, 0x3c);
    assert.equal(frames[0].miso, 0xc3);
  });

  test('1-Wire decodes reset/presence and Skip ROM (0xCC) + Convert T (0x44)', () => {
    const dq = buildOneWireWaveform({ presence: true, bytes: [0xcc, 0x44] });
    const events = decodeOneWire(dq, { threshold: 1.65 });

    assert.equal(events.length, 3);
    assert.equal(events[0].kind, 'reset');
    assert.equal(events[0].presence, true);
    assert.equal(events[1].kind, 'byte');
    assert.equal(events[1].value, 0xcc);
    assert.equal(events[2].kind, 'byte');
    assert.equal(events[2].value, 0x44);

    // Reset without presence pulse
    const noPres = decodeOneWire(buildOneWireWaveform({ presence: false, bytes: [] }));
    assert.equal(noPres.length, 1);
    assert.equal(noPres[0].kind, 'reset');
    assert.equal(noPres[0].presence, false);
  });
});

describe('scopeTracesToVcd IEEE-1364 export', () => {
  test('emits valid IEEE-1364 digital VCD from ScopePanel ring-buffer traces', () => {
    // 4-point ring buffer with wraparound (writeIndex = 1, count = 4)
    const sclData = {
      capture: 'sample',
      sampleIntervalNs: 100,
      startTNs: 0,
      writeIndex: 1,
      count: 4,
      // oldest is index 1 -> [3.3, 0.0, 3.3, 0.0]
      samples: new Float64Array([0.0, 0.0, 3.3, 3.3, 0.0, 0.0, 3.3, 3.3]),
    };
    const sdaData = {
      capture: 'sample',
      sampleIntervalNs: 100,
      startTNs: 0,
      writeIndex: 4,
      count: 4,
      samples: new Float64Array([3.3, 3.3, 3.3, 3.3, 0.0, 0.0, 0.0, 0.0]),
    };

    const vcd = scopeTracesToVcd(
      [
        { netId: 'SCL', data: sclData },
        { netId: 'SDA', data: sdaData },
      ],
      { date: '2026-01-01T00:00:00.000Z', timescale: '1ns', moduleName: 'i2c_bus' },
    );

    assert.match(vcd, /\$date\n\s+2026-01-01T00:00:00\.000Z\n\$end/);
    assert.match(vcd, /\$version\n[\s\S]+?\n\$end/);
    assert.match(vcd, /\$timescale 1ns \$end/);
    assert.match(vcd, /\$scope module i2c_bus \$end/);
    assert.match(vcd, /\$var wire 1 ! SCL \$end/);
    assert.match(vcd, /\$var wire 1 " SDA \$end/);
    assert.match(vcd, /\$upscope \$end/);
    assert.match(vcd, /\$enddefinitions \$end/);
    assert.match(vcd, /#0\n\$dumpvars\n1!\n1"\n\$end/);
    assert.match(vcd, /#100\n0!/);
    assert.match(vcd, /#200\n1!\n0"/);
    assert.match(vcd, /#300\n0!/);
  });

  test('emits valid IEEE-1364 real analog VCD channels', () => {
    const vcd = scopeTracesToVcd(
      [
        {
          netId: 'VOUT',
          samples: [
            { tNs: 0, v: 0.0 },
            { tNs: 50, v: 1.65 },
            { tNs: 100, v: 3.3 },
          ],
        },
      ],
      { mode: 'real', date: '2026-01-01T00:00:00.000Z' },
    );

    assert.match(vcd, /\$var real 64 ! VOUT \$end/);
    assert.match(vcd, /#0\n\$dumpvars\nr0 !\n\$end/);
    assert.match(vcd, /#50\nr1\.65 !/);
    assert.match(vcd, /#100\nr3\.3 !/);
    assert.equal(scopeTracesToVcd([]), '');
  });

  test('ScopePanel wires Export .vcd button alongside CSV export', () => {
    const src = readFileSync(join(ROOT, 'src/components/ScopePanel.jsx'), 'utf8');
    assert.match(src, /import \{ scopeTracesToVcd \} from '\.\.\/model\/scope-vcd-export\.js';/);
    assert.match(src, /data-testid="bw-scope-trace-csv-download"/);
    assert.match(src, /data-testid="bw-scope-trace-vcd-download"/);
    assert.match(src, /scope-trace\.vcd/);
  });
});
