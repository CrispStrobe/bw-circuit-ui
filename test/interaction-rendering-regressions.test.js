import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSync } from 'vite';
import { Circuit, resetIds } from '../src/model/circuit.js';
import { createHitTest, partBounds } from '../src/interaction/hittest.js';
import { runDrc } from '../src/model/drc.js';

const canvasSource = readFileSync(new URL('../src/components/BoardCanvas.jsx', import.meta.url), 'utf8');
const breadboardSource = readFileSync(new URL('../src/components/BreadboardView.jsx', import.meta.url), 'utf8');
const designerSource = readFileSync(new URL('../src/components/CircuitDesigner.jsx', import.meta.url), 'utf8');
const boardHookSource = readFileSync(new URL('../src/hooks/useBoard.js', import.meta.url), 'utf8');
const paletteSource = readFileSync(new URL('../src/components/PartPalette.jsx', import.meta.url), 'utf8');
const seatGeneratorSource = readFileSync(new URL('../src/model/seat-circuit.js', import.meta.url), 'utf8');

test('successful file loads clear starter annotations on both netlist paths', () => {
  const handler = /const handleLoad = useCallback\(\(data, \{ fileAuthority = true \} = \{\}\) => \{([\s\S]*?)\}, \[circuit, replaceMachineResult\]\);/.exec(designerSource);
  assert.ok(handler, 'execute the actual file-load command');
  for (const nets of [undefined, [{ id: 'signal', terminals: [] }]]) {
    let notes = ['old MCU instruction'];
    const commands = [];
    const circuit = {
      _saveHistory() { commands.push('history'); },
      _syncNetlist() { commands.push('wires'); },
      syncWithExternalNets() { commands.push('nets'); },
    };
    const load = new Function('Circuit', 'circuit', 'setAnnotations',
      'setSelectedParts', 'setSelectedWire', 'setMode', 'setFitToken', 'fileLoadedRef', 'localStorage', 'replaceMachineResult', 'data', 'fileAuthority = true', handler[1]);
    const parsed = { parts: [{ id: 'analog-r' }], wires: [], breadboards: [] };
    load({ fromJSON: () => parsed }, circuit, value => {
      assert.equal(circuit.parts, parsed.parts, 'install replacement before clearing notes');
      assert.equal(commands.at(-1), 'history', 'finish netlist/history first');
      notes = value;
    }, () => {}, () => {}, () => {}, () => {}, {current:false}, {setItem(){}}, () => {}, { parts: [], nets });
    assert.deepEqual(notes, []);
    assert.deepEqual(commands, ['history', nets ? 'nets' : 'wires', 'history']);
  }
});

test('invalid file loads retain starter context and circuit state', () => {
  const handler = /const handleLoad = useCallback\(\(data, \{ fileAuthority = true \} = \{\}\) => \{([\s\S]*?)\}, \[circuit, replaceMachineResult\]\);/.exec(designerSource);
  assert.ok(handler);
  const load = new Function('Circuit', 'circuit', 'setAnnotations',
    'setSelectedParts', 'setSelectedWire', 'setMode', 'setFitToken', 'fileLoadedRef', 'localStorage', 'console', 'replaceMachineResult', 'data', 'fileAuthority = true', handler[1]);
  const unexpected = () => assert.fail('invalid load must not mutate context');
  for (const data of [null, {}, { parts: [] }]) {
    const errors = [];
    load({ fromJSON: () => { throw new Error('invalid fixture'); } }, {},
      unexpected, unexpected, unexpected, unexpected, unexpected, {current:false}, {setItem:unexpected},
      { error: (...args) => errors.push(args) }, unexpected, data);
    assert.equal(errors.length, data?.parts ? 1 : 0);
  }
});

