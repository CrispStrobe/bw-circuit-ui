import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Circuit, resetIds } from '../src/model/circuit.js';
import { FOOTPRINTS, computeLeadMap, rotateFootprint } from '../src/model/footprints.js';
import { autoSeatCircuit } from '../src/model/seat-circuit.js';
import { resolveSeatedParts, holeWorldPos } from '../src/interaction/seat-geometry.js';
import { createHitTest, partBounds } from '../src/interaction/hittest.js';
import { keypadCarrierGeometry } from '../src/model/keypad-carrier-geometry.js';
import {
  CARRIERS, carrierOptionsForPart, carrierFootprintForPart, breadboardFootprintForPart,
} from '../src/model/carriers.js';
import { carrierAssemblySvg } from '../src/model/carrier-assembly-svg.js';
import { generateBom, bomToCsv } from '../src/model/bom.js';
import { projectBoard } from '../src/model/board-projection.js';
import { getLandPattern } from '../src/model/land-patterns.js';
import { runPcbDrc } from '../src/model/pcb-drc.js';
import { computeCopperNetlist } from '../src/model/copper-netlist.js';
import { exportKicadPcb } from '../src/model/exporters/kicad-pcb.js';
import { importKicadPcb } from '../src/importers/kicad-pcb.js';
import { exportEasyEdaPcb } from '../src/model/exporters/easyeda-pcb.js';
import { importEasyEdaPcb } from '../src/importers/easyeda-pcb.js';
import { getSidecar } from '../src/model/parts-registry.js';
import { exportGerbers } from '../src/model/exporters/gerber.js';
import {
  REVIEWED_PHYSICAL_PACKAGE_BINDINGS, physicalPackageBindingsForPart,
} from '../src/model/physical-package-bindings.js';
import { mapEasyEdaPart } from '../src/importers/easyeda.js';
import { mapKicadSymbol } from '../src/importers/kicad-common.js';

test('binding choices are exact order codes already accepted by both physical importers', () => {
  assert.equal(REVIEWED_PHYSICAL_PACKAGE_BINDINGS.length, 10);
  for (const binding of REVIEWED_PHYSICAL_PACKAGE_BINDINGS) {
    const easy = mapEasyEdaPart({
      descriptor: binding.orderCode, value: binding.orderCode, spicePre: 'U',
      pinCount: getSidecar(binding.physicalKind).terminals.length, package: binding.package,
    });
    const kicad = mapKicadSymbol(`Reviewed:${binding.orderCode}`, binding.orderCode);
    assert.equal(easy?.kind, binding.physicalKind, `${binding.orderCode} EasyEDA authority`);
    assert.equal(kicad?.kind, binding.physicalKind, `${binding.orderCode} KiCad authority`);
  }
});

test('explicit binding expands only physical pins and persists source truth and nets', () => {
  const blocker = { ref: 'U1', kind: 'source-model-substitution', reason: 'external model retained' };
  const logicalTerminals = ['inp', 'inn', 'vpos', 'vneg', 'out'];
  const circuit = Circuit.fromJSON({
    parts: [
      { id: 'U1', kind: 'lt1007_channel', params: {}, terminals: logicalTerminals,
        sourcePackage: 'unspecified', analysisBlockers: [blocker], x: 20, y: 20 },
      { id: 'R1', kind: 'resistor', params: { ohms: 1000 }, terminals: ['a', 'b'], x: 80, y: 20 },
    ],
    wires: [{ id: 'w1', from: { part: 'U1', terminal: 'out' }, to: { part: 'R1', terminal: 'a' } }],
  });
  assert.deepEqual(physicalPackageBindingsForPart(circuit.parts[0]).map(option => option.orderCode),
    ['LT1007CN8#PBF']);
  assert.equal(circuit.bindPhysicalPackage('U1', 'lt1007-cn8'), true);
  const bound = circuit.parts[0];
  assert.equal(bound.kind, 'lt1007');
  assert.equal(bound.sourcePackage, 'PDIP-8');
  assert.equal(bound.physicalBinding.orderCode, 'LT1007CN8#PBF');
  assert.equal(bound.physicalBinding.selectedBy, 'user');
  assert.deepEqual(bound.terminals, getSidecar('lt1007').terminals.map(pin => pin.name));
  assert.deepEqual(circuit.wires[0].from, { part: 'U1', terminal: 'out' });
  assert.deepEqual(bound.analysisBlockers, [blocker]);

  const restored = Circuit.fromJSON(circuit.toJSON());
  assert.deepEqual(restored.parts[0].physicalBinding, bound.physicalBinding);
  assert.deepEqual(restored.parts[0].terminals, bound.terminals);
  assert.deepEqual(restored.wires[0].from, { part: 'U1', terminal: 'out' });
  assert.equal(restored.analysisBlockers.length, 1);
});

