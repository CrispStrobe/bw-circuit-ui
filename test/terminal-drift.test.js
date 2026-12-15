/**
 * Terminal-drift regression: part kinds that must resolve through their
 * terminalsForKind to the default ['a','b'], silently breaking 180/819
 * benches (22%). Each has a parts-data sidecar with the FULL correct
 * terminal list; the sidecar-first lookup order must find them before
 * any hardcoded fallback shadows them.
 *
 * If this test fails, a sidecar was deleted or the sidecar-first
 * guard was bypassed — both produce the same silent 0-part board.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const partsDir = join(here, '../src/parts-data');
const circuitSrc = readFileSync(join(here, '../src/model/circuit.js'), 'utf8');
const canvasSrc = readFileSync(join(here, '../src/components/BoardCanvas.jsx'), 'utf8');

/**
 * Read a sidecar JSON and return its terminal names.
 */
function sidecarTerminals(kind) {
  try {
    const data = JSON.parse(readFileSync(join(partsDir, `${kind}.json`), 'utf8'));
    return (data.terminals || []).map(t => t.name);
  } catch { return null; }
}

// ── The five drifted kinds (stc-5d audit, 180/819 benches) ───────────

const DRIFTED = [
  { kind: 'attiny88',     minTerminals: 20, sample: ['pc6', 'pd0', 'vcc', 'gnd'] },
  { kind: 'ssd1306',      minTerminals: 4,  sample: ['vcc', 'gnd', 'sda', 'scl'] },
  { kind: 'matrix8x8',    minTerminals: 16, sample: ['col0', 'row0', 'col7', 'row7'] },
  { kind: 'slide_switch', minTerminals: 3,  sample: ['a', 'com', 'b'] },
  { kind: 'ili9341',      minTerminals: 9,  sample: ['vcc', 'gnd', 'cs', 'mosi', 'sck'] },
  { kind: 'lm358',        minTerminals: 8,  sample: ['vcc', 'gnd', '1_pos', '1_neg', '1_out', '2_out'] },
  { kind: 'lm324',        minTerminals: 14, sample: ['vcc', 'gnd', '1_out', '2_out', '3_out', '4_out'] },
  { kind: 'lm741',        minTerminals: 8, sample: ['offset_1', 'inn', 'inp', 'vneg', 'out', 'vpos', 'nc'] },
  { kind: 'lt1001',       minTerminals: 8, sample: ['offset_1', 'inn', 'inp', 'vneg', 'out', 'vpos', 'nc'] },
  { kind: 'lt1006',       minTerminals: 8, sample: ['offset_1', 'inn', 'inp', 'vneg', 'out', 'vpos', 'iset'] },
  { kind: 'lt1007',       minTerminals: 8, sample: ['offset_1', 'inn', 'inp', 'vneg', 'nc', 'out', 'vpos', 'offset_8'] },
  { kind: 'ad711',        minTerminals: 8, sample: ['offset_1', 'inn', 'inp', 'vneg', 'offset_5', 'out', 'vpos', 'nc'] },
  { kind: 'lt1014',       minTerminals: 14, sample: ['1_out', '1_neg', '1_pos', 'vpos', 'vneg', '4_out'] },
  { kind: 'adtl082',      minTerminals: 8, sample: ['1_out', '1_neg', '1_pos', 'vneg', '2_out', 'vpos'] },
  { kind: 'lt1678',       minTerminals: 8, sample: ['1_out', '1_neg', '1_pos', 'vneg', '2_out', 'vpos'] },
  { kind: 'ad8541',       minTerminals: 8, sample: ['nc_1', 'inn', 'inp', 'vneg', 'nc_5', 'out', 'vpos', 'nc_8'] },
  { kind: 'ad8602',       minTerminals: 8, sample: ['1_out', '1_neg', '1_pos', 'vneg', '2_pos', '2_neg', '2_out', 'vpos'] },
  { kind: 'ada4522_1',    minTerminals: 8, sample: ['nic_1', 'inn', 'inp', 'vneg', 'nic_5', 'out', 'vpos', 'nic_8'] },
  { kind: 'op747',        minTerminals: 14, sample: ['1_neg', '1_pos', 'vpos', '2_out', '4_out', 'vneg', '3_out', '1_out'] },
  { kind: 'adp7118',      minTerminals: 8, sample: ['vout_1', 'vout_2', 'sense_adj', 'gnd', 'en', 'ss', 'vin_7', 'vin_8'] },
  { kind: 'adp151',       minTerminals: 5, sample: ['vin', 'gnd', 'en', 'nc', 'vout'] },
  { kind: 'lt1763',       minTerminals: 8, sample: ['out', 'sense_adj', 'gnd_3', 'byp', 'shdn', 'gnd_6', 'gnd_7', 'in'] },
];