test('own simulation status follows actual transport state without claiming an MCU', () => {
  // The rail now has JSX helpers before the component's return. Parse the
  // actual declaration and following if/else chain instead of swallowing
  // those unrelated helpers into an ordinary-JavaScript Function body.
  const parsed = parseSync('CircuitDesigner.jsx', designerSource);
  assert.deepEqual(parsed.errors, []);
  const statements = parsed.program.body.find(node =>
    node.declaration?.id?.name === 'CircuitDesigner')?.declaration.body.body;
  assert.ok(statements, 'locate the real designer function');
  const start = statements.findIndex(node => node.declarations?.some(item => item.id.name === 'statusText'));
  assert.ok(start >= 0, 'locate the actual status declaration');
  assert.equal(statements[start + 1]?.type, 'IfStatement', 'execute the complete status precedence chain');
  const block = designerSource.slice(statements[start].start, statements[start + 1].end);
  // Use named inputs so each asserted state reaches the actual expression.
  const read = overrides => {
    const state = { hasSimulation: true, externalBoard: false, halted: false,
      staleBy: 0, mode: 'simulate', simClockError: null, simStepping: false,
      simPaused: false, placingProbe: null, ...overrides };
    return new Function(...Object.keys(state), `${block}\nreturn statusText;`)(...Object.values(state));
  };
  assert.equal(read({}), 'SIMULATING — circuit');
  assert.equal(read({ simPaused: true }), 'PAUSED — circuit simulation');
  assert.equal(read({ simPaused: true, simStepping: true }), 'STEPPING — circuit simulation');
  assert.equal(read({ simPaused: true, simStepping: true, simClockError: 'fault' }), 'STOPPED — simulation error');
  assert.equal(read({ externalBoard: true, simPaused: true }), 'LIVE — emulator driving pins');
  assert.equal(read({ externalBoard: true, halted: true }), 'PAUSED — program and board are frozen together');
  assert.match(read({ externalBoard: true, halted: true, staleBy: 1500 }), /^SNAPSHOT.*1\.5 s/);
  assert.match(read({ externalBoard: true, hasSimulation: false, halted: true }), /^HARDWARE/);
  assert.equal(read({ mode: 'build' }), null);
  assert.equal(read({ mode: 'build', placingProbe: 'B' }), 'Placing probe B — click a terminal');
});

// Execute the actual ordinary-JS policy and caller expression from the JSX
// owner. These are hint-policy tests, not browser rendering/hit-test evidence.
function liveSupplyConflict(sourcePart, sourceTerminal, targetPart, targetTerminal, isValidTarget = true) {
  const classifier = /function terminalSupplyRole\(part, terminal\) \{[\s\S]*?\n\}/.exec(canvasSource);
  const source = /const sourceSupplyRole = [^;]+;/.exec(canvasSource);
  const target = /const targetSupplyRole = [^;]+;/.exec(canvasSource);
  const conflict = /const isSupplyConflict = [^;]+;/.exec(canvasSource);
  assert.ok(classifier && source && target && conflict, 'exercise the real canvas policy and caller');
  return !!new Function('sourcePart', 'wiringFrom', 'part', 'term', 'isValidTarget',
    `${classifier[0]}\n${source[0]}\n${target[0]}\n${conflict[0]}\nreturn isSupplyConflict;`)(
    sourcePart, { terminal: sourceTerminal }, targetPart, targetTerminal, isValidTarget);
}

test('live wiring accepts relative source terminals for negative, series and floating rails', () => {
  const source = { kind: 'vsource', params: { volts: 5 } };
  const ground = { kind: 'gnd' }, positive = { kind: 'vcc' };
  for (const [a, at, b, bt] of [
    [source, 'pos', ground, 'gnd'], // grounded positive terminal: negative supply
    [ground, 'gnd', source, 'pos'], // same wiring gesture, reverse direction
    [source, 'neg', source, 'pos'], // series/floating source junction
    [source, 'pos', source, 'neg'],
    [source, 'neg', positive, 'vcc'], // a source may float above a fixed rail
    [positive, 'vcc', source, 'neg'],
  ]) assert.equal(liveSupplyConflict(a, at, b, bt), false);
});

test('live wiring still warns for fixed positive rails directly joined to ground', () => {
  const board = { kind: 'arduino_nano' };
  for (const positive of ['vcc', 'avcc', 'vdd', '5v', '3v3', 'vin', 'vbus', 'vsys']) {
    for (const ground of ['gnd', 'gnd1', 'agnd', 'swd_gnd', 'vss']) {
      assert.equal(liveSupplyConflict(board, positive, board, ground), true, `${positive} to ${ground}`);
      assert.equal(liveSupplyConflict(board, ground, board, positive), true, `${ground} to ${positive}`);
    }
  }
  assert.equal(liveSupplyConflict({ kind: 'vcc' }, 'a', { kind: 'gnd' }, 'a'), true);
  assert.equal(liveSupplyConflict({ kind: 'gnd' }, 'a', { kind: 'vcc' }, 'a'), true);
});