test('fixed-output binding matches the exact voltage and unlocks its explicit carrier', () => {
  const circuit = Circuit.fromJSON({ parts: [{
    id: 'U1', kind: 'adp151', params: { vOut: 3.3 },
    terminals: ['vin', 'gnd', 'en', 'vout'], sourcePackage: 'unspecified', x: 20, y: 20,
  }], wires: [] });
  assert.deepEqual(physicalPackageBindingsForPart(circuit.parts[0]).map(option => option.orderCode),
    ['ADP151AUJZ-3.3-R7']);
  assert.equal(circuit.bindPhysicalPackage('U1', 'adp151-aujz-3v3'), true);
  assert.ok(circuit.parts[0].terminals.includes('nc'));
  assert.deepEqual(carrierOptionsForPart(circuit.parts[0]).map(option => option.id), ['tsot5-header5']);
  assert.equal(circuit.setCarrier('U1', 'tsot5-header5'), true);
  const restored = Circuit.fromJSON(circuit.toJSON());
  assert.equal(restored.parts[0].carrier, 'tsot5-header5');
  assert.equal(restored.parts[0].physicalBinding.orderCode, 'ADP151AUJZ-3.3-R7');

  const wrongVoltage = { kind: 'adp151', params: { vOut: 2.5 }, sourcePackage: 'unspecified' };
  assert.deepEqual(physicalPackageBindingsForPart(wrongVoltage), []);
});

test('a bound exact part generates a complete board that survives export and re-import', () => {
  resetIds();
  const circuit = Circuit.fromJSON({ parts: [{
    id: 'U1', kind: 'adp151', params: { vOut: 3.3 },
    terminals: ['vin', 'gnd', 'en', 'vout'], sourcePackage: 'unspecified', x: 20, y: 20,
  }], wires: [] });
  assert.equal(circuit.bindPhysicalPackage('U1', 'adp151-aujz-3v3'), true);
  const header = circuit.addPart('header', { pins: 5 }, 80, 20);
  circuit.parts[0].terminals.forEach((terminal, index) => {
    assert.ok(circuit.addWire(header.id, `p${index + 1}`, 'U1', terminal));
  });
  const projected = projectBoard({ parts: circuit.parts, wires: circuit.wires });
  assert.deepEqual(projected.unplaced, []);
  assert.deepEqual(projected.unrouted, []);
  assert.deepEqual(runPcbDrc(projected.board), []);
  const device = projected.board.parts.find(part => part.ref === 'U1');
  assert.equal(device.package, 'adp151:tsot-5');
  assert.equal(device.name, 'ADP151AUJZ-3.3-R7');
  assert.equal(device.orderCode, 'ADP151AUJZ-3.3-R7');
  assert.deepEqual(device.pads.map(pad => pad.num), ['1', '2', '3', '4', '5']);
  assert.equal(new Set(device.pads.map(pad => pad.net)).size, 5,
    'every selected-package pin reaches its separately wired header net');
  const restored = importEasyEdaPcb(exportEasyEdaPcb(projected.board));
  assert.deepEqual(runPcbDrc(restored), []);
  assert.deepEqual(padPartition(restored), padPartition(projected.board));
  assert.equal(restored.parts.find(part => part.ref === 'U1')?.orderCode,
    'ADP151AUJZ-3.3-R7');

  const bom = generateBom(circuit.parts);
  assert.equal(bom.find(line => line.kind === 'adp151')?.orderCode,
    'ADP151AUJZ-3.3-R7');
  assert.match(bomToCsv(bom), /"ADP151AUJZ-3\.3-R7"/);
  assert.match(exportGerbers(projected.board).files['assembly-positions.csv'],
    /"U1","ADP151AUJZ-3\.3-R7","adp151:tsot-5"[^\n]+"ADP151AUJZ-3\.3-R7"/);
});

