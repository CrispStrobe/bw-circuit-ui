import './_setup.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  DEFAULT_TOLERANCES,
  buildCornerParameterSets,
  computeToleranceEnvelope,
  envelopeToSvgPoints,
  envelopeToSvgPolygon,
} from '../src/model/tolerance-bands.js';
import {
  REPORT_SECTIONS,
  SHARE_FRAGMENT_PREFIX,
  escapeHtml,
  sanitizeSvg,
  generateHtmlDesignReport,
  encodeCircuitShareFragment,
  decodeCircuitShareFragment,
} from '../src/model/design-report.js';
import { computeEnergyLedger } from '../src/model/energy-view.js';
import { Circuit } from '../src/model/circuit.js';

describe('UI-TOLERANCE-BANDS: tolerance-bands.js', () => {
  it('generates full-factorial deterministic worst-case corners for R/C/L parts', () => {
    const parts = [
      { id: 'R1', kind: 'resistor', params: { ohms: 1000, tolerance: 0.05 } },
      { id: 'C1', kind: 'capacitor', params: { farads: 1e-6, tolerancePct: 10 } },
      { id: 'L1', kind: 'inductor', params: { henries: 1e-3, tolerance: '±2%' } },
      { id: 'R_exact', kind: 'resistor', params: { ohms: 500, tolerance: 0 } },
      { id: 'V1', kind: 'vsource', params: { volts: 5 } },
    ];

    const cornersA = buildCornerParameterSets(parts, { maxCorners: 16 });
    const cornersB = buildCornerParameterSets(parts, { maxCorners: 16 });

    assert.equal(cornersA.length, 8);
    assert.deepEqual(cornersA, cornersB);

    // Excluded exact resistor and untoleranced voltage source
    for (const c of cornersA) {
      assert.equal(c.isNominal, false);
      assert.equal('R_exact' in c.values, false);
      assert.equal('V1' in c.values, false);
      assert.ok(Math.abs(c.values.R1 - 950) < 1e-9 || Math.abs(c.values.R1 - 1050) < 1e-9);
      assert.ok(Math.abs(c.values.C1 - 0.9e-6) < 1e-15 || Math.abs(c.values.C1 - 1.1e-6) < 1e-15);
      assert.ok(Math.abs(c.values.L1 - 0.98e-3) < 1e-12 || Math.abs(c.values.L1 - 1.02e-3) < 1e-12);
    }

    // All-min is first, all-max is last
    assert.deepEqual(cornersA[0].signs, { R1: -1, C1: -1, L1: -1 });
    assert.deepEqual(cornersA[7].signs, { R1: 1, C1: 1, L1: 1 });
    assert.equal(cornersA[0].overrides.R1.param, 'ohms');
    assert.equal(cornersA[0].overrides.C1.param, 'farads');
    assert.equal(cornersA[0].overrides.L1.param, 'henries');
  });

  it('caps large part counts deterministically at maxCorners while preserving extreme and ratio corners', () => {
    const parts = Array.from({ length: 8 }, (_, i) => ({
      id: `R${i + 1}`,
      kind: 'resistor',
      params: { ohms: 1000 * (i + 1) }, // uses DEFAULT_TOLERANCES.resistor (5%)
    }));

    assert.equal(DEFAULT_TOLERANCES.resistor, 0.05);
    const corners = buildCornerParameterSets(parts, { maxCorners: 16 });
    assert.equal(corners.length, 16);

    // All sign vectors are unique
    const keys = new Set(corners.map((c) => Object.values(c.signs).join(',')));
    assert.equal(keys.size, 16);

    // Includes all-min, all-max, and both alternating antithetic ratio corners
    assert.ok(keys.has('-1,-1,-1,-1,-1,-1,-1,-1'));
    assert.ok(keys.has('1,1,1,1,1,1,1,1'));
    assert.ok(keys.has('-1,1,-1,1,-1,1,-1,1'));
    assert.ok(keys.has('1,-1,1,-1,1,-1,1,-1'));

    // Nominal inclusion & zero budget edge cases
    const withNom = buildCornerParameterSets(parts.slice(0, 2), { maxCorners: 16, includeNominal: true });
    assert.equal(withNom.length, 5);
    assert.equal(withNom[0].isNominal, true);
    assert.equal(withNom[0].values.R1, 1000);
    assert.deepEqual(buildCornerParameterSets(parts, { maxCorners: 0 }), []);
    assert.deepEqual(buildCornerParameterSets([], { maxCorners: 16 }), []);
  });

  it('computes per-sample { time, nominal, min, max, spread } envelope across aligned and mismatched grids', () => {
    const t = [0, 0.5, 1.0];
    const env = computeToleranceEnvelope([
      { time: t, values: [0, 1.0, 2.0] },
      { time: t, values: [0, 1.2, 2.4] },
      { time: t, values: [0, 0.8, 1.6] },
    ]);

    assert.equal(env.length, 3);
    assert.deepEqual(env[0], { time: 0, nominal: 0, min: 0, max: 0, spread: 0 });
    assert.equal(env[1].time, 0.5);
    assert.ok(Math.abs(env[1].nominal - 1.0) < 1e-12);
    assert.ok(Math.abs(env[1].min - 0.8) < 1e-12);
    assert.ok(Math.abs(env[1].max - 1.2) < 1e-12);
    assert.ok(Math.abs(env[1].spread - 0.4) < 1e-12);
    assert.ok(Math.abs(env[2].spread - 0.8) < 1e-12);

    // Adaptive / mismatched time grids resampled onto nominal grid
    const resampled = computeToleranceEnvelope(
      [
        { time: [0, 1], values: [0, 10] }, // linear 10*t -> 5 at t=0.5
        { time: [0, 0.25, 1], values: [0, 2, 8] }, // at t=0.5 -> 2 + (8-2)*(0.25/0.75) = 4
      ],
      { nominalTrace: { time: [0, 0.5, 1], values: [0, 4.5, 9] } },
    );

    assert.equal(resampled.length, 3);
    assert.ok(Math.abs(resampled[1].min - 4) < 1e-12);
    assert.ok(Math.abs(resampled[1].max - 5) < 1e-12);
    assert.ok(Math.abs(resampled[1].nominal - 4.5) < 1e-12);
    assert.ok(Math.abs(resampled[1].spread - 1) < 1e-12);

    // Numeric array format with dt + empty edge case
    const fromNums = computeToleranceEnvelope([[1, 2], [3, 4]], { dt: 0.1 });
    assert.equal(fromNums.length, 2);
    assert.ok(Math.abs(fromNums[1].time - 0.1) < 1e-12);
    assert.equal(fromNums[0].spread, 2);
    assert.deepEqual(computeToleranceEnvelope([]), []);
  });

  it('produces valid SVG <polygon points="..."> with upper-forward / lower-reverse winding', () => {
    const env = [
      { time: 0, nominal: 1, min: 0.5, max: 1.5, spread: 1 },
      { time: 1, nominal: 2, min: 1.5, max: 2.5, spread: 1 },
      { time: 2, nominal: 3, min: 2.0, max: 4.0, spread: 2 },
    ];
    const xScale = (t) => t * 100;
    const yScale = (v) => 100 - v * 10;

    const pts = envelopeToSvgPoints(env, { xScale, yScale });
    assert.equal(pts, '0,85 100,75 200,60 200,80 100,85 0,95');

    const poly = envelopeToSvgPolygon(env, {
      xScale,
      yScale,
      fill: '#2563eb',
      fillOpacity: 0.25,
      className: 'tol-band',
    });
    assert.ok(poly.startsWith('<polygon '));
    assert.ok(poly.endsWith('/>'));
    assert.ok(poly.includes(`points="${pts}"`));
    assert.ok(poly.includes('fill="#2563eb"'));
    assert.ok(poly.includes('fill-opacity="0.25"'));
    assert.ok(poly.includes('class="tol-band"'));

    // Degenerate inputs return empty string
    assert.equal(envelopeToSvgPolygon([]), '');
    assert.equal(envelopeToSvgPolygon([env[0]]), '');
  });
});