test('live wiring conflict remains gated by valid target and fixed rail identities', () => {
  const board = { kind: 'arduino_nano' };
  assert.equal(liveSupplyConflict(board, '5v', board, 'gnd', false), false);
  for (const [a, b] of [['5v', 'vcc'], ['gnd', 'agnd'], ['D2', 'gnd'], ['5v', 'D3']]) {
    assert.equal(liveSupplyConflict(board, a, board, b), false);
  }
  assert.equal(liveSupplyConflict(null, 'pos', board, 'gnd'), false);
});

test('arming either meter probe clears the previous terminal receipt before placement', () => {
  const handler = /const handleStartPlacing = useCallback\(\(which\) => \{([\s\S]*?)\}, \[\]\)/.exec(designerSource);
  assert.ok(handler, 'exercise the real designer command, not a second helper');
  // The actual handler is ordinary JS even though its owner is a JSX module.
  // This is a command/order contract; the browser regression owns React's
  // effect scheduling and real terminal hit delivery.
  const start = new Function('setProbePlacement', 'setPlacingProbe', 'which', handler[1]);
  for (const which of ['A', 'B']) {
    let receipt = { netId: 'old-output', partId: 'RL', terminal: 'a' };
    const commands = [];
    start(value => { receipt = value; commands.push(['receipt', value]); }, value => {
      assert.equal(receipt, null, 'old receipt must not be consumable by the newly armed probe');
      commands.push(['arm', value]);
    }, which);
    assert.deepEqual(commands, [['receipt', null], ['arm', which]]);
  }
});

test('placement bounds preserve full, half, and mini breadboard dimensions', () => {
  const bounds = size => partBounds({ kind: 'breadboard', x: 0, y: 0, params: { size } });
  const full = bounds('full'), half = bounds('half'), mini = bounds('mini');
  assert.equal(full.maxX - full.minX, 930);
  assert.equal(half.maxX - half.minX, 460);
  assert.equal(mini.maxX - mini.minX, 278);
  assert.ok((mini.maxY - mini.minY) < (half.maxY - half.minY));
  assert.match(canvasSource, /const bounds = partBounds\(placeGhost\)/,
    'the placement ghost consumes the same bounds as the dropped part');
  assert.match(canvasSource, /SEATED_PREVIEW_SCALE\[placeGhost\.kind\] \?\? 1/,
    'breadboard-mountable Nano/Pico previews retain physical header pitch');
});

test('DIP hit bounds follow physical pins and win over the breadboard below', () => {
  const chip = { id: 'tiny', kind: 'attiny13', x: 100, y: 100 };
  const board = { id: 'board', kind: 'breadboard', x: 100, y: 100, params: {} };
  const hit = createHitTest(() => [chip, board], () => [], () => []);
  assert.equal(hit.partAt(130, 100), 'tiny', 'right edge of DIP-8 body remains selectable');
  assert.equal(hit.partAt(300, 100), 'board', 'substrate still owns uncovered space');
});

test('wire hit paths use the same curves as their renderers', () => {
  assert.ok(canvasSource.match(/freeWireCurve\(w, a, b\)\.points/));
  assert.ok(canvasSource.match(/freeWireCurve\(wire, a, b\)\.path/));
  assert.ok(canvasSource.includes('jumperHitPoints(bb, a, b, jwIdx)'));
  assert.ok(canvasSource.includes('tapWireHitPoints(a, b)'));
});

test('full breadboard renders every logical hole without visual-only gaps', () => {
  assert.doesNotMatch(breadboardSource, /c % 6/);
  assert.match(breadboardSource, /for \(let c = 0; c < origin\.cols; c\+\+\)/);
});

test('Arduino face uses absolute world coordinates, not a foreignObject parent transform', () => {
  assert.match(canvasSource, /<foreignObject x=\{x - W \/ 2\} y=\{y - H \/ 2\}/);
  assert.match(canvasSource, /data-board-face-license="MIT"/);
});

test('palette placement controls are keyboard-accessible buttons', () => {
  assert.match(paletteSource, /role="button"/);
  assert.match(paletteSource, /aria-label=\{label\}/);
  assert.match(paletteSource, /data-palette-kind=\{kind\}/);
  assert.match(paletteSource, /event\.key !== 'Enter' && event\.key !== ' '/);
});