test('multi-channel logical symbols and already-physical palette parts fail closed', () => {
  for (const kind of ['lt1014_channel', 'adtl082_channel', 'lt1678_channel', 'op747_channel']) {
    assert.deepEqual(physicalPackageBindingsForPart({ kind, params: {}, sourcePackage: 'unspecified' }), [], kind);
  }
  assert.deepEqual(physicalPackageBindingsForPart({ kind: 'op27', params: {} }), []);
  assert.deepEqual(physicalPackageBindingsForPart({
    kind: 'resistor', params: {}, sourcePackage: 'PDIP-8',
    physicalBinding: {
      id: 'op27-epz', logicalKind: 'op27', orderCode: 'OP27EPZ',
      package: 'PDIP-8', selectedBy: 'user',
    },
  }), [], 'persisted metadata cannot turn an unrelated kind into an eligible logical device');
  const tampered = {
    kind: 'op27', params: {}, sourcePackage: 'PDIP-8',
    physicalBinding: {
      id: 'op27-epz', logicalKind: 'op27', orderCode: 'OP27EPZ',
      package: 'PDIP-8', selectedBy: 'importer',
    },
  };
  assert.deepEqual(physicalPackageBindingsForPart(tampered), [],
    'only the explicit user action is procurement authority');
  assert.equal(generateBom([{ id: 'U1', ...tampered }])[0].orderCode, undefined,
    'forged stored metadata cannot leak a SKU into procurement output');
});

test('bare SMD packages remain non-seatable and package-neutral channels cannot acquire a carrier', () => {
  assert.equal(FOOTPRINTS.lt1006, undefined);
  assert.equal(breadboardFootprintForPart({ kind: 'lt1006' }, FOOTPRINTS), null);
  assert.deepEqual(carrierOptionsForPart({ kind: 'lt1006', sourcePackage: 'unspecified' }), []);
  assert.deepEqual(carrierOptionsForPart({ kind: 'lt1007_channel' }), []);
});

test('SOIC-8 carrier preserves physical pin order onto DIP-8 header legs', () => {
  const part = { kind: 'lt1006', carrier: 'soic8-dip8' };
  const fp = carrierFootprintForPart(part);
  assert.equal(fp.straddlesGutter, true);
  assert.equal(fp.refTerminal, 'offset_1');
  assert.deepEqual(fp.leads, {
    offset_1: { dRow: 0, dCol: 0 }, inn: { dRow: 0, dCol: 1 },
    inp: { dRow: 0, dCol: 2 }, vneg: { dRow: 0, dCol: 3 },
    offset_5: { dRow: 5, dCol: 3 }, out: { dRow: 5, dCol: 2 },
    vpos: { dRow: 5, dCol: 1 }, iset: { dRow: 5, dCol: 0 },
  });
  assert.deepEqual(computeLeadMap(fp, 'e7'), {
    offset_1: 'e7', inn: 'e8', inp: 'e9', vneg: 'e10',
    offset_5: 'f10', out: 'f9', vpos: 'f8', iset: 'f7',
  });
});

test('SOIC-14 and TSOT-5 carriers are explicit families, not fake device footprints', () => {
  const soic14 = carrierFootprintForPart({ kind: 'op747', carrier: 'soic14-dip14' });
  assert.equal(Object.keys(soic14.leads).length, 14);
  assert.deepEqual(soic14.leads['1_out'], { dRow: 5, dCol: 0 });
  const tsot = carrierFootprintForPart({ kind: 'adp151', carrier: 'tsot5-header5' });
  assert.equal(tsot.straddlesGutter, undefined);
  assert.deepEqual(tsot.leads, {
    vin: { dRow: 0, dCol: 0 }, gnd: { dRow: 0, dCol: 1 },
    en: { dRow: 0, dCol: 2 }, nc: { dRow: 0, dCol: 3 }, vout: { dRow: 0, dCol: 4 },
  });
});

