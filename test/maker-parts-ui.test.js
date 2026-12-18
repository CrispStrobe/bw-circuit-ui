import './_setup.js';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PALETTE_DE, paletteText } from '../src/i18n/palette-de.js';
import { ART_FACE_KINDS } from '../src/model/part-art.js';
import { Circuit } from '../src/model/circuit.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const MCP23017_EXPECTED_TERMINALS = new Set([
  'vcc', 'gnd', 'sda', 'scl',
  'a0', 'a1', 'a2', 'reset',
  'inta', 'intb',
  'gpa0', 'gpa1', 'gpa2', 'gpa3', 'gpa4', 'gpa5', 'gpa6', 'gpa7',
  'gpb0', 'gpb1', 'gpb2', 'gpb3', 'gpb4', 'gpb5', 'gpb6', 'gpb7',
]);

const SHT3X_EXPECTED_TERMINALS = ['vcc', 'gnd', 'sda', 'scl', 'addr', 'nreset', 'alert'];

describe('UI-MAKER-PARTS: MCP23017 and SHT3x', () => {
  it('MCP23017 sidecar defines exact 26 terminals and straddling DIP footprint', () => {
    const sc = JSON.parse(read('src/parts-data/mcp23017.json'));
    assert.equal(sc.kind, 'mcp23017');
    assert.equal(sc.terminals.length, 26);
    assert.deepEqual(new Set(sc.terminals.map(t => t.name)), MCP23017_EXPECTED_TERMINALS);
    assert.equal(sc.footprint.straddlesGutter, true);
    assert.equal(sc.footprint.minCols, 13);
    assert.equal(Object.keys(sc.footprint.leads).length, 26);
    assert.ok(ART_FACE_KINDS.includes('mcp23017'), 'mcp23017 is in ART_FACE_KINDS');
  });

  it('MCP23017 SVG preserves viewBox and draws silkscreen and pin labels', () => {
    const svg = read('src/parts-data/mcp23017.svg');
    assert.match(svg, /viewBox="0 0 188 38"/);
    assert.match(svg, />MCP23017</);
    for (const label of ['gpb0', 'gpb7', 'vcc', 'gnd', 'scl', 'sda', 'a0', 'a1', 'a2', 'inta', 'intb', 'gpa0', 'gpa7']) {
      assert.ok(svg.includes(`>${label}<`), `MCP23017 SVG labels ${label}`);
    }
  });

  it('SHT3x sidecar defines exact 7 terminals and single-row breadboard footprint', () => {
    const sc = JSON.parse(read('src/parts-data/sht3x.json'));
    assert.equal(sc.kind, 'sht3x');
    assert.deepEqual(sc.terminals.map(t => t.name), SHT3X_EXPECTED_TERMINALS);
    assert.equal(sc.footprint.refTerminal, 'vcc');
    assert.equal(Object.keys(sc.footprint.leads).length, 7);
    assert.ok(ART_FACE_KINDS.includes('sht3x'), 'sht3x is in ART_FACE_KINDS');
  });

  it('SHT3x SVG preserves viewBox and draws sensor membrane, silkscreen, and pin labels', () => {
    const svg = read('src/parts-data/sht3x.svg');
    assert.match(svg, /viewBox="0 0 104 44"/);
    assert.match(svg, />SHT3x</);
    for (const label of ['VCC', 'GND', 'SDA', 'SCL', 'ADR', 'RST', 'ALR']) {
      assert.ok(svg.includes(`>${label}<`), `SHT3x SVG labels ${label}`);
    }
  });

  it('PartPalette lists MCP23017 and SHT3x with complete EN/DE i18n strings', () => {
    const palette = read('src/components/PartPalette.jsx');
    assert.match(palette, /kind:\s*'mcp23017',\s*label:\s*'MCP23017'/);
    assert.match(palette, /kind:\s*'sht3x',\s*label:\s*'SHT3x Temp\/RH'/);

    assert.equal(paletteText('I²C 16-bit GPIO expander', 'de'), 'I²C-16-Bit-GPIO-Expander');
    assert.equal(paletteText('SHT3x Temp/RH', 'de'), 'SHT3x Temp./Feuchte');
    assert.equal(
      PALETTE_DE['I²C temperature & humidity sensor (SHT30/31/35)'],
      'I²C-Temperatur- & Feuchtigkeitssensor (SHT30/31/35)',
    );
  });

  it('Circuit can place MCP23017 and SHT3x and round-trip them through JSON', () => {
    const c = new Circuit(5);
    const exp = c.addPart('mcp23017', {}, 100, 100);
    const sensor = c.addPart('sht3x', {}, 320, 100);
    assert.equal(exp.terminals.length, 26);
    assert.deepEqual(sensor.terminals, SHT3X_EXPECTED_TERMINALS);

    const roundTripped = Circuit.fromJSON(c.toJSON());
    assert.equal(roundTripped.parts.find(p => p.id === exp.id).terminals.length, 26);
    assert.deepEqual(roundTripped.parts.find(p => p.id === sensor.id).terminals, SHT3X_EXPECTED_TERMINALS);
  });
});
