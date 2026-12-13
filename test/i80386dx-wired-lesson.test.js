import './_setup.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Circuit} from '../src/model/circuit.js';
import {getSidecar} from '../src/model/parts-registry.js';
import {moduleTerminalLayout} from '../src/model/module-layout.js';
import {footprintOf} from '../src/interaction/hittest.js';
import {
  createI80386DXLesson, createI80386DXLessonRunner, wired386FixtureSidecar
} from '../src/model/i80386dx-wired-lesson.js';

const parts = [
  {id: 'cpu', terminals: getSidecar('i80386dx_pga').terminals.map(pin => pin.name)},
  {id: 'post', terminals: ['d0', 'd1']}
];
const wires = [{from: 'cpu', fromTerminal: 'H12', to: 'post', toTerminal: 'd0'}];

function boardFixture(options) {
  assert.equal(options.enabled, true);
  assert.equal(options.cpuPackage, 'pga132');
  return {
    wires: options.editWires?.(wires, parts),
    describeTopology: () => ({parts, wires})
  };
}

test('the 386DX fixture has distinct pins and survives the editor document round-trip', () => {
  const document = createI80386DXLesson(boardFixture);
  const loaded = Circuit.fromJSON(JSON.parse(JSON.stringify(document)));
  assert.equal(loaded.netlistError, null);
  const post = loaded.getPart('post');
  assert.deepEqual(post.terminals, ['d0', 'd1']);
  const sidecar = wired386FixtureSidecar(post);
  const layout = moduleTerminalLayout(sidecar);
  assert.notDeepEqual(layout.offsets.d0, layout.offsets.d1);
  assert.deepEqual(footprintOf(post), {w: sidecar.w, h: sidecar.h});
  assert.deepEqual(createI80386DXLessonRunner(loaded.toJSON(), boardFixture).wires, wires);
});

test('the 386DX runner resolves both endpoint shapes and honors an empty wire set', () => {
  const document = createI80386DXLesson(boardFixture);
  document.wires = [{from: 'cpu', fromTerminal: 'h12', to: {part: 'post', terminal: 'D1'}}];
  assert.deepEqual(createI80386DXLessonRunner(document, boardFixture).wires, [{
    from: 'cpu', fromTerminal: 'H12', to: 'post', toTerminal: 'd1'
  }]);
  assert.deepEqual(createI80386DXLessonRunner({...document, wires: []}, boardFixture).wires, []);
});

test('the 386DX runner refuses wires and part changes outside the lesson contract', () => {
  const create = () => createI80386DXLesson(boardFixture);
  const run = document => createI80386DXLessonRunner(document, boardFixture);
  const unsupported = create();
  unsupported.parts[0].params.extra = true;
  assert.throws(() => run(unsupported), /Unsupported 386DX lesson part "cpu"/);
  const duplicate = create();
  duplicate.parts.push(duplicate.parts[0]);
  assert.throws(() => run(duplicate), /Unsupported 386DX lesson part "cpu"/);
  const missing = create();
  missing.parts.pop();
  assert.throws(() => run(missing), /missing parts/);
  const invalid = create();
  invalid.wires[0].from.terminal = 'A4';
  assert.throws(() => run(invalid), /Invalid 386DX wire 1 from endpoint/);
  invalid.wires[0].from = {board: 'bb1', hole: 'a1'};
  assert.throws(() => run(invalid), /Invalid 386DX wire 1 from endpoint/);
  assert.throws(() => run({...create(), holeWires: [{}]}), /direct-wired 5 V/);
  assert.throws(() => createI80386DXLessonRunner(create(), () => ({})), /authored wiring interface/);
});