test('carrier persists, contributes a BOM row, seats, and conducts through a strip', () => {
  resetIds();
  const circuit = new Circuit(5);
  const bb = circuit.addPart('breadboard', {}, 0, 0);
  const chip = circuit.addPart('lt1006', {}, 0, 0);
  const tap = circuit.addPart('vcc', {}, 0, 0);
  assert.equal(circuit.setCarrier(chip.id, 'soic8-dip8'), true);
  const fp = breadboardFootprintForPart(chip, FOOTPRINTS);
  assert.ok(circuit.seatPart(chip.id, bb.id, computeLeadMap(fp, 'e7')));
  assert.ok(circuit.seatPart(tap.id, bb.id, computeLeadMap(FOOTPRINTS.vcc, 'a7')));
  const shared = circuit.resolvedNets.find(net => {
    const names = net.terminals.map(t => `${t.partId || t.part}:${t.terminal}`);
    return names.includes(`${chip.id}:offset_1`) && names.includes(`${tap.id}:vcc`);
  });
  assert.ok(shared, 'carrier header pin conducts through the breadboard strip');

  const bom = generateBom(circuit.parts);
  assert.equal(bom.find(line => line.kind === 'soic8-dip8')?.qty, 1);
  assert.match(bom.find(line => line.kind === 'soic8-dip8')?.label || '', /SOIC-8 to DIP-8/);

  const restored = Circuit.fromJSON(JSON.parse(JSON.stringify(circuit.toJSON())));
  const restoredChip = restored.parts.find(part => part.id === chip.id);
  assert.equal(restoredChip.carrier, 'soic8-dip8');
  assert.equal(restoredChip.seat.leadMap.offset_1, 'e7');
  assert.equal(restored.breadboards.get(bb.id).occupantOf('e7').partId, chip.id);

  const duplicate = circuit.duplicatePart(chip.id);
  assert.equal(duplicate.carrier, 'soic8-dip8');
  assert.equal(duplicate.seat, undefined, 'duplicating a mounted device does not clone occupied holes');
  assert.equal(circuit.setCarrier(chip.id, null), true);
  assert.equal(chip.carrier, undefined);
  assert.equal(chip.seat, undefined, 'removing a carrier unseats the bare SMD package');
  assert.equal(circuit.breadboards.get(bb.id).occupantOf('e7'), undefined);
});

test('invalid or cross-package carrier choices fail closed', () => {
  resetIds();
  const circuit = new Circuit(5);
  const chip = circuit.addPart('adp151', {}, 0, 0);
  assert.equal(circuit.setCarrier(chip.id, 'soic8-dip8'), false);
  assert.equal(chip.carrier, undefined);
  const loaded = Circuit.fromJSON({ parts: [{ ...chip, carrier: 'soic8-dip8' }], wires: [] });
  assert.equal(loaded.parts[0].carrier, undefined);
  const neutral = Circuit.fromJSON({
    parts: [{ id: 'neutral', kind: 'lt1006', params: {}, terminals: [],
      sourcePackage: 'unspecified', carrier: 'soic8-dip8' }],
    wires: [],
  });
  assert.equal(neutral.parts[0].carrier, undefined,
    'a package-neutral source channel cannot recover a physical carrier from JSON');

  const stale = Circuit.fromJSON({
    parts: [
      { id: 'bb', kind: 'breadboard', params: {}, terminals: [], x: 0, y: 0 },
      {
        id: 'u1', kind: 'lt1006', params: {}, terminals: [], x: 0, y: 0,
        carrier: 'soic8-dip8', seat: { boardId: 'bb', leadMap: { offset_1: 'e7' } },
      },
    ],
    wires: [],
  });
  assert.equal(stale.parts.find(part => part.id === 'u1').seat, undefined,
    'partial carrier lead maps cannot occupy a board after load');
});

test('bare SMD packages project onto truthful PCB land patterns', () => {
  const result = projectBoard({
    parts: [{ id: 'U1', kind: 'lt1006', params: {}, terminals: [] }], wires: [],
  });
  assert.deepEqual(result.unplaced, []);
  assert.equal(result.board.parts[0].package, 'lt1006:soic-8');
  assert.equal(result.board.parts[0].pads.length, 8);
  assert.equal(getLandPattern('lt1006', 'soic-8').pads.find(pad => pad.num === '8').terminal, 'iset');
});

test('a connected SOIC-8 design routes, passes DRC, and survives board export/import', () => {
  const result = projectBoard({
    parts: [
      { id: 'U1', kind: 'lt1006', params: {} },
      { id: 'J1', kind: 'header', params: { pins: 4 } },
    ],
    wires: [
      { from: 'J1', fromTerminal: 'p1', to: 'U1', toTerminal: 'vpos' },
      { from: 'J1', fromTerminal: 'p2', to: 'U1', toTerminal: 'vneg' },
      { from: 'J1', fromTerminal: 'p3', to: 'U1', toTerminal: 'inp' },
      { from: 'J1', fromTerminal: 'p4', to: 'U1', toTerminal: 'out' },
      { from: 'U1', fromTerminal: 'inn', to: 'U1', toTerminal: 'out' },
    ],
  });
  assert.deepEqual(result.unplaced, []);
  assert.deepEqual(result.unrouted, []);
  assert.deepEqual(runPcbDrc(result.board), []);
  const restored = importEasyEdaPcb(exportEasyEdaPcb(result.board));
  assert.deepEqual(runPcbDrc(restored), []);
  assert.equal(restored.parts.find(part => part.ref === 'U1').pads.length, 8);
});