describe('terminal-drift regression: multi-terminal kinds resolve via sidecar', () => {
  for (const { kind, minTerminals, sample } of DRIFTED) {
    test(`${kind} sidecar has ≥${minTerminals} terminals`, () => {
      const terms = sidecarTerminals(kind);
      assert.ok(terms, `${kind}.json sidecar must exist`);
      assert.ok(terms.length >= minTerminals,
        `${kind} has ${terms.length} terminals (need ≥${minTerminals})`);
      for (const s of sample) {
        assert.ok(terms.includes(s), `${kind} sidecar must include '${s}'`);
      }
    });
  }

  test('LM324 has an explicit DIP label instead of a ghost face', () => {
    assert.match(canvasSrc, /lm324:\s*'LM324'/);
  });

  test('LM741 has an explicit DIP label instead of a generic ideal triangle', () => {
    assert.match(canvasSrc, /lm741:\s*'LM741'/);
  });

  test('LT1001 has an explicit DIP label instead of a generic ideal triangle', () => {
    assert.match(canvasSrc, /lt1001:\s*'LT1001'/);
  });

  test('LT1006 has an explicit SOIC label instead of a generic ideal triangle', () => {
    assert.match(canvasSrc, /lt1006:\s*'LT1006'/);
  });

  test('LT1007 has an explicit DIP label instead of a generic ideal triangle', () => {
    assert.match(canvasSrc, /lt1007:\s*'LT1007'/);
  });

  test('AD711 has an explicit DIP label instead of a generic ideal triangle', () => {
    assert.match(canvasSrc, /ad711:\s*'AD711'/);
  });

  test('LT1014 has an explicit DIP label instead of four unrelated ideal triangles', () => {
    assert.match(canvasSrc, /lt1014:\s*'LT1014'/);
  });

  test('ADTL082 has an explicit SOIC label instead of two unrelated ideal triangles', () => {
    assert.match(canvasSrc, /adtl082:\s*'ADTL082'/);
  });
  test('LT1678 has an explicit SOIC label instead of two unrelated ideal triangles', () => {
    assert.match(canvasSrc, /lt1678:\s*'LT1678'/);
  });
  test('AD8541 has an explicit SOIC-8 label instead of a generic ideal triangle', () => {
    assert.match(canvasSrc, /ad8541:\s*'AD8541'/);
  });
  test('AD8602 has an explicit SOIC-8 label instead of two generic ideal triangles', () => {
    assert.match(canvasSrc, /ad8602:\s*'AD8602'/);
  });
  test('ADA4522-1 has an explicit SOIC-8 label instead of a generic ideal triangle', () => {
    assert.match(canvasSrc, /ada4522_1:\s*'ADA4522-1'/);
  });
  test('OP747 has an explicit SOIC-14 label instead of four unrelated triangles', () => {
    assert.match(canvasSrc, /op747:\s*'OP747'/);
  });
});

// ── Sidecar-first guard is in place ──────────────────────────────────