test('74C922 is placeable and its generic DIP face is browser-addressable', () => {
  assert.match(paletteSource,
    /kind: '74c922', label: '74C922 Keypad Encoder'/,
    'the existing engine-backed sidecar is available from the Logic palette');
  assert.match(canvasSource,
    /data-part-face=\{kind\} data-dip-body=\{kind\}/,
    'generic sidecar-backed DIP faces expose the same stable marker as dedicated faces');
});

test('an accepted example opens Instruments only for a debugger or an explicit opt-in', () => {
  assert.match(designerSource, /useState\(!!debuggerOn\)/);
  assert.match(designerSource, /if \(debuggerOn\) setRightOpen\(true\)/);
  assert.doesNotMatch(designerSource, /if \(hasRetroCpu\) setRightOpen\(true\)/);
  assert.doesNotMatch(designerSource, /if \(trainerIds\b[^\n]*setRightOpen\(true\)/);
  const preference = /if \(!loaded\) return;[^]*?setRightOpen\((debuggerOnRef\.current[^\n]*)\);/.exec(designerSource);
  assert.ok(preference, 'apply the Instruments preference after accepting the circuit');
  const opens = new Function('debuggerOnRef', 'circuitData', `return ${preference[1]};`);
  assert.equal(opens({current: false}, {}), false);
  assert.equal(opens({current: false}, {openInstruments: true}), true);
  assert.equal(opens({current: false}, {openInstruments: 'true'}), false);
  assert.equal(opens({current: true}, {}), true);
});

test('performance attribution stays optional and labels canvas update sources', () => {
  assert.match(designerSource, /performanceProbe = null/);
  assert.match(designerSource,
    /profilePerformanceSubtree\(performanceProbe, React, 'BoardCanvas'/);
  assert.match(designerSource, /performanceProbe\.mark\('designer:declaration'\)/);
  assert.match(designerSource, /performanceProbe\.mark\('designer:board-ready'\)/);
  assert.match(canvasSource, /performanceProbe\.mark\(`fit:\$\{reason\}`/);
  for (const source of ["'auto'", "'settled-retry'", "'keyboard'", "'button'",
    'resize:fit', 'resize:viewport-initial', 'resize:viewport-observer']) {
    assert.ok(canvasSource.includes(source), `BoardCanvas lost ${source}`);
  }
  assert.match(canvasSource, /if \(!cameraChanged\) return;/,
    'idempotent fits must not emit a false update-source mark');
  assert.match(boardHookSource, /performanceProbe\.mark\(`board-state:\$\{source\}`\)/);
  assert.match(boardHookSource, /doRefresh\('initial'\)/);
  assert.match(boardHookSource, /doRefresh\('change'\)/);
});

test('battery positive directly wired to negative is a supply-short warning', () => {
  resetIds();
  const circuit = new Circuit(5);
  const battery = circuit.addPart('vsource', { variant: '9v', volts: 9 }, 0, 0);
  circuit.addWire(battery.id, 'pos', battery.id, 'neg');
  assert.ok(runDrc(circuit, circuit.board).some(w => w.rule === 'supply-short'));
});

test('generated Nano and Pico benches use one canonical supply and ground feed', () => {
  assert.match(seatGeneratorSource, /arduino_nano: \{ vcc: '5v', gnd: 'gnd' \}/);
  assert.match(seatGeneratorSource, /pi_pico: \{ vcc: 'vbus', gnd: 'gnd_1' \}/);
  assert.match(seatGeneratorSource, /if \(devPower && t !== \(isTop \? devPower\.vcc : devPower\.gnd\)\) continue/);
  assert.match(seatGeneratorSource, /const terminal = canonical\(ep\.terminal\);\s+if \(!terminal\) continue;\s+keptWires\[i\] = withEndpointTerminal/,
    'floating development boards advertise every wired signal endpoint');
  assert.match(seatGeneratorSource, /Math\.max\(leadWidthOf\(fp\), Math\.ceil\(footprintOf\(part\)\.w \/ 14\)\)/,
    'generated benches reserve the rendered body width, not only lead span');
  assert.match(seatGeneratorSource, /invalidControllersOnly && !c\.parts\.some/,
    'the migration can target physically unseatable Uno/Mega authored benches safely');
  assert.match(seatGeneratorSource, /Controller-only lessons do not need a decorative empty breadboard/);
});
