/**
 * Unit tests for UI-SCOPE-GPU (`src/model/scope-gpu.js`):
 * - 100k-point pixel-column min/max decimation preserving exact spikes
 * - Incremental column append matching batch decimation bit-for-bit
 * - Smart offset-base axis formatting (12 V ± 5 mV, 3.3 V ± 20 µV, 0..5 V, sigFigs 3..9)
 * - Deduplicated solver-notes legend chip aggregation
 * - WebGL2 column-strip NDC vertex bounds [-1, 1] and WebGL2 -> Canvas2D -> noop fallback
 *
 * @module
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MIN_AXIS_SIG_FIGS,
  MAX_AXIS_SIG_FIGS,
  createColumnBuffer,
  decimateToPixelColumns,
  appendColumnSamples,
  formatSmartAxis,
  summarizeSolverNotes,
  buildColumnStripVertices,
  createScopeTraceRenderer,
} from '../src/model/scope-gpu.js';

describe('scope-gpu: pixel-column min/max decimation & incremental append', () => {
  test('100k-point decimation preserves exact global min/max spikes with zero dropped peaks', () => {
    const N = 100_000;
    const times = new Float64Array(N);
    const values = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      times[i] = i * 1e-6; // 0 .. ~0.1 s
      values[i] = 2.5 + 0.5 * Math.sin(i * 0.01);
    }

    // Inject narrow single-sample glitches well inside dense pixel columns.
    const positiveSpike = 18.75;
    const negativeSpike = -11.25;
    values[17_321] = positiveSpike;
    values[82_459] = negativeSpike;

    const widthPx = 512;
    const dec = decimateToPixelColumns(times, values, {
      xMin: 0,
      xMax: (N - 1) * 1e-6,
      widthPx,
    });

    assert.ok(dec.colMin instanceof Float32Array);
    assert.ok(dec.colMax instanceof Float32Array);
    assert.ok(dec.colCount instanceof Uint32Array);
    assert.equal(dec.colMin.length, widthPx);
    assert.equal(dec.colMax.length, widthPx);
    assert.equal(dec.colCount.length, widthPx);

    let globalMin = Infinity;
    let globalMax = -Infinity;
    let totalCount = 0;
    for (let c = 0; c < widthPx; c++) {
      assert.ok(dec.colCount[c] > 0, `column ${c} should be populated`);
      totalCount += dec.colCount[c];
      if (dec.colMin[c] < globalMin) globalMin = dec.colMin[c];
      if (dec.colMax[c] > globalMax) globalMax = dec.colMax[c];
    }

    assert.equal(totalCount, N);
    assert.equal(globalMax, positiveSpike);
    assert.equal(globalMin, negativeSpike);
  });

  test('incremental appendColumnSamples matches batch decimateToPixelColumns bit-for-bit', () => {
    const N = 12_000;
    const times = new Float64Array(N);
    const values = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      times[i] = i * 1e-5;
      values[i] = Math.cos(i * 0.03) * 3.0 + (i === 4321 ? 9.5 : 0) + (i === 9876 ? -7.25 : 0);
    }

    const opts = { xMin: 0, xMax: (N - 1) * 1e-5, widthPx: 256 };
    const batch = decimateToPixelColumns(times, values, opts);

    const live = createColumnBuffer(opts.widthPx, opts);
    const chunkSize = 777;
    for (let start = 0; start < N; start += chunkSize) {
      const end = Math.min(N, start + chunkSize);
      appendColumnSamples(live, times.subarray(start, end), values.subarray(start, end));
    }

    assert.deepEqual(Array.from(live.colCount), Array.from(batch.colCount));
    for (let c = 0; c < opts.widthPx; c++) {
      if (batch.colCount[c] === 0) {
        assert.ok(Number.isNaN(live.colMin[c]));
        assert.ok(Number.isNaN(live.colMax[c]));
      } else {
        assert.equal(live.colMin[c], batch.colMin[c]);
        assert.equal(live.colMax[c], batch.colMax[c]);
      }
    }
  });

  test('unwritten columns stay NaN and out-of-window or NaN samples are ignored', () => {
    const times = [-1, 0.0, 0.05, 0.95, 1.0, 2.0, NaN];
    const values = [99, 1.0, 2.0, 3.0, 4.0, -99, 5.0];
    const dec = decimateToPixelColumns(times, values, { xMin: 0, xMax: 1, widthPx: 10 });

    assert.equal(dec.colCount[0], 2);
    assert.equal(dec.colMin[0], 1.0);
    assert.equal(dec.colMax[0], 2.0);
    assert.equal(dec.colCount[5], 0);
    assert.ok(Number.isNaN(dec.colMin[5]));
    assert.ok(Number.isNaN(dec.colMax[5]));
    assert.equal(dec.colCount[9], 2);
    assert.equal(dec.colMin[9], 3.0);
    assert.equal(dec.colMax[9], 4.0);
  });
});

describe('scope-gpu: smart offset-base axis formatting', () => {
  test('12.000 V ± 5 mV extracts +12 V base offset and compact mV delta ticks', () => {
    const axis = formatSmartAxis(11.995, 12.005, { unit: 'V', sigFigs: 6, maxTicks: 6 });

    assert.equal(axis.useOffset, true);
    assert.equal(axis.offset, 12);
    assert.equal(axis.baseLabel, '+12.0000 V');
    assert.equal(axis.tickUnit, 'mV');
    assert.ok(axis.ticks.length >= 3 && axis.ticks.length <= 6);

    const labels = axis.ticks.map((t) => t.label);
    assert.ok(labels.includes('0'), `expected zero delta tick in ${JSON.stringify(labels)}`);
    assert.ok(labels.some((l) => l.startsWith('+') && l.endsWith('mV')), `expected +mV tick in ${JSON.stringify(labels)}`);
    assert.ok(labels.some((l) => l.startsWith('-') && l.endsWith('mV')), `expected -mV tick in ${JSON.stringify(labels)}`);
  });

  test('3.300 V ± 20 µV extracts +3.3 V base offset and compact µV delta ticks', () => {
    const axis = formatSmartAxis(3.29998, 3.30002, { unit: 'V', sigFigs: 4, maxTicks: 6 });

    assert.equal(axis.useOffset, true);
    assert.equal(axis.offset, 3.3);
    assert.equal(axis.baseLabel, '+3.300 V');
    assert.equal(axis.tickUnit, 'µV');

    const labels = axis.ticks.map((t) => t.label);
    assert.ok(labels.includes('0'));
    assert.ok(labels.includes('+20 µV'));
    assert.ok(labels.includes('-20 µV'));
  });

  test('standard 0..5 V uses standard SI-scaled ticks with no offset base', () => {
    const axis = formatSmartAxis(0, 5, { unit: 'V', sigFigs: 4, maxTicks: 6 });

    assert.equal(axis.useOffset, false);
    assert.equal(axis.offset, 0);
    assert.equal(axis.baseLabel, null);
    assert.equal(axis.tickUnit, 'V');
    assert.deepEqual(
      axis.ticks.map((t) => t.label),
      ['0 V', '1 V', '2 V', '3 V', '4 V', '5 V'],
    );
  });

  test('sigFigs clamps cleanly to 3..9 and adjusts baseLabel precision across the range', () => {
    const low = formatSmartAxis(11.995, 12.005, { unit: 'V', sigFigs: 1 });
    assert.equal(low.sigFigs, MIN_AXIS_SIG_FIGS);
    assert.equal(low.baseLabel, '+12.0 V');

    const high = formatSmartAxis(11.995, 12.005, { unit: 'V', sigFigs: 15 });
    assert.equal(high.sigFigs, MAX_AXIS_SIG_FIGS);
    assert.equal(high.baseLabel, '+12.0000000 V');

    let prevLen = 0;
    for (let sf = MIN_AXIS_SIG_FIGS; sf <= MAX_AXIS_SIG_FIGS; sf++) {
      const axis = formatSmartAxis(11.995, 12.005, { unit: 'V', sigFigs: sf });
      assert.equal(axis.sigFigs, sf);
      assert.ok(axis.baseLabel.length > prevLen, `sigFigs=${sf} should lengthen baseLabel`);
      prevLen = axis.baseLabel.length;
    }
  });
});

describe('scope-gpu: deduplicated solver-notes legend chip', () => {
  test('deduplicates repeated rescue, damping, and clipping notes with severity ordering', () => {
    const summary = summarizeSolverNotes([
      'gmin stepping rescue applied at t=1.2ms',
      'gmin stepping rescue applied at t=1.4ms',
      { code: 'damping', label: 'Newton damping', severity: 'warning', count: 3 },
      'output clipped to rail',
      'output clipped to rail',
      { code: 'solver-failure', label: 'Matrix singular', severity: 'error' },
    ]);

    assert.equal(summary.total, 8);
    assert.equal(summary.items.length, 4);
    assert.equal(summary.badge, '4 solver notes (8)');
    // Highest severity ('error') sorts first.
    assert.equal(summary.items[0].code, 'solver-failure');
    assert.equal(summary.items[0].severity, 'error');
    assert.equal(summary.items[0].count, 1);

    const byCode = new Map(summary.items.map((item) => [item.code, item]));
    assert.equal(byCode.get('damping').count, 3);
    assert.equal(byCode.get('damping').severity, 'warn');
    assert.equal(byCode.get('gmin-stepping').count, 2);
    assert.equal(byCode.get('clipping').count, 2);
  });

  test('handles empty input and single deduplicated note badge cleanly', () => {
    assert.deepEqual(summarizeSolverNotes([]), { total: 0, badge: '', items: [] });
    assert.deepEqual(summarizeSolverNotes(null), { total: 0, badge: '', items: [] });

    const single = summarizeSolverNotes(['Newton damping active', 'Newton damping active']);
    assert.equal(single.total, 2);
    assert.equal(single.items.length, 1);
    assert.equal(single.badge, 'Newton damping (×2)');
  });
});

describe('scope-gpu: WebGL2 column-strip vertices & renderer fallback', () => {
  test('buildColumnStripVertices outputs finite NDC coordinates strictly within [-1, 1]', () => {
    const colMin = new Float32Array([0, 1, NaN, -50, 2.5]);
    const colMax = new Float32Array([2, 4, NaN, 50, 5.0]);
    const verts = buildColumnStripVertices(colMin, colMax, { yMin: 0, yMax: 5 });

    assert.ok(verts instanceof Float32Array);
    // 4 valid columns -> 8 vertices + 2 degenerate bridge vertices across the NaN gap = 10 vertices = 20 floats
    assert.equal(verts.length, 20);
    for (let i = 0; i < verts.length; i++) {
      assert.ok(Number.isFinite(verts[i]), `vertex float ${i} must be finite`);
      assert.ok(verts[i] >= -1 && verts[i] <= 1, `vertex float ${i} (${verts[i]}) out of [-1, 1]`);
    }
    // First column sits at x = -1, last column sits at x = +1.
    assert.equal(verts[0], -1);
    assert.equal(verts[verts.length - 2], 1);
  });

  test('createScopeTraceRenderer selects WebGL2 when available and falls back to Canvas2D / noop', () => {
    const drawCalls = [];
    const mockGl = {
      VERTEX_SHADER: 0x8b31,
      FRAGMENT_SHADER: 0x8b30,
      COMPILE_STATUS: 0x8b81,
      LINK_STATUS: 0x8b82,
      ARRAY_BUFFER: 0x8892,
      DYNAMIC_DRAW: 0x88e8,
      FLOAT: 0x1406,
      TRIANGLE_STRIP: 0x0005,
      COLOR_BUFFER_BIT: 0x4000,
      createShader: () => ({}),
      shaderSource: () => {},
      compileShader: () => {},
      getShaderParameter: () => true,
      createProgram: () => ({}),
      attachShader: () => {},
      linkProgram: () => {},
      getProgramParameter: () => true,
      getAttribLocation: () => 0,
      getUniformLocation: () => ({}),
      createBuffer: () => ({}),
      viewport: () => {},
      clearColor: () => {},
      clear: () => {},
      useProgram: () => {},
      uniform4f: () => {},
      bindBuffer: () => {},
      bufferData: () => {},
      enableVertexAttribArray: () => {},
      vertexAttribPointer: () => {},
      drawArrays: (mode, first, count) => { drawCalls.push({ mode, first, count }); },
      deleteBuffer: () => {},
      deleteProgram: () => {},
      deleteShader: () => {},
    };

    const webglCanvas = { width: 320, height: 180, getContext: (id) => (id === 'webgl2' ? mockGl : null) };
    const glRenderer = createScopeTraceRenderer(webglCanvas);
    assert.equal(glRenderer.backend, 'webgl2');
    glRenderer.clear('#0d1420');
    const cols = decimateToPixelColumns([0, 0.5, 1], [1, 3, 2], { xMin: 0, xMax: 1, widthPx: 4 });
    const count = glRenderer.drawTrace(cols, { yMin: 0, yMax: 5, color: '#2ecc71' });
    assert.ok(count > 0);
    assert.equal(drawCalls.length, 1);
    glRenderer.dispose();

    let stroked = false;
    const mock2d = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      fillRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      stroke: () => { stroked = true; },
    };
    const canvas2d = { width: 320, height: 180, getContext: (id) => (id === '2d' ? mock2d : null) };
    const fallbackRenderer = createScopeTraceRenderer(canvas2d);
    assert.equal(fallbackRenderer.backend, 'canvas2d');
    fallbackRenderer.clear();
    const drawn = fallbackRenderer.drawTrace(cols, { yMin: 0, yMax: 5, color: '#3498db' });
    assert.ok(drawn > 0);
    assert.equal(stroked, true);
    fallbackRenderer.dispose();

    const noopRenderer = createScopeTraceRenderer(null);
    assert.equal(noopRenderer.backend, 'noop');
    assert.equal(noopRenderer.drawTrace(cols, { yMin: 0, yMax: 5 }), 0);
  });
});