describe('sidecar-first lookup order', () => {
  test('terminalsForKind checks sidecar BEFORE the switch', () => {
    // The sidecar lookup must appear before the `switch (kind) {` line
    const fnStart = circuitSrc.indexOf('function terminalsForKind');
    const switchStart = circuitSrc.indexOf('switch (kind)', fnStart);
    const sidecarCheck = circuitSrc.indexOf('sidecarTerminals(kind)', fnStart);
    assert.ok(sidecarCheck > 0, 'sidecarTerminals call exists');
    assert.ok(sidecarCheck < switchStart,
      'sidecar lookup must come BEFORE the hardcoded switch');
  });

  test('DYNAMIC_SWITCH_KINDS does NOT include the 5 drifted kinds', () => {
    const dynStart = circuitSrc.indexOf('DYNAMIC_SWITCH_KINDS');
    const dynEnd = circuitSrc.indexOf(']);', dynStart);
    const dynBlock = circuitSrc.slice(dynStart, dynEnd);
    for (const { kind } of DRIFTED) {
      assert.ok(!dynBlock.includes(`'${kind}'`),
        `${kind} must NOT be in DYNAMIC_SWITCH_KINDS (it has a sidecar)`);
    }
  });
});

// ── Catch-swallowing guard ───────────────────────────────────────────

describe('_syncNetlist catch records the error', () => {
  test('setNetlist catch stores netlistError', () => {
    // The board rebuild (setNetlist and its catch) shared by _syncNetlist and
    // syncWithExternalNets lives in _installBoard; both must route there.
    for (const caller of ['_syncNetlist({ fresh = false } = {}) {', 'syncWithExternalNets(nets, { fresh = false } = {}) {']) {
      const at = circuitSrc.indexOf(caller);
      assert.ok(at > 0, `${caller} definition found`);
      const body = circuitSrc.slice(at, at + circuitSrc.slice(at).search(/\n  \}\n/));
      assert.ok(body.includes('this._installBoard(folded, fresh)'), `${caller} rebuilds through _installBoard`);
    }
    const sig = '_installBoard(folded, fresh) {';
    const defIdx = circuitSrc.indexOf(sig);
    assert.ok(defIdx > 0, '_installBoard definition found');
    // Slice to the NEXT method definition rather than a fixed byte count.
    // A fixed window silently stops covering the method as it grows: at
    // 6000 bytes this guard began passing over a truncated body and then
    // failed outright when netlistError slid past the cut, reporting "catch
    // does not record the error" about a catch that still did.
    const rest = circuitSrc.slice(defIdx + sig.length);
    const nextDef = rest.search(/\n  [A-Za-z_]\w*\([^)]*\) \{/);
    assert.ok(nextDef > 0, 'found the end of _installBoard');
    const method = rest.slice(0, nextDef);
    assert.ok(method.includes('this.netlistError'), 'catch records the error');
    assert.ok(method.includes('console.warn'), 'catch warns to console');
  });
});

// ── Broad sidecar coverage: every gallery circuit part must resolve ───

describe('gallery coverage: no part kind falls to default [a,b]', () => {
  // Passives and power symbols genuinely have ≤ 2 terminals
  const TWO_TERMINAL_OK = new Set([
    'resistor', 'capacitor', 'inductor', 'led', 'diode', 'zener',
    'button', 'switch', 'buzzer', 'ldr', 'ntc', 'vcc', 'gnd',
    'vsource', 'battery', 'isource', 'breadboard', 'meter',
    'led_matrix', // legacy 2-pin shorthand
  ]);

  const galleryDir = join(here, '../gallery');
  let galleryKinds;
  try {
    const files = readdirSync(galleryDir).filter(f => f.endsWith('.json'));
    galleryKinds = new Set();
    for (const f of files) {
      const data = JSON.parse(readFileSync(join(galleryDir, f), 'utf8'));
      for (const p of data.parts || []) {
        if (p.kind) galleryKinds.add(p.kind);
      }
    }
  } catch { galleryKinds = null; }

  const skip = !galleryKinds && 'gallery dir not available';

  test('every gallery part kind has a sidecar with >2 terminals (or is a known passive)', { skip }, () => {
    const missing = [];
    for (const kind of galleryKinds) {
      if (TWO_TERMINAL_OK.has(kind)) continue;
      const terms = sidecarTerminals(kind);
      if (!terms || terms.length <= 2) {
        missing.push(kind);
      }
    }
    assert.equal(missing.length, 0,
      `gallery kinds falling to default [a,b]: ${missing.join(', ')}`);
  });
});