const SMD_PATTERNS = [
  ['lt1006', 'lt1006:soic-8', 8],
  ['adtl082', 'adtl082:soic-8', 8],
  ['lt1678', 'lt1678:soic-8', 8],
  ['ad8541', 'ad8541:soic-8', 8],
  ['ad8602', 'ad8602:soic-8', 8],
  ['ada4522_1', 'ada4522_1:soic-8', 8],
  ['adp7118', 'adp7118:soic-8', 8],
  ['lt1763', 'lt1763:soic-8', 8],
  ['op747', 'op747:soic-14', 14],
  ['adp151', 'adp151:tsot-5', 5],
];

function wiredSmdCircuit(kind, pinCount) {
  const terminals = getSidecar(kind).terminals.map(terminal => terminal.name);
  assert.equal(terminals.length, pinCount, `${kind} physical sidecar/pattern pin count`);
  // Header sizes are existing orderable land patterns. Two 1x4 headers make
  // the 8-pin fixtures route cleanly; SOIC-14 uses 1x8 + 1x6.
  const groupSize = pinCount === 8 ? 4 : pinCount === 14 ? 8 : 5;
  const parts = [{ id: 'U1', kind, params: {} }];
  const wires = [];
  for (let offset = 0, group = 1; offset < terminals.length; offset += groupSize, group++) {
    const slice = terminals.slice(offset, offset + groupSize);
    const header = `J${group}`;
    parts.push({ id: header, kind: 'header', params: { pins: slice.length } });
    slice.forEach((terminal, index) => wires.push({
      from: header, fromTerminal: `p${index + 1}`, to: 'U1', toTerminal: terminal,
    }));
  }
  return { parts, wires };
}

function padPartition(board) {
  return computeCopperNetlist(board).islands.filter(island => island.pads.length)
    .map(island => island.pads.map(pad => `${pad.ref}.${pad.num}`).sort().join(' ')).sort();
}

for (const [kind, packageName, pinCount] of SMD_PATTERNS) {
  test(`${kind} projects, routes and retains its exact partition through both PCB formats`, () => {
    const projected = projectBoard(wiredSmdCircuit(kind, pinCount));
    assert.deepEqual(projected.unplaced, []);
    assert.deepEqual(projected.unrouted, []);
    assert.deepEqual(runPcbDrc(projected.board), []);
    const device = projected.board.parts.find(part => part.ref === 'U1');
    assert.equal(device.package, packageName);
    assert.equal(device.pads.length, pinCount);
    const expected = padPartition(projected.board);

    const kicad = importKicadPcb(exportKicadPcb(projected.board, { title: kind }).text);
    assert.deepEqual(padPartition(kicad), expected, 'KiCad round-trip partition');
    assert.deepEqual(runPcbDrc(kicad), [], 'KiCad round-trip native DRC');

    const easyeda = importEasyEdaPcb(exportEasyEdaPcb(projected.board));
    assert.deepEqual(padPartition(easyeda), expected, 'EasyEDA round-trip partition');
    assert.deepEqual(runPcbDrc(easyeda), [], 'EasyEDA round-trip native DRC');
  });
}

const ASSEMBLY_CASES = [
  { kind: 'lt1006', carrier: 'soic8-dip8', count: 8, first: 'offset_1', last: 'iset' },
  { kind: 'op747', carrier: 'soic14-dip14', count: 14, first: '1_neg', last: '1_out' },
  { kind: 'adp151', carrier: 'tsot5-header5', count: 5, first: 'vin', last: 'vout' },
  { kind: 'keypad_4x4', carrier: 'keypad-ribbon-header8', count: 8, first: 'r0', last: 'c3' },
];

test('carrier procurement metadata states only package and generic header facts', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(CARRIERS).map(([id, carrier]) => [id, {
    package: carrier.package,
    inputPitchMm: carrier.inputPitchMm,
    headerPitchMm: carrier.headerPitchMm,
    sourcing: carrier.sourcing,
  }])), {
    'soic8-dip8': { package: 'SOIC-8', inputPitchMm: 1.27, headerPitchMm: 2.54, sourcing: 'vendor-neutral' },
    'soic14-dip14': { package: 'SOIC-14', inputPitchMm: 1.27, headerPitchMm: 2.54, sourcing: 'vendor-neutral' },
    'tsot5-header5': { package: 'TSOT-5', inputPitchMm: 0.95, headerPitchMm: 2.54, sourcing: 'vendor-neutral' },
    'keypad-ribbon-header8': { package: 'Membrane keypad, eight individual leads', inputPitchMm: null, headerPitchMm: 2.54, sourcing: 'vendor-neutral' },
  });
});

