import {isBoardEndpoint, wireEndpoint} from './wire-endpoints.js';

export const WIRED_386DX_FIXTURE = 'i80386dx_fixture';

const VERSION = 'memory-v1';

export function isI80386DXLesson(parts) {
  return parts.some(part => part.kind === WIRED_386DX_FIXTURE ||
    (part.kind === 'i80386dx_pga' && Object.hasOwn(part.params ?? {}, 'wired386dx')));
}
const FIXTURES = {
  decode: {label: 'Address decoder', x: 760, y: 430},
  control: {label: 'Bus control', x: 540, y: 120},
  post: {label: 'POST latch', x: 220, y: 730},
  inputs: {label: 'Power, clock and reset', x: 170, y: 120},
};

export function wired386FixtureTerminals(params) {
  const pins = params?.pins;
  if (!Array.isArray(pins) || pins.length > 100 || new Set(pins).size !== pins.length ||
      pins.some(pin => typeof pin !== 'string' || !/^[a-z][a-z0-9_]*$/.test(pin))) return [];
  return [...pins];
}

export function wired386FixtureSidecar(part) {
  const pins = wired386FixtureTerminals(part.params);
  const rows = Math.ceil(pins.length / 2);
  const w = 176;
  const h = Math.max(48, rows * 14 + 24);
  return {
    w, h, displayName: '386DX fixture',
    terminals: pins.map((name, i) => ({name, x: i < rows ? 0 : w, y: 12 + (i % rows) * 14}))
  };
}

function lessonPart({id, terminals}) {
  const fields = {id, terminals: [...terminals], rotation: 0};
  if (id === 'cpu') {
    return {...fields, kind: 'i80386dx_pga', params: {wired386dx: VERSION}, x: 310, y: 410};
  }
  if (Object.hasOwn(FIXTURES, id)) {
    const {label, x, y} = FIXTURES[id];
    return {...fields, kind: WIRED_386DX_FIXTURE, params: {pins: [...terminals]}, declName: label, x, y};
  }
  if (/^(ram|rom)[0-3]$/.test(id)) {
    const isRAM = id.startsWith('ram');
    return {...fields, kind: isRAM ? '62256' : '28c256', params: {}, declName: id.toUpperCase(),
      x: 990 + Number(id.at(-1)) * 150, y: isRAM ? 250 : 565};
  }
  throw new Error(`Unknown 386DX lesson part "${id}"`);
}

export function createI80386DXLesson(createBoard) {
  const runner = createBoard({enabled: true, cpuPackage: 'pga132'});
  if (typeof runner.describeTopology !== 'function') throw new Error('The board lacks the 386DX topology interface');
  const {parts, wires} = runner.describeTopology();
  return {
    vcc: 5,
    parts: parts.map(lessonPart),
    wires: wires.map(({from, fromTerminal, to, toTerminal}, i) => ({
      id: `w${i + 1}`, from: {part: from, terminal: fromTerminal}, to: {part: to, terminal: toTerminal}
    }))
  };
}

function sameTerminals(actual, expected) {
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  const names = new Set(actual);
  return expected.every(pin => names.has(pin));
}

function matchingParams(actual, expected) {
  return actual && typeof actual === 'object' && !Array.isArray(actual) &&
    Object.keys(actual).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, value]) => Object.hasOwn(actual, key) &&
      (Array.isArray(value) ? sameTerminals(actual[key], value) : actual[key] === value));
}

function authoredWires(document, manifest) {
  if (!Array.isArray(manifest)) throw new Error('The board lacks the 386DX terminal manifest');
  const expected = new Map(manifest.map(part => [part.id, lessonPart(part)]));
  const parts = new Map();
  for (const part of document.parts) {
    const layout = expected.get(part?.id);
    if (!layout || parts.has(part.id) || part.kind !== layout.kind || part.seat || part.carrier ||
        !sameTerminals(part.terminals, layout.terminals) || !matchingParams(part.params, layout.params)) {
      throw new Error(`Unsupported 386DX lesson part "${part?.id}"`);
    }
    parts.set(part.id, new Map(layout.terminals.map(pin => [pin.toLowerCase(), pin])));
  }
  if (parts.size !== expected.size) throw new Error('The 386DX lesson is missing parts');

  function pin(link, side, index) {
    const endpoint = wireEndpoint(link, side);
    const terminal = endpoint && !isBoardEndpoint(endpoint) &&
      parts.get(endpoint.part)?.get(endpoint.terminal.toLowerCase());
    if (!terminal) throw new Error(`Invalid 386DX wire ${index + 1} ${side} endpoint`);
    return [endpoint.part, terminal];
  }

  return document.wires.map((link, index) => {
    const [from, fromTerminal] = pin(link, 'from', index);
    const [to, toTerminal] = pin(link, 'to', index);
    return {from, fromTerminal, to, toTerminal};
  });
}

/** Open the fixed memory lesson using the complete wire set in an editor document. */
export function createI80386DXLessonRunner(document, createBoard, {netBackend = 'reference'} = {}) {
  if (document?.vcc !== 5 || !Array.isArray(document.parts) || !Array.isArray(document.wires) ||
      (document.holeWires !== undefined && (!Array.isArray(document.holeWires) || document.holeWires.length))) {
    throw new Error('Expected the direct-wired 5 V 386DX memory lesson');
  }
  let accepted = false;
  const runner = createBoard({
    enabled: true, cpuPackage: 'pga132', netBackend,
    editWires(_stock, manifest) {
      const wires = authoredWires(document, manifest);
      accepted = true;
      return wires;
    }
  });
  if (!accepted) throw new Error('The board lacks the 386DX authored wiring interface');
  return runner;
}
