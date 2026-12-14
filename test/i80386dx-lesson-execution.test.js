import './_setup.js';
import {createI80386DXMemoryBoard} from 'bw-board/experimental/i80386dx-memory-board.js';
import {Circuit} from '../src/model/circuit.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startI80386DXLessonExecution} from '../src/model/i80386dx-lesson-execution.js';
import {createI80386DXLesson, isI80386DXLesson} from '../src/model/i80386dx-wired-lesson.js';

const manifest = [{id: 'cpu', terminals: ['H12']}, {id: 'post', terminals: ['d0']}];
const wires = [{from: 'cpu', fromTerminal: 'H12', to: 'post', toTerminal: 'd0'}];

function harness({haltAt = 135} = {}) {
  const options = {schedule: callback => { callbacks.push(callback); return callback; }, cancel: () => {}};
  const callbacks = [];
  const receipts = [];
  const document = createI80386DXLesson(() => ({describeTopology: () => ({parts: manifest, wires})}));
  const factory = ({cpuPackage, editWires, netBackend}) => {
    assert.equal(cpuPackage, 'pga132');
    assert.equal(netBackend, 'compiled');
    const authored = editWires(wires, manifest);
    let phases = 0;
    const snapshot = () => ({
      phases,
      cpu: {status: phases === haltAt ? 'halted' : 'running'},
      postByte: phases === haltAt ? 0x5a : null,
    });
    return {
      stepPhase({reset}) { assert.equal(reset, true); phases = 1; },
      snapshot,
      runPhases(budget) {
        assert.ok(budget <= 16);
        if (!authored.length) throw new Error('FLOATING: cpu.h12');
        phases = Math.min(haltAt, phases + budget);
        return snapshot();
      }
    };
  };
  return {
    document, receipts,
    start: () => startI80386DXLessonExecution(document, factory, receipt => receipts.push(receipt), options),
    tick: () => callbacks.shift()(),
    drain() {
      for (let i = 0; callbacks.length && i < 50; i++) callbacks.shift()();
      assert.equal(callbacks.length, 0);
    }
  };
}

test('editor execution yields between bounded batches and publishes actual POST at halt', () => {
  const run = harness();
  run.start();
  run.tick();
  assert.equal(run.receipts.at(-1).status, 'running');
  run.drain();
  assert.deepEqual(run.receipts.at(-1), {status: 'halted', phases: 135, postByte: 0x5a, error: undefined});
  run.start();
  assert.equal(run.receipts.at(-1).postByte, null);
  run.drain();
  assert.equal(run.receipts.at(-1).phases, 135);
});

test('Stop and silent replacement ignore callbacks left in the queue', () => {
  const run = harness();
  const stop = run.start();
  run.tick();
  stop();
  run.drain();
  assert.equal(run.receipts.at(-1).status, 'stopped');
  assert.equal(run.receipts.at(-1).phases, 17);
  const abandon = run.start();
  const restarted = run.receipts.length;
  abandon({silent: true});
  run.drain();
  assert.equal(run.receipts.length, restarted);
});

test('cut wires and exhausted budgets surface faults in the editor receipt', () => {
  const broken = harness();
  broken.document.wires = [];
  broken.start();
  broken.drain();
  assert.equal(broken.receipts.at(-1).error, 'FLOATING: cpu.h12');
  const stalled = harness({haltAt: Infinity});
  stalled.start();
  stalled.drain();
  assert.equal(stalled.receipts.at(-1).status, 'faulted');
  assert.equal(stalled.receipts.at(-1).phases, 512);
});

test('a bare PGA package keeps normal Run ownership, and an incomplete lesson keeps wired ownership', () => {
  const {document} = harness();
  assert.equal(isI80386DXLesson([{kind: 'i80386dx_pga'}]), false);
  assert.equal(isI80386DXLesson(document.parts), true);
  assert.equal(isI80386DXLesson(document.parts.slice(1)), true);
});

test('the editor routes the canvas, host Run tokens and global controls through the wired hook', () => {
  const source = readFileSync(new URL('../src/components/CircuitDesigner.jsx', import.meta.url), 'utf8');
  assert.match(source, /useWired386DXLesson\(circuit, rev, externalBoard, createWired386DXBoard, createWired386DXEchoROM\)/);
  assert.match(source, /lastRunToken\.current = runToken;\s+if \(setWired386DXRunning\(true\)\) return;/);
  assert.match(source, /lastStopToken\.current = stopToken;\s+if \(setWired386DXRunning\(false\)\) return;/);
  assert.match(source, /if \(live\.setWired386DXRunning\(true\)\) return;/);
  assert.match(source, /if \(liveRef\.current\.setWired386DXRunning\(false\)\) return;/);
  assert.match(source, /if \(setWired386DXRunning\(nextMode === 'simulate'\)\) return;/);
  assert.match(source, /if \(hasExternalBoard \|\| wired386DX\.ownsRun\) return;/);
});


test('the installed Board boots from a reloaded editor document and reports a cut ROM wire', async () => {
  const document = createI80386DXLesson(createI80386DXMemoryBoard);
  const scene = Circuit.fromJSON(JSON.parse(JSON.stringify(document)));
  assert.equal(scene.netlistError, null);
  const run = () => new Promise(resolve => {
    startI80386DXLessonExecution(scene.toJSON(), createI80386DXMemoryBoard, receipt => {
      if (receipt.status !== 'running') resolve(receipt);
    });
  });
  assert.deepEqual(await run(), {status: 'halted', phases: 135, postByte: 0x5a, error: undefined});

  const romData = scene.wires.find(({from, to}) =>
    from.part === 'cpu' && from.terminal === 'H12' && to.part === 'rom0' && to.terminal === 'd0');
  assert.ok(romData);
  scene.removeWire(romData.id);
  const fault = await run();
  assert.equal(fault.status, 'faulted');
  assert.match(fault.error, /FLOATING: cpu\.h12/);
});
