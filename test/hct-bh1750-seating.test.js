/**
 * 74HCT chips and the BH1750 module are drawn and seated, not left floating.
 *
 * Brickwright's CrispLib sensor benches use a 74HCT245 level shifter and a
 * BH1750 light sensor. Neither kind had a sidecar, so seat-examples.mjs left
 * both off the breadboard with drawn wires to every partner.
 */
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { getDevice } from 'bw-board/devices.js';
import { getSidecar, resolveArtSlug, registeredKinds } from '../src/model/parts-registry.js';
import { FOOTPRINTS } from '../src/model/footprints.js';

const names = sc => (sc?.terminals || []).map(t => t.name);

test('a 74HCT chip borrows its 74HC twin sidecar, relabelled, and keeps the engine terminals', () => {
  const hct = getSidecar('74hct245');
  const hc = getSidecar('74hc245');
  assert.ok(hct, '74hct245 resolves to a sidecar');
  assert.equal(hct.kind, '74hct245');
  assert.deepEqual(names(hct), names(hc));
  assert.equal(hct.dip.label, '74HCT245');
  assert.equal(hc.dip.label, '74HC245', 'the twin is not modified');
  assert.deepEqual([...names(hct)].sort(), [...getDevice('74hct245').terminals].sort());
  assert.ok(FOOTPRINTS['74hct245']?.straddlesGutter, 'the HCT chip is seatable as a DIP');
  assert.equal(resolveArtSlug('74hct245'), '74hc245');
  assert.ok(!registeredKinds().includes('74hct245'), 'the borrowed sidecar is not a registered part');
  assert.equal(getSidecar('74hct9999'), null, 'no twin, no sidecar');
});

test('the BH1750 sidecar matches bw-board and seats as a single-row module', () => {
  const sc = getSidecar('bh1750');
  assert.deepEqual(names(sc), getDevice('bh1750').terminals);
  const leads = FOOTPRINTS.bh1750.leads;
  assert.deepEqual(Object.keys(leads).sort(), names(sc).sort());
  assert.ok(Object.values(leads).every(lead => lead.dRow === 0), 'one header row');
});

test('seat-examples seats a bench with a 74HCT245 and a BH1750', () => {
  const root = mkdtempSync(join(tmpdir(), 'bw-seat-hct-'));
  const example = join(root, 'sensors');
  mkdirSync(example);
  writeFileSync(join(example, 'circuit.json'), JSON.stringify({
    parts: [
      { id: 'VCC', kind: 'vcc', params: {}, terminals: ['vcc'], x: 0, y: 0 },
      { id: 'GND', kind: 'gnd', params: {}, terminals: ['gnd'], x: 0, y: 0 },
      { id: 'light', kind: 'bh1750', params: {}, terminals: ['vcc', 'gnd', 'sda', 'scl', 'addr'], x: 0, y: 0 },
      { id: 'level', kind: '74hct245', params: {}, terminals: getDevice('74hct245').terminals, x: 0, y: 0 },
    ],
    wires: [
      { from: { part: 'VCC', terminal: 'vcc' }, to: { part: 'light', terminal: 'vcc' } },
      { from: { part: 'GND', terminal: 'gnd' }, to: { part: 'light', terminal: 'gnd' } },
      { from: { part: 'GND', terminal: 'gnd' }, to: { part: 'light', terminal: 'addr' } },
      { from: { part: 'VCC', terminal: 'vcc' }, to: { part: 'level', terminal: 'vcc' } },
      { from: { part: 'GND', terminal: 'gnd' }, to: { part: 'level', terminal: 'gnd' } },
      { from: { part: 'light', terminal: 'sda' }, to: { part: 'level', terminal: 'a0' } },
    ],
  }));
  execFileSync(process.execPath, ['scripts/seat-examples.mjs', '--examples', root], {
    cwd: new URL('..', import.meta.url), stdio: 'pipe',
  });
  const circuit = JSON.parse(readFileSync(join(example, 'circuit.json'), 'utf8'));
  for (const id of ['light', 'level']) {
    assert.ok(circuit.parts.find(p => p.id === id).seat, `${id} is seated`);
  }
});
