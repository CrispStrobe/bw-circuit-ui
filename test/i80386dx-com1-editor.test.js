import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  createI80386DXLesson, createI80386DXLessonRunner, WIRED_386DX_COM1
} from '../src/model/i80386dx-wired-lesson.js';
import {startI80386DXLessonExecution} from '../src/model/i80386dx-lesson-execution.js';

const manifest = [{id: 'cpu', terminals: ['H12']}, {id: 'com1', terminals: ['d0']}];
const wires = [{from: 'cpu', fromTerminal: 'H12', to: 'com1', toTerminal: 'd0'}];
const createEchoROM = () => Uint8Array.of(0x61);

function harness({echo = true} = {}) {
  const ticks = [];
  const output = [];
  const receipts = [];
  const input = [];
  const factory = ({com1, rom, editWires}) => {
    assert.equal(com1, true);
    const authored = editWires?.(wires, manifest);
    if (editWires) assert.deepEqual(rom, createEchoROM());
    let phases = 0;
    let pendingByte;
    let result = [];
    let transmitAt;
    const snapshot = () => ({phases, cpu: {status: 'running'}, postByte: null});
    return {
      describeTopology: () => ({parts: manifest, wires}),
      snapshot,
      stepPhase() { phases++; },
      serialIn(byte) {
        assert.equal(pendingByte, undefined, 'the previous byte is still in the UART');
        input.push(byte);
        pendingByte = byte;
        transmitAt = phases + 32;
      },
      runPhases(budget) {
        assert.ok(budget <= 16);
        phases += budget;
        if (!authored?.length) throw new Error('FLOATING: com1.d0');
        if (echo && phases >= transmitAt && pendingByte !== undefined) {
          result.push(pendingByte);
          pendingByte = undefined;
        }
        return snapshot();
      },
      drainSerial() { return result.splice(0); }
    };
  };
  const doc = createI80386DXLesson(factory, {profile: WIRED_386DX_COM1});
  return {
    doc, factory, ticks, input, output, receipts,
    start: () => startI80386DXLessonExecution(doc, factory, receipt => receipts.push(receipt), {
      createEchoROM, onSerial: byte => output.push(byte),
      schedule: callback => { ticks.push(callback); return callback; },
      cancel: () => {} // Deliberately retain scheduled callbacks to check ownership.
    }),
    drain() {
      for (let i = 0; ticks.length && i < 80; i++) ticks.shift()();
      assert.equal(ticks.length, 0);
    }
  };
}

test('COM1 has a distinct saved profile and refuses to substitute the POST ROM', () => {
  const {doc, factory} = harness();
  assert.equal(doc.parts[0].params.wired386dx, WIRED_386DX_COM1);
  assert.equal(doc.parts[1].declName, 'COM1 UART');
  const copy = JSON.parse(JSON.stringify(doc));
  assert.throws(() => createI80386DXLessonRunner(copy, factory), /COM1 ROM is unavailable/);
  assert.ok(createI80386DXLessonRunner(copy, factory, {createEchoROM}));
  copy.parts[0].params.wired386dx = 'unknown';
  assert.throws(() => createI80386DXLessonRunner(copy, factory, {createEchoROM}), /Unknown 386DX lesson profile/);
  assert.throws(() => createI80386DXLesson(() => ({
    describeTopology: () => ({parts: manifest.slice(0, 1), wires: []})
  }), {profile: WIRED_386DX_COM1}), /lacks the 386DX COM1 topology/);
});

test('COM1 uses no idle timer and delivers queued bytes one at a time', () => {
  const h = harness();
  const session = h.start();
  assert.equal(h.ticks.length, 0);
  assert.equal(session.sendSerial(256), false);
  assert.equal(session.sendSerial(0), true);
  assert.equal(session.sendSerial(0xff), true);
  assert.equal(h.ticks.length, 1);
  h.ticks.shift()();
  assert.deepEqual(h.input, [0]);
  assert.deepEqual(h.output, []);
  h.drain();
  assert.deepEqual(h.output, [0, 0xff]);
  assert.equal(h.receipts.at(-1).status, 'running');
  assert.equal(session.sendSerial(0x41), true);
  h.drain();
  assert.deepEqual(h.output, [0, 0xff, 0x41]);
});

test('Stop and silent replacement do not deliver queued COM1 bytes', () => {
  const h = harness();
  const session = h.start();
  session.sendSerial(0x41);
  session();
  h.drain();
  assert.equal(h.receipts.at(-1).status, 'stopped');
  assert.equal(session.sendSerial(0x42), false);
  const old = h.start();
  old.sendSerial(0x43);
  old({silent: true});
  const current = h.start();
  current.sendSerial(0x44);
  h.drain();
  assert.deepEqual(h.input, [0x44]);
  assert.deepEqual(h.output, [0x44]);
});

test('cut wires and absent UART output fault COM1 without accumulating timers', () => {
  const broken = harness();
  broken.doc.wires = [];
  const session = broken.start();
  session.sendSerial(0x41);
  broken.drain();
  assert.match(broken.receipts.at(-1).error, /FLOATING: com1.d0/);
  assert.equal(session.sendSerial(0x42), false);
  const stalled = harness({echo: false});
  const stalledSession = stalled.start();
  stalledSession.sendSerial(0x41);
  stalled.drain();
  assert.equal(stalled.receipts.at(-1).phases, 513);
  assert.match(stalled.receipts.at(-1).error, /COM1 did not transmit/);
  assert.deepEqual(stalled.output, []);
});

test('embedded hosts receive a revocable terminal and the standalone widget unsubscribes', () => {
  const designer = readFileSync(new URL('../src/components/CircuitDesigner.jsx', import.meta.url), 'utf8');
  assert.match(designer, /onWired386DXTerminal\(wiredTerminal\);\s+return \(\) => onWired386DXTerminal\(null\)/);
  assert.match(designer, /wiredTerminal && !embedded && !onWired386DXTerminal/);
  const console = readFileSync(new URL('../src/components/SerialConsole.jsx', import.meta.url), 'utf8');
  assert.match(console, /if \(typeof unsubscribe === 'function'\) return unsubscribe/);
});


test('a line that exceeds the remaining UART queue is rejected without sending its prefix', () => {
  const h = harness();
  const session = h.start();
  assert.equal(session.sendSerialBytes(new Uint8Array(255).fill(0x41)), true);
  assert.equal(session.sendSerialBytes(Uint8Array.of(0x42, 0x43)), false);
  assert.equal(session.sendSerial(0x44), true);
  assert.equal(session.sendSerial(0x45), false);
  for (let i = 0; i < 512; i++) h.ticks.shift()();
  assert.deepEqual(h.output, [...Array(255).fill(0x41), 0x44]);
  assert.equal(h.ticks.length, 0);
});
