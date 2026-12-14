import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  createI80386DXLesson, createI80386DXLessonRunner, WIRED_386DX_IRQ
} from '../src/model/i80386dx-wired-lesson.js';
import {startI80386DXLessonExecution} from '../src/model/i80386dx-lesson-execution.js';

const manifest = ['cpu', 'pit', 'pic', 'pit_clock', 'pit_probe', 'pic_probe'].map(id => ({
  id, terminals: [id === 'cpu' ? 'B7' : 'pin']
}));
const wires = [{from: 'pic', fromTerminal: 'pin', to: 'cpu', toTerminal: 'B7'}];
const createInterruptROM = () => Uint8Array.of(0x86);
function makeBoard({pit, pic, interrupts, rom, editWires}) {
  assert.ok(pit && pic && interrupts);
  const links = editWires?.(wires, manifest);
  if (links) assert.deepEqual(rom, createInterruptROM());
  let phases = 0;
  let wakeAt = Infinity;
  const snapshot = () => {
    const waiting = phases >= 16 && phases < wakeAt;
    const complete = phases >= wakeAt + 16;
    return {
      phases, cpu: {status: waiting || complete ? 'halted' : 'running',
        eflags: waiting ? 0x202 : 2, interruptCount: complete ? 1 : 0, lastVector: complete ? 8 : null},
      pic: {irr: Number(waiting), isr: 0}, postByte: complete ? 0x86 : null
    };
  };
  return {
    describeTopology: () => ({parts: manifest, wires}), snapshot,
    stepPhase() { phases++; },
    runPhases(budget) {
      if (links.length) wakeAt = 48;
      phases += budget;
      return snapshot();
    }
  };
}

function launch(doc) {
  const ticks = [], receipts = [];
  const stop = startI80386DXLessonExecution(doc, makeBoard, receipt => receipts.push(receipt), {
    createInterruptROM,
    schedule: fn => { ticks.push(fn); return fn; },
    cancel: () => {} // A stale timer must remain harmless.
  });
  return {ticks, receipts, stop, drain() {
    for (let i = 0; ticks.length && i < 40; i++) ticks.shift()();
    assert.equal(ticks.length, 0);
  }};
}

test('the IRQ document keeps its profile and requires both suppliers', () => {
  const doc = structuredClone(createI80386DXLesson(makeBoard, {profile: WIRED_386DX_IRQ}));
  assert.equal(doc.parts[0].params.wired386dx, WIRED_386DX_IRQ);
  assert.throws(() => createI80386DXLessonRunner(doc, makeBoard), /timer interrupt ROM is unavailable/);
  assert.throws(() => createI80386DXLesson(() => ({
    describeTopology: () => ({parts: manifest.slice(0, 3), wires})
  }), {profile: WIRED_386DX_IRQ}), /lacks the 386DX timer interrupt topology/);
  assert.ok(createI80386DXLessonRunner(doc, makeBoard, {createInterruptROM}));
});

test('the editor keeps scheduling through HLT with IF set and reports the final vector', () => {
  const h = launch(createI80386DXLesson(makeBoard, {profile: WIRED_386DX_IRQ}));
  h.drain();
  assert.ok(h.receipts.some(receipt => receipt.irq.waiting && receipt.status === 'running'));
  assert.equal(h.receipts.at(-1).status, 'halted');
  assert.equal(h.receipts.at(-1).irq.vector, 8);
  assert.equal(h.receipts.at(-1).postByte, 0x86);
});

test('a missing IRQ connection hits the bounded wait and Stop cancels a stale slice', () => {
  const doc = createI80386DXLesson(makeBoard, {profile: WIRED_386DX_IRQ});
  doc.wires = [];
  const idle = launch(doc);
  idle.drain();
  assert.equal(idle.receipts.at(-1).status, 'faulted');
  assert.match(idle.receipts.at(-1).error, /did not receive a timer interrupt/);
  const stopped = launch(doc);
  stopped.ticks.shift()();
  stopped.stop();
  stopped.drain();
  assert.equal(stopped.receipts.at(-1).status, 'stopped');
});
