/**
 * MediaPanel — structural tests for the ROM/software loader.
 *
 * Validates component existence, expected API shape, and bundle
 * unpacking contract against the bw-board media API.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const componentPath = path.join(here, '../src/components/MediaPanel.jsx');
const designerSource = readFileSync(path.join(here, '../src/components/CircuitDesigner.jsx'), 'utf8');

function machineLoader (kind, fetch) {
  const start = designerSource.indexOf('const loadAddrFor =');
  const end = designerSource.indexOf('const loadFile =', start);
  assert.ok(start >= 0 && end > start);
  const machineResult = {};
  const activeExtraction = {current: machineResult};
  const mediaRequest = {current: 0};
  const circuit = {board: {}};
  const events = [];
  const window = {dispatchEvent: event => events.push(event)};
  const evaluate = new Function('kind', 'machineResult', 'activeExtraction', 'mediaRequest', 'circuit',
    'window', 'document', 'fetch', 'setLoaderNote', designerSource.slice(start, end) + '\nreturn {loadPreset, dispatchLoad};');
  const loader = evaluate(kind, machineResult, activeExtraction, mediaRequest, circuit, window,
    {baseURI: 'https://brickwright.test/'}, fetch, () => {});
  return {...loader, circuit, events, activeExtraction, mediaRequest};
}

test('Switch Mirror dispatches its ROM for the same Z80 circuit and keeps CP/M board-independent', async () => {
  const rom = Uint8Array.of(0xdb, 0, 0xd3, 0, 0x18, 0xfa);
  const loader = machineLoader('z80', async url => {
    assert.equal(url, 'https://brickwright.test/static/roms/z80-mirror.bin');
    return {ok: true, arrayBuffer: async () => rom.buffer};
  });
  await loader.loadPreset({rom: 'z80-mirror.bin', slot: 'rom'});
  assert.equal(loader.events[0].type, 'bw-machine-media-load');
  const detail = loader.events[0].detail;
  assert.deepEqual(detail.bytes, rom);
  assert.equal(detail.wiredZ80Board, loader.circuit.board);
  loader.dispatchLoad('com', rom, 'cpm', 'bbcbasic.com');
  assert.equal(Object.hasOwn(loader.events[1].detail, 'wiredZ80Board'), false);
});

test('a stale library action cannot fetch firmware for the new circuit', async () => {
  const loader = machineLoader('z80', () => assert.fail('stale preset fetched'));
  loader.activeExtraction.current = null;
  await assert.rejects(loader.loadPreset({rom: 'z80-mirror.bin', slot: 'rom'}, true), /circuit changed/i);
  assert.deepEqual(loader.events, []);
});

test('a preset fetch resolving after replacement does not dispatch its ROM', async () => {
  let respond;
  const loader = machineLoader('z80', () => new Promise(resolve => { respond = resolve; }));
  const pending = loader.loadPreset({rom: 'z80-mirror.bin', slot: 'rom'});
  loader.activeExtraction.current = null;
  loader.mediaRequest.current += 1;
  respond({ok: true, arrayBuffer: async () => Uint8Array.of(0).buffer});
  await pending;
  assert.deepEqual(loader.events, []);
});

describe('MediaPanel', () => {
  test('component file exists', () => {
    assert.ok(existsSync(componentPath), 'MediaPanel.jsx should exist');
  });

  test('exports MediaPanel as a named function', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/export function MediaPanel/.test(src));
  });

  test('accepts describeMedia and applyMedia props', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/describeMedia/.test(src), 'should accept describeMedia');
    assert.ok(/applyMedia/.test(src), 'should accept applyMedia');
  });

  test('accepts target and machineKind props', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/target/.test(src), 'should accept target');
    assert.ok(/machineKind/.test(src), 'should accept machineKind');
  });

  test('renders per-slot drop targets from describeMedia shape', () => {
    const src = readFileSync(componentPath, 'utf8');
    // The component maps over slots from describeMedia
    assert.ok(/slot\.id/.test(src), 'should use slot.id');
    assert.ok(/slot\.label/.test(src), 'should display slot.label');
    assert.ok(/slot\.accept/.test(src), 'should show accepted extensions');
    assert.ok(/slot\.hint/.test(src), 'should display hint text');
    assert.ok(/slot\.at/.test(src), 'should show memory address');
  });

  test('handles applyMedia return shape: applied + errors', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/result\.applied/.test(src), 'should read result.applied');
    assert.ok(/result\.errors/.test(src), 'should read result.errors');
  });

  test('supports bundle .zip drop with brickwright-media.json manifest', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/brickwright-media\.json/.test(src), 'should reference manifest filename');
    assert.ok(/\.zip/.test(src), 'should accept .zip files');
  });

  test('dynamically imports JSZip for bundle unpacking', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/import\('jszip'\)/.test(src), 'should dynamically import jszip');
  });

  test('unpackBundle validates manifest structure', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/manifest\.slots/.test(src), 'should check for slots object in manifest');
    assert.ok(/Unknown slot/.test(src), 'should reject unknown slot IDs');
  });

  test('returns null for MCU kinds (empty slots)', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/slots\.length === 0.*return null/s.test(src) || /!slots.*return null/.test(src),
      'should return null when no slots');
  });

  test('bundle drop only shows when 2+ slots', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/slots\.length >= 2/.test(src), 'bundle drop gated on 2+ slots');
  });

  test('per-slot error display from applyMedia', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/slotErrors/.test(src), 'should track per-slot errors');
  });

  test('accepts parts and board props for dynamic eeprom slots', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/parts/.test(src), 'should accept parts prop');
    assert.ok(/board/.test(src), 'should accept board prop');
  });

  test('passes parts to describeMedia for dynamic slot discovery', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/describeMedia\(machineKind, \{ parts \}\)/.test(src),
      'should forward parts to describeMedia');
  });

  test('passes parts and board to applyMedia opts', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/applyMedia\(target,.*\{ parts, board \}/.test(src) ||
      /\{ parts, board \}/.test(src),
      'should forward parts and board to applyMedia');
  });

  test('shows byte count after successful load', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/byteCount/.test(src), 'should track and display byte counts');
    assert.ok(/toLocaleString/.test(src), 'should format byte count with separators');
  });

  test('is exported from index.js', () => {
    const idx = readFileSync(path.join(here, '../src/index.js'), 'utf8');
    assert.ok(/MediaPanel/.test(idx), 'index.js should export MediaPanel');
  });

  test('has data-testid for integration testing', () => {
    const src = readFileSync(componentPath, 'utf8');
    assert.ok(/data-testid.*media-panel/.test(src));
  });
});
