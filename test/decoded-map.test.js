// UI-02: the decoded circuit map separates memory and I/O, lists aliases,
// unmapped ranges, conflicts and refusals; survives a JSON reload and becomes
// stale when the circuit is edited.
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extract6502Machine } from 'bw-board/m6502-extract.js';
import { extractZ80Machine } from 'bw-board/z80-extract.js';
import { extractMachine } from '../src/model/machine-extract.js';
import { describeDecodedMap, shouldInvalidateExtraction, selectionForDecodedRow, selectionForDecodedConflict } from '../src/model/decoded-map.js';
import { circuitSignature } from '../src/model/circuit-signature.js';

const here = import.meta.dirname;
const gallery = (name) => JSON.parse(readFileSync(join(here, '..', 'gallery', name), 'utf8'));
const extractors = { extract6502Machine, extractZ80Machine };

test('UI-02 E6 map separates memory/I/O, aliases, unmapped ranges and selects the part', () => {
  const data = gallery('e6-full-eater6502.json');
  const result = extractMachine(data, extractors);
  assert.ok(result.ok, result.reasons?.join('; '));
  const map = describeDecodedMap(result);
  assert.equal(map.kind, 'eater6502');
  assert.equal(map.io.length, 0, '6502 devices are memory-mapped');
  assert.deepEqual(map.memory.filter((r) => r.type === 'RAM' || r.type === 'ROM').map((r) => r.range),
    ['$0000-$3FFF', '$8000-$FFFF']);
  const via = map.memory.find((r) => r.name === 'via1');
  const acia = map.memory.find((r) => r.name === 'acia1');
  assert.ok(via && acia, 'VIA and ACIA rows present');
  assert.equal(via.partId, 'via1');
  assert.deepEqual(via.aliases, ['$6000-$7FFF'], 'coarse windows are shown as aliases');
  assert.deepEqual(acia.aliases, ['$5000-$5FFF']);
  assert.deepEqual(map.unmappedMemory.map((g) => g.range), ['$4000-$4FFF'],
    'open-bus gap is named');
  assert.match(via.note, /mirrors through/, 'select window note is carried');
});

test('UI-02 Z5 map separates memory and I/O, shows port aliases and unmapped ports', () => {
  const data = gallery('z5-searle-serial.json');
  const result = extractMachine(data, extractors);
  assert.ok(result.ok, result.reasons?.join('; '));
  const map = describeDecodedMap(result);
  assert.equal(map.kind, 'z80');
  assert.deepEqual(map.memory.map((r) => r.range), ['$0000-$1FFF', '$2000-$FFFF']);
  assert.equal(map.io.length, 1);
  const acia = map.io[0];
  assert.equal(acia.name, 'acia1');
  assert.equal(acia.range, '$0080');
  assert.deepEqual(acia.aliases, ['$0080-$00FF'], 'mirror select range becomes aliases');
  assert.ok(map.unmappedIo.some((g) => g.range === '$00-$7F'), 'unmapped port space is listed');
  assert.ok(map.notes.some((n) => /acia1 mirrors through ports/.test(n)));
});

test('UI-02 disconnected select identifies the terminal and contention names address + parts', () => {
  const data = gallery('z5-searle-serial.json');
  // remove a real chip-select wire to ACIA and check refusal names the terminal
  const selectWire = data.wires.find((w) => w.to === 'acia' && /^cs/.test(w.toTerminal || ''))
    || data.wires.find((w) => w.to === 'acia1' && /^cs/.test(w.toTerminal || ''));
  assert.ok(selectWire, 'fixture has an ACIA chip-select wire');
  data.wires = data.wires.filter((w) => w !== selectWire);
  const broken = extractMachine(data, extractors);
  assert.equal(broken.ok, false);
  const map = describeDecodedMap(broken);
  assert.ok(map.refusals.some((r) => r.includes(`${selectWire.to}.${selectWire.toTerminal} is undriven`)),
    map.refusals.join('; '));

  const conflict = describeDecodedMap({
    ok: false,
    reasons: ['port-space contention at port $0098: acia1 and vdp1'],
  });
  assert.deepEqual(conflict.conflicts, [{
    address: 0x98,
    addressText: '$0098',
    parts: ['acia1', 'vdp1'],
    reason: 'port-space contention at port $0098: acia1 and vdp1',
  }]);
});