test('each physical carrier family produces a complete deterministic top-view legend', () => {
  for (const item of ASSEMBLY_CASES) {
    const svg = carrierAssemblySvg(item);
    assert.equal(svg, carrierAssemblySvg(item), `${item.carrier} output must be deterministic`);
    assert.equal([...svg.matchAll(/data-pin="/g)].length, item.count);
    assert.match(svg, new RegExp(`data-pin="1" data-terminal="${item.first}"`));
    assert.match(svg, new RegExp(`data-pin="${item.count}" data-terminal="${item.last}"`));
    assert.match(svg, /data-pin-one-marker="true"/);
    assert.match(svg, /TOP VIEW/);
    assert.match(svg, /No manufacturer, board outline, or pad dimensions are prescribed/);
  }
});

test('carrier BOM rows and CSV retain pitch, sourcing and per-device legend authority', () => {
  const bom = generateBom(ASSEMBLY_CASES.map((item, index) => ({
    id: `u${index + 1}`, kind: item.kind, carrier: item.carrier, params: {},
  })));
  const soic8 = bom.find(line => line.kind === 'soic8-dip8');
  assert.deepEqual(soic8.carrier, {
    id: 'soic8-dip8', inputPackage: 'SOIC-8', inputPitchMm: 1.27,
    headerPitchMm: 2.54, layout: 'dip', sourcing: 'vendor-neutral',
  });
  assert.deepEqual(soic8.assemblyKinds, ['lt1006']);
  const csv = bomToCsv(bom);
  assert.match(csv, /^Qty,Part,Value,Input package,Input pitch \(mm\),Header pitch \(mm\),Sourcing/m);
  assert.match(csv, /"SOIC-8","1\.27","2\.54","vendor-neutral"/);
  assert.match(csv, /"TSOT-5","0\.95","2\.54","vendor-neutral"/);
});

test('incompatible or package-neutral devices cannot produce an assembly legend', () => {
  assert.throws(() => carrierAssemblySvg({ kind: 'adp151', carrier: 'soic8-dip8' }), /compatible physical part/);
  assert.throws(() => carrierAssemblySvg({ kind: 'lt1006', carrier: 'soic8-dip8', sourcePackage: 'unspecified' }), /compatible physical part/);
});


const KEYPAD_TERMINALS = ['r0', 'r1', 'r2', 'r3', 'c0', 'c1', 'c2', 'c3'];
const KEYPAD_CARRIER = 'keypad-ribbon-header8';

test('a membrane keypad requires its explicit header adapter and preserves all eight identities', () => {
  const c = new Circuit(5);
  const bb = c.addPart('breadboard', {}, 500, 300);
  const keypad = c.addPart('keypad_4x4', {}, 100, 100);
  assert.deepEqual(keypad.terminals, KEYPAD_TERMINALS);
  assert.equal(FOOTPRINTS.keypad_4x4, undefined);
  assert.equal(breadboardFootprintForPart(keypad, FOOTPRINTS), null);
  assert.equal(keypadCarrierGeometry(keypad), null);
  assert.deepEqual(carrierOptionsForPart(keypad).map(option => option.id), [KEYPAD_CARRIER]);
  const holes = Object.fromEntries(KEYPAD_TERMINALS.map((name, index) => [name, `a${10 + index}`]));
  assert.equal(c.seatPart(keypad.id, bb.id, holes), false, 'a membrane is not a DIP or a rigid header');
  assert.equal(c.setCarrier(keypad.id, 'soic8-dip8'), false);
  assert.equal(c.setCarrier(keypad.id, KEYPAD_CARRIER), true);
  const fp = breadboardFootprintForPart(keypad, FOOTPRINTS);
  assert.equal(fp.straddlesGutter, undefined);
  assert.deepEqual(computeLeadMap(fp, 'a10'), holes);
  assert.equal(c.seatPart(keypad.id, bb.id, holes), true);
  assert.equal(c.rotatePart(keypad.id), false,
    'eight pins cannot cross the gutter on a five-hole terminal strip');
  assert.deepEqual(keypad.seat.leadMap, holes, 'refused rotation preserves the previous seat');
  assert.equal(c.duplicatePart(keypad.id).carrier, KEYPAD_CARRIER);
});

test('keypad header strips conduct the pressed matrix key after two save and load cycles', () => {
  const c = new Circuit(5);
  const bb = c.addPart('breadboard', {}, 500, 300);
  const keypad = c.addPart('keypad_4x4', {pressed: -1}, 100, 100);
  const vcc = c.addPart('vcc', {}, 0, 0);
  const pulldown = c.addPart('resistor', {ohms: 1000}, 0, 0);
  const gnd = c.addPart('gnd', {}, 0, 0);
  c.setCarrier(keypad.id, KEYPAD_CARRIER);
  assert.ok(c.seatPart(keypad.id, bb.id, computeLeadMap(carrierFootprintForPart(keypad), 'a10')));
  assert.ok(c.seatPart(vcc.id, bb.id, computeLeadMap(FOOTPRINTS.vcc, 'b12'))); // r2
  assert.ok(c.seatPart(pulldown.id, bb.id, computeLeadMap(FOOTPRINTS.resistor, 'b15'))); // c1
  assert.ok(c.seatPart(gnd.id, bb.id, computeLeadMap(FOOTPRINTS.gnd, 'c19')));
  const read = circuit => {
    const net = circuit.resolvedNets.find(n => n.terminals.some(t =>
      (t.partId || t.part) === pulldown.id && t.terminal === 'a'));
    return circuit.board.nodeVoltage(net.id);
  };
  c.board.advanceTo(1_000_000n);
  assert.ok(read(c) < 1e-6, 'unpressed c1 is held low by its own strip');
  c.setPartParam(keypad.id, 'pressed', 9); // r2 -> c1
  c.board.advanceTo(2_000_000n);
  assert.ok(read(c) > 4.99, 'key 9 joins the powered row to the sensed column');
  c.setPartParam(keypad.id, 'pressed', 8); // r2 -> c0
  c.board.advanceTo(3_000_000n);
  assert.ok(read(c) < 1e-6, 'a neighbouring key does not short adjacent header columns');
  c.setPartParam(keypad.id, 'pressed', 9);
  let restored = c;
  for (let pass = 0; pass < 2; pass++) {
    restored = Circuit.fromJSON(JSON.parse(JSON.stringify(restored.toJSON())));
    const loaded = restored.parts.find(part => part.id === keypad.id);
    assert.deepEqual(loaded.terminals, KEYPAD_TERMINALS);
    assert.equal(loaded.carrier, KEYPAD_CARRIER);
    assert.equal(loaded.seat.leadMap.c1, 'a15');
    restored.board.advanceTo(1_000_000n);
    assert.ok(read(restored) > 4.99, `save/load ${pass + 1} retains the actual matrix path`);
  }
  restored.setPartParam(keypad.id, 'pressed', -1);
  restored.board.advanceTo(2_000_000n);
  assert.ok(read(restored) < 1e-6, 'release opens the matrix connection');
  restored.setPartParam(keypad.id, 'pressed', 9);
  restored.setCarrier(keypad.id, null);
  restored.board.advanceTo(3_000_000n);
  assert.equal(restored.parts.find(part => part.id === keypad.id).seat, undefined);
  assert.equal(restored.breadboards.get(bb.id).occupantOf('a15'), undefined);
  assert.ok(read(restored) < 1e-6, 'removing the adapter disconnects all eight header pins');
});

test('auto-seat uses explicit carriers without silently mounting a bare membrane', () => {
  const keypad = {id: 'keys', kind: 'keypad_4x4', params: {pressed: 9}, terminals: KEYPAD_TERMINALS, x: 500, y: 120};
  const uno = {id: 'uno', kind: 'arduino_uno', params: {}, terminals: KEYPAD_TERMINALS.map((_, i) => `d${i + 2}`), x: 100, y: 100};
  const wires = KEYPAD_TERMINALS.map((name, index) => ({id: `w${index}`,
    from: {part: 'uno', terminal: `d${index + 2}`}, to: {part: 'keys', terminal: name}}));
  const bare = {vcc: 5, parts: [uno, keypad], wires};
  assert.equal(autoSeatCircuit(bare).skip, 'nothing-seatable');
  const result = autoSeatCircuit({...bare, parts: [uno, {...keypad, carrier: KEYPAD_CARRIER}]});
  assert.equal(result.seated, 1);
  assert.equal(result.boards, 1);
  assert.deepEqual(result.circuit.wires, wires, 'all row/column GPIO wires remain explicit');
  assert.equal(keypad.carrier, undefined, 'auto-seat does not mutate the authored input');
  const reopened = Circuit.fromJSON(result.circuit);
  assert.deepEqual(reopened.parts.find(part => part.id === 'keys').terminals, KEYPAD_TERMINALS);
  assert.equal(Object.keys(reopened.parts.find(part => part.id === 'keys').seat.leadMap).length, 8);
  const rendered = resolveSeatedParts(reopened.parts);
  const membrane = partBounds(rendered.find(part => part.id === 'keys'));
  const controller = partBounds(rendered.find(part => part.id === 'uno'));
  assert.ok(controller.maxY <= membrane.minY - 39,
    'the controller clears the membrane body as well as the breadboard substrate');
});

test('keypad drawing, header pins and picking share the real seated geometry', () => {
  const c = new Circuit(5);
  const bb = c.addPart('breadboard', {}, 500, 300);
  const keypad = c.addPart('keypad_4x4', {}, 100, 100);
  c.setCarrier(keypad.id, KEYPAD_CARRIER);
  for (const turns of [0, 2]) {
    const leadMap = computeLeadMap(rotateFootprint(carrierFootprintForPart(keypad), turns), 'a30');
    assert.ok(c.seatPart(keypad.id, bb.id, leadMap));
    const parts = resolveSeatedParts(c.parts);
    const rendered = parts.find(part => part.id === keypad.id);
    const geometry = keypadCarrierGeometry(rendered);
    for (const terminal of KEYPAD_TERMINALS) {
      assert.deepEqual(geometry.terminals[terminal], holeWorldPos(bb, leadMap[terminal]));
    }
    const body = {x: geometry.x + geometry.c * geometry.membrane.y,
      y: geometry.y + geometry.d * geometry.membrane.y};
    assert.ok(Math.abs(body.y - geometry.y) > 80, 'membrane remains visibly separate from its header');
    const hit = createHitTest(() => parts, () => [], () => []);
    assert.equal(hit.partAt(body.x, body.y), keypad.id, 'the visible membrane is a drag target');
    const bounds = partBounds(rendered);
    assert.ok(body.x > bounds.minX && body.x < bounds.maxX && body.y > bounds.minY && body.y < bounds.maxY);
  }
  c.unseatPart(keypad.id);
  keypad.rotation = 90;
  keypad.flipped = true;
  const free = keypadCarrierGeometry(keypad);
  assert.ok(Math.abs(free.terminals.r0.x - free.terminals.c3.x) < 1e-9);
  assert.equal(Math.round(free.terminals.r0.y - free.terminals.c3.y), 98,
    'free rotated/mirrored header retains pin order and seven pitches of span');
});

test('saved keypad seats refuse missing, renamed and non-header lead maps', () => {
  const c = new Circuit(5);
  const bb = c.addPart('breadboard', {}, 500, 300);
  const keypad = c.addPart('keypad_4x4', {}, 100, 100);
  c.setCarrier(keypad.id, KEYPAD_CARRIER);
  const valid = computeLeadMap(carrierFootprintForPart(keypad), 'a10');
  c.seatPart(keypad.id, bb.id, valid);
  const missing = {...valid}; delete missing.c3;
  const renamed = {...missing, c4: valid.c3};
  const crossed = {...valid, c3: 'f17'};
  const gapped = {...valid, c3: 'a18'};
  for (const leadMap of [missing, renamed, crossed, gapped]) {
    assert.equal(c.canSeat(bb.id, keypad.id, leadMap), false);
    const json = c.toJSON();
    json.parts.find(part => part.id === keypad.id).seat.leadMap = leadMap;
    const loaded = Circuit.fromJSON(json);
    assert.equal(loaded.parts.find(part => part.id === keypad.id).seat, undefined);
  }
  const svg = carrierAssemblySvg(keypad);
  assert.match(svg, /data-membrane-keypad="true"/);
  assert.equal([...svg.matchAll(/data-ribbon-lead="/g)].length, 8);
  assert.match(svg, /connect each named ribbon lead individually/);
  assert.doesNotMatch(svg, /null mm|undefined mm/);
  const row = generateBom([keypad]).find(line => line.kind === KEYPAD_CARRIER);
  assert.equal(row.carrier.inputPitchMm, null);
  assert.match(bomToCsv([row]), /"Membrane keypad, eight individual leads","","2\.54"/);
});
