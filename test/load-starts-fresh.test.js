/**
 * Loading a new circuit must not inherit the previous bench's clock.
 *
 * Every rebuild of the engine board (`_syncNetlist`, `syncWithExternalNets`)
 * snapshots the old board and restores the snapshot onto the new one. That is
 * right for an EDIT of the same circuit — add a wire and the capacitors keep
 * their charge, the clock keeps running. It was wrong for a LOAD: the designer
 * keeps one Circuit object and swaps its contents, so the next bench was
 * handed the previous bench's clock and per-part state whenever part ids
 * collided. Brickwright's rendering gate loads the LM324 quad follower, runs
 * it, then loads the LM741 follower; both name their op-amp `u1`, so the
 * LM741 started at the LM324's time with a stale op-amp timestamp and froze at
 * 0.9477146 V after `board.reset()` (bw-board #866, brickwright T5 in
 * docs/HANDOFF-2026-12-11-MAIN-GREEN.md).
 *
 * The fixtures are brickwright's `test/fixtures/lm324-quad-follower.json` and
 * `lm741-voltage-follower.json`, copied verbatim.
 *
 * @module
 */
import './_setup.js';
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Circuit, resetIds } from '../src/model/circuit.js';
import { autosaveRecord, carriesFileNets } from '../src/model/autosave-record.js';

const designerSource = readFileSync(new URL('../src/components/CircuitDesigner.jsx', import.meta.url), 'utf8');
const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const lm324 = fixture('lm324-quad-follower');
const lm741 = fixture('lm741-voltage-follower');
const MS = 1_000_000n;

/**
 * The designer's ACTUAL file load: the body of CircuitDesigner's handleLoad,
 * run against a live Circuit (the same extraction load-precedence uses).
 */
const handleLoadBody = /const handleLoad = useCallback\(\(data, \{ fileAuthority = true \} = \{\}\) => \{([\s\S]*?)\n  \}, \[circuit, replaceMachineResult\]\);/.exec(designerSource)?.[1];
function load(circuit, data) {
  assert.ok(handleLoadBody, 'found CircuitDesigner handleLoad');
  const noop = () => {};
  const handleLoad = new Function('Circuit', 'circuit', 'setAnnotations', 'setSelectedParts', 'setSelectedWire',
    'setMode', 'setFitToken', 'fileLoadedRef', 'localStorage', 'console', 'autosaveRecord', 'carriesFileNets',
    'fileNetsRef', 'replaceMachineResult',
    'return (data, { fileAuthority = true } = {}) => {' + handleLoadBody + '};')(
    Circuit, circuit, noop, noop, noop, noop, noop, { current: false }, { setItem: noop, removeItem: noop },
    console, autosaveRecord, carriesFileNets, { current: false }, noop);
  assert.equal(handleLoad(data), true, 'handleLoad accepted the fixture');
}

function outVolts(circuit, part, terminal) {
  const net = circuit.board.nets.find(n => n.terminals.some(t => t.part === part && t.terminal === terminal));
  assert.ok(net, `${part}.${terminal} is on a net`);
  return circuit.board.nodeVoltage(net.id);
}

beforeEach(() => resetIds());

describe('loading a circuit starts it fresh', () => {
  it('LM324 run for 1 ms, then LM741 loaded: the new board starts at time 0', () => {
    const circuit = new Circuit();
    load(circuit, lm324);
    assert.equal(circuit.netlistError, null);
    circuit.advanceBy(MS);
    assert.ok(circuit.board.timeNs >= MS, 'the LM324 bench really ran');

    load(circuit, lm741);
    assert.equal(circuit.netlistError, null);
    assert.equal(circuit.board.timeNs, 0n, 'the LM741 board inherited the LM324 clock');
    assert.equal(circuit.timeNs, 0n, 'the circuit clock inherited the LM324 time');

    // And it behaves as a freshly opened LM741 follower, reset included.
    circuit.board.reset?.();
    for (let i = 0; i < 50; i++) circuit.advanceBy(10_000n);
    assert.ok(Math.abs(outVolts(circuit, 'u1', 'out') - 1.001) < 0.02,
      `LM741 follower output ${outVolts(circuit, 'u1', 'out')} V`);
  });

  it('generated benches with engine nets (syncWithExternalNets) start fresh too', () => {
    const circuit = new Circuit();
    load(circuit, lm324);
    circuit.advanceBy(MS);
    const withNets = { ...lm741, nets: Circuit.fromJSON(lm741).board.nets };
    assert.ok(withNets.nets.length > 0);
    load(circuit, withNets);
    assert.equal(circuit.netlistError, null);
    assert.equal(circuit.board.timeNs, 0n);
    assert.equal(circuit.timeNs, 0n);
  });

  it('a fresh load keeps the bench power switch where the user left it', () => {
    const circuit = new Circuit();
    load(circuit, lm324);
    circuit.setPower(false);
    load(circuit, lm741);
    assert.equal(circuit.powered, false);
    assert.equal(circuit.board.powered, false, 'the new board came up powered behind an off switch');
    assert.equal(circuit.board.timeNs, 0n);
  });

  it('an edit of the SAME circuit keeps its clock and engine state', () => {
    const circuit = new Circuit();
    load(circuit, lm741);
    circuit.advanceBy(MS);
    const before = circuit.board.timeNs;
    assert.ok(before >= MS);

    // Change the load resistor: same circuit, rebuilt board.
    const boardBefore = circuit.board;
    circuit.updateParams('load', { ohms: 47_000 });
    assert.notEqual(circuit.board, boardBefore, 'the edit rebuilt the engine board');
    assert.equal(circuit.board.timeNs, before, 'the edit lost the running clock');
    assert.equal(circuit.timeNs, before);

    // Adding a part is an edit too.
    circuit.addPart('resistor', { ohms: 1000 }, 900, 300);
    assert.equal(circuit.board.timeNs, before, 'adding a part lost the running clock');
  });

  it('every designer load path asks for a fresh board', () => {
    const read = (rel) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');
    const designer = read('components/CircuitDesigner.jsx');
    // handleLoad (both netlist paths, executed above), handleClear and the
    // declaration-built bench replace the whole canvas.
    assert.equal((designer.match(/circuit\._syncNetlist\(\{ fresh: true \}\)/g) || []).length, 3,
      'handleLoad, handleClear and the declaration bench');
    assert.match(designer, /circuit\.syncWithExternalNets\(data\.nets, \{ fresh: true \}\)/, 'handleLoad with nets');
    assert.match(read('hooks/useCircuit.js'), /circuit\._syncNetlist\(\{ fresh: true \}\)/, 'loadInferred');
  });
});