describe('UI-REPORTS-SHARE: design-report.js', () => {
  const sampleLedger = computeEnergyLedger(
    [
      { id: 'V1', kind: 'vsource', params: { volts: 5 } },
      { id: 'R1', kind: 'resistor', params: { ohms: 100, maxPowerW: 0.25 } },
    ],
    { V1: -0.05, R1: 0.05 },
    { 'V1:pos': 5, 'V1:neg': 0, 'R1:a': 5, 'R1:b': 0 },
  );

  const fullPayload = {
    title: 'RC Filter Verification',
    subtitle: 'Rev B',
    author: 'Test Engineer',
    timestamp: '2026-12-19T00:00:00Z',
    schematicSvg: '<svg viewBox="0 0 100 50"><rect x="10" y="10" width="80" height="30" /></svg>',
    bom: [
      { ref: 'R1', kind: 'resistor', value: '1k', qty: 1, notes: '0603 1%' },
      { ref: 'C1', kind: 'capacitor', value: '100nF', qty: 1, notes: 'C0G' },
    ],
    energyLedger: sampleLedger,
    derating: [
      { part: 'R1', parameter: 'Power', actual: '250 mW', rated: '250 mW', utilizationPct: 100, status: 'WARN' },
    ],
    analyses: [
      {
        title: 'AC Bode Sweep',
        summary: 'Single-pole low-pass response',
        metrics: { f3dB_Hz: 1591.5, phaseMarginDeg: 89.4 },
      },
    ],
    toleranceYield: {
      totalRuns: 16,
      passRuns: 15,
      yieldPct: 93.75,
      worstMin: 1480,
      worstMax: 1710,
      corners: [
        { id: 'corner-0', label: 'R1:-5%, C1:-10%', metric: 'f3dB', value: 1710, pass: false },
        { id: 'corner-1', label: 'R1:+5%, C1:+10%', metric: 'f3dB', value: 1480, pass: true },
      ],
    },
    measures: [
      { name: 'f3dB', value: 1591.5, unit: 'Hz', spec: '1500..1700 Hz', margin: '+91.5 Hz', pass: true },
      { name: 'vout_dc', value: 4.98, unit: 'V', spec: '>= 4.9 V', margin: '+80 mV', pass: true },
    ],
    diagnostics: [
      { severity: 'warning', code: 'DRC-01', message: 'Unconnected test pad', location: 'TP1' },
    ],
  };

  it('generates a complete, self-contained, printable offline HTML report with all sections', () => {
    const progressEvents = [];
    const html = generateHtmlDesignReport(fullPayload, {
      onProgress: (ev) => progressEvents.push(ev),
    });

    assert.ok(html.startsWith('<!DOCTYPE html>'));
    assert.ok(html.includes('@media print'));
    assert.ok(html.includes('RC Filter Verification'));
    assert.ok(html.includes('ALL PASS'));

    // Zero external network assets
    assert.equal(/<script\b/i.test(html), false);
    assert.equal(/<link\b[^>]+href=/i.test(html), false);
    assert.equal(/https?:\/\//i.test(html), false);

    // Every section present
    for (const sec of REPORT_SECTIONS) {
      assert.ok(html.includes(`data-section="${sec}"`), `missing section ${sec}`);
    }

    // Progress callback fired monotonically for every section
    assert.equal(progressEvents.length, REPORT_SECTIONS.length);
    assert.equal(progressEvents[0].completed, 1);
    assert.equal(progressEvents[progressEvents.length - 1].completed, REPORT_SECTIONS.length);
    assert.equal(progressEvents[progressEvents.length - 1].fraction, 1);
  });

  it('respects selectable sections (array and object map)', () => {
    const htmlArr = generateHtmlDesignReport(fullPayload, { sections: ['bom', 'measures'] });
    assert.ok(htmlArr.includes('data-section="bom"'));
    assert.ok(htmlArr.includes('data-section="measures"'));
    assert.equal(htmlArr.includes('data-section="schematicSvg"'), false);
    assert.equal(htmlArr.includes('data-section="diagnostics"'), false);

    const htmlObj = generateHtmlDesignReport(fullPayload, {
      sections: { derating: true, toleranceYield: true, bom: false },
    });
    assert.ok(htmlObj.includes('data-section="derating"'));
    assert.ok(htmlObj.includes('data-section="toleranceYield"'));
    assert.equal(htmlObj.includes('data-section="bom"'), false);
  });

  it('neutralizes XSS in text fields and inline SVGs', () => {
    const hostilePayload = {
      title: '<script>alert("title")</script> & "Quotes"',
      schematicSvg: '<svg><script>alert(1)</script><rect onload="evil()" onclick="bad()" /><a xlink:href="javascript:alert(2)">x</a><foreignObject><div>bad</div></foreignObject></svg>',
      bom: [{ ref: '<img src=x onerror=alert(3)>', kind: 'resistor', value: '1k' }],
      measures: [{ name: '<b>M1</b>', value: 1, spec: '< 2', pass: false }],
      diagnostics: [{ severity: 'error', message: '<svg onload=alert(4)>' }],
    };

    const html = generateHtmlDesignReport(hostilePayload);
    assert.equal(/<script\b/i.test(html), false);
    assert.equal(/<foreignObject\b/i.test(html), false);
    assert.equal(/<[^>]*\sonload=/i.test(html), false);
    assert.equal(/<[^>]*\sonclick=/i.test(html), false);
    assert.equal(/<[^>]*\sonerror=/i.test(html), false);
    assert.equal(/javascript:/i.test(html), false);
    assert.ok(html.includes('&lt;script&gt;alert(&quot;title&quot;)&lt;/script&gt;'));
    assert.ok(html.includes('&lt;svg onload=alert(4)&gt;'));
    assert.ok(html.includes('0/1 PASS'));

    // Direct helper sanity checks
    assert.equal(escapeHtml(`<&>"'`), '&lt;&amp;&gt;&quot;&#39;');
    assert.equal(sanitizeSvg('<svg><script>x</script><circle r="5" /></svg>'), '<svg><circle r="5" /></svg>');
  });

  it('honors AbortSignal before and during report generation', () => {
    const preAborted = new AbortController();
    preAborted.abort();
    assert.throws(
      () => generateHtmlDesignReport(fullPayload, { signal: preAborted.signal }),
      (err) => err.name === 'AbortError',
    );

    const midController = new AbortController();
    let seen = 0;
    assert.throws(
      () => generateHtmlDesignReport(fullPayload, {
        signal: midController.signal,
        onProgress: ({ completed }) => {
          seen = completed;
          if (completed === 2) midController.abort();
        },
      }),
      (err) => err.name === 'AbortError',
    );
    assert.equal(seen, 2);
  });

  it('encodes and decodes #cw1= circuit share fragments deterministically and losslessly', () => {
    const circuit = new Circuit(5.0);
    circuit.addPart('resistor', 100, 100, { ohms: 4700, label: 'R_Ω_µF' });
    circuit.addPart('capacitor', 200, 100, { farads: 1e-6, label: 'C_日本語' });
    const json = circuit.toJSON();

    const fragment = encodeCircuitShareFragment(json);
    assert.ok(fragment.startsWith(SHARE_FRAGMENT_PREFIX));
    assert.match(fragment.slice(SHARE_FRAGMENT_PREFIX.length), /^[A-Za-z0-9_-]+$/);

    // Lossless round-trip from #cw1=..., full URL, and bare cw1=...
    assert.deepEqual(decodeCircuitShareFragment(fragment), json);
    assert.deepEqual(decodeCircuitShareFragment(`https://example.invalid/bench${fragment}`), json);
    assert.deepEqual(decodeCircuitShareFragment(fragment.slice(1)), json);

    // Deterministic regardless of key insertion order
    const objA = { wires: [], parts: [{ id: 'R1', kind: 'resistor', ohms: 1000 }], vcc: 5 };
    const objB = { vcc: 5, parts: [{ ohms: 1000, kind: 'resistor', id: 'R1' }], wires: [] };
    assert.equal(encodeCircuitShareFragment(objA), encodeCircuitShareFragment(objB));
  });

  it('validates version, base64url syntax, schema, and byte-size limits on share fragments', () => {
    assert.throws(() => encodeCircuitShareFragment(null), /plain JSON object/);
    assert.throws(() => encodeCircuitShareFragment({ wires: [] }), /"parts" array/);
    assert.throws(() => encodeCircuitShareFragment({ parts: [], wires: 'bad' }), /"wires" must be an array/);
    assert.throws(
      () => encodeCircuitShareFragment({ parts: [{ id: 'R1', data: 'x'.repeat(200) }] }, { maxBytes: 64 }),
      /exceeds maxBytes/,
    );

    const cyclic = { parts: [] };
    cyclic.self = cyclic;
    assert.throws(() => encodeCircuitShareFragment(cyclic), /circular/);

    assert.throws(() => decodeCircuitShareFragment(''), /non-empty string/);
    assert.throws(() => decodeCircuitShareFragment('#cw2=abc'), /unsupported share fragment version/);
    assert.throws(() => decodeCircuitShareFragment('#cw1=not+valid/base64='), /invalid base64url/);
    assert.throws(() => decodeCircuitShareFragment('#cw1=e30'), /"parts" array/); // "{}"
    assert.throws(
      () => decodeCircuitShareFragment(encodeCircuitShareFragment({ parts: [{ id: 'R1', x: 'a'.repeat(100) }] }), { maxBytes: 32 }),
      /exceeds maxBytes/,
    );
  });

  it('re-exports tolerance-band and design-report APIs from src/index.js', () => {
    const indexPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/index.js');
    const src = readFileSync(indexPath, 'utf-8');
    for (const sym of [
      'buildCornerParameterSets',
      'computeToleranceEnvelope',
      'envelopeToSvgPolygon',
      'generateHtmlDesignReport',
      'encodeCircuitShareFragment',
      'decodeCircuitShareFragment',
    ]) {
      assert.ok(src.includes(sym), `src/index.js should export ${sym}`);
    }
  });
});
