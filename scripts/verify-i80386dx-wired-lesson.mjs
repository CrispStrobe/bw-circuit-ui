import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import '../test/_setup.js';
import {Circuit} from '../src/model/circuit.js';
import {startI80386DXLessonExecution} from '../src/model/i80386dx-lesson-execution.js';
import {createI80386DXLesson, createI80386DXLessonRunner} from '../src/model/i80386dx-wired-lesson.js';

const [factoryPath, mode, circuitPath, ...extra] = process.argv.slice(2);
if (!factoryPath || extra.length || (mode !== undefined && !(['--write', '--run'].includes(mode) && circuitPath))) {
  throw new Error('Usage: node scripts/verify-i80386dx-wired-lesson.mjs BOARD_MODULE [--write CIRCUIT.json | --run CIRCUIT.json]');
}
const {createI80386DXMemoryBoard: createBoard} = await import(pathToFileURL(resolve(factoryPath)));
assert.equal(typeof createBoard, 'function', 'BOARD_MODULE must export createI80386DXMemoryBoard');

const load = document => {
  const circuit = Circuit.fromJSON(document);
  assert.equal(circuit.netlistError, null);
  return circuit;
};
const reload = circuit => load(JSON.parse(JSON.stringify(circuit.toJSON())));
const boot = (document, netBackend) => {
  const runner = createI80386DXLessonRunner(document, createBoard, {netBackend});
  runner.stepPhase({reset: true});
  return runner.runPhases(512);
};
const runInEditor = document => new Promise(resolveReceipt => {
  startI80386DXLessonExecution(document, createBoard, receipt => {
    if (receipt.status !== 'running') resolveReceipt(receipt);
  });
});
const show = ({phases, cpu, postByte}) =>
  `${cpu.status} after ${phases} phases, POST ${postByte === null ? 'unwritten' : `0x${postByte.toString(16).padStart(2, '0')}`}`;

if (mode === '--run') {
  // Validate raw endpoints before editor migration can discard an invalid wire.
  const snapshot = boot(JSON.parse(readFileSync(circuitPath, 'utf8')), 'compiled');
  console.log(show(snapshot));
  assert.equal(snapshot.cpu.status, 'halted');
} else {
  const lesson = createI80386DXLesson(createBoard);
  const circuit = reload(load(lesson));
  const saved = circuit.toJSON();
  const endpoints = wires => wires.map(({from, to}) => [from, to]);
  assert.deepEqual(endpoints(saved.wires), endpoints(lesson.wires));

  for (const netBackend of ['reference', 'compiled']) {
    const original = boot(saved, netBackend);
    assert.equal(original.cpu.status, 'halted');
    assert.equal(original.postByte, 0x5a);
    assert.equal(original.postWrites, 1);

    const edited = reload(circuit);
    const removeLink = (target, pin) => {
      const link = edited.wires.find(w => w.from.part === 'cpu' && w.to.part === target && w.to.terminal === pin);
      assert.ok(link, `${target}.${pin}`);
      edited.removeWire(link.id);
    };
    removeLink('post', 'd0');
    removeLink('post', 'd1');
    assert.ok(edited.addWire('cpu', 'H12', 'post', 'd1'));
    assert.ok(edited.addWire('cpu', 'H13', 'post', 'd0'));
    const swappedDocument = reload(edited).toJSON();
    const swapped = boot(swappedDocument, netBackend);
    assert.equal(swapped.cpu.status, 'halted');
    assert.equal(swapped.postByte, 0x59);

    removeLink('rom0', 'd0');
    const cutDocument = reload(edited).toJSON();
    assert.throws(() => boot(cutDocument, netBackend), /FLOATING: cpu\.h12/);
    if (netBackend === 'compiled') {
      const completed = await runInEditor(saved);
      assert.deepEqual(completed, {status: 'halted', phases: 135, postByte: 0x5a, error: undefined});
      assert.equal((await runInEditor(swappedDocument)).postByte, 0x59);
      const fault = await runInEditor(cutDocument);
      assert.equal(fault.status, 'faulted');
      assert.match(fault.error, /FLOATING: cpu\.h12/);
    }
    console.log(`${netBackend} — ${show(original)}. Swapped POST 0x59. Cut ROM data wire faults at H12.`);
  }

  if (mode === '--write') writeFileSync(circuitPath, `${JSON.stringify(saved, null, 2)}\n`, {flag: 'wx'});
}