test('UI-02 decoded map survives JSON reload and goes stale after an edit', () => {
  const data = gallery('e6-full-eater6502.json');
  const before = describeDecodedMap(extractMachine(data, extractors));
  const reloaded = JSON.parse(JSON.stringify(data));
  assert.deepEqual(describeDecodedMap(extractMachine(reloaded, extractors)), before,
    'the same saved circuit reloads to the same map');

  const builtSig = circuitSignature(data.parts, data.wires);
  assert.equal(shouldInvalidateExtraction(before, builtSig, circuitSignature(reloaded.parts, reloaded.wires)), false);
  reloaded.wires = reloaded.wires.filter((w) => !(w.to === 'via1' && w.toTerminal === 'cs2b'));
  const editedSig = circuitSignature(reloaded.parts, reloaded.wires);
  assert.equal(shouldInvalidateExtraction(before, builtSig, editedSig), true,
    'editing the decoder makes the old map stale');
  const after = extractMachine(reloaded, extractors);
  assert.deepEqual(describeDecodedMap(after), describeDecodedMap(after));
  assert.notDeepEqual(describeDecodedMap(after), before, 'the next map reflects the edited wiring');
});


test('UI-02 selecting a map row targets the part, a select pin and the wire/net', () => {
  const data = gallery('e6-full-eater6502.json');
  const map = describeDecodedMap(extractMachine(data, extractors));
  const wires = data.wires.map((w, i) => ({...w, id: `w${i}`}));
  const viaRow = map.memory.find((r) => r.name === 'via1');
  const sel = selectionForDecodedRow(viaRow, data.parts, wires);
  assert.equal(sel.partId, 'via1');
  assert.ok(/^(cs|rs)/i.test(sel.pin), `select pin chosen, got ${sel.pin}`);
  assert.ok(sel.wireId, 'a wire/net id is returned for highlighting');
  assert.ok(sel.otherPart, 'the other endpoint is named');
  const zmap = describeDecodedMap(extractMachine(gallery('z5-searle-serial.json'), extractors));
  const ioSel = selectionForDecodedRow(zmap.io[0], gallery('z5-searle-serial.json').parts,
    gallery('z5-searle-serial.json').wires.map((w, i) => ({...w, id: `z${i}`})));
  assert.ok(ioSel && ioSel.partId && ioSel.wireId, 'I/O row resolves to its part and wire');
  assert.equal(selectionForDecodedRow({partId: 'missing'}, data.parts, wires), null);
});


test('UI-02 selecting a contention conflict resolves its address, active parts and select nets', () => {
  const conflict = describeDecodedMap({
    ok: false,
    reasons: ['port-space contention at port $0098: acia1 and vdp1'],
  }).conflicts[0];
  const parts = [{id: 'acia1', kind: 'mc6850'}, {id: 'vdp1', kind: 'tms9918'}];
  const wires = [
    {id: 'w1', from: 'cpu1', fromTerminal: 'a7', to: 'acia1', toTerminal: 'cs1'},
    {id: 'w2', from: 'cpu1', fromTerminal: 'a0', to: 'acia1', toTerminal: 'rs'},
    {id: 'w3', from: 'dec', fromTerminal: '3y', to: 'vdp1', toTerminal: 'csrb'},
    {id: 'w4', from: 'cpu1', fromTerminal: 'd0', to: 'acia1', toTerminal: 'd0'},
  ];
  const sel = selectionForDecodedConflict(conflict, parts, wires);
  assert.equal(sel.address, 0x98);
  assert.equal(sel.addressText, '$0098');
  assert.deepEqual(sel.parts, ['acia1', 'vdp1']);
  assert.deepEqual(sel.nets.map((n) => n.wireId), ['w1', 'w2', 'w3'],
    'select/register nets are preferred over data wires');
  assert.equal(sel.firstWireId, 'w1');
  assert.equal(selectionForDecodedConflict(conflict, [{id: 'other'}], wires), null);
});


test('UI-02 read and write chips sharing one port are both mapped without a conflict', () => {
  const allPorts = 'f'.repeat(64);
  const map = describeDecodedMap({
    ok: true,
    kind: 'z80',
    regions: [{ kind: 'rom', start: 0, end: 0x7fff }, { kind: 'ram', start: 0x8000, end: 0xffff }],
    ports: [
      { kind: 'latch', name: 'latch1', at: 0, selectMask: allPorts },
      { kind: 'buffer', name: 'in1', at: 0, selectMask: allPorts },
    ],
  });
  assert.deepEqual(map.io.map((r) => [r.name, r.type, r.at]).sort(),
    [['in1', 'buffer', 0], ['latch1', 'latch', 0]].sort(),
    'a write latch and a read buffer both occupy port 0');
  assert.equal(map.conflicts.length, 0, 'direction-shared port is legal, not contention');
  assert.equal(map.unmappedIo.length, 0, 'the shared port covers the entire port map');
});
