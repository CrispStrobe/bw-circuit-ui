/**
 * Stud Grid module catalogue — the snap-together pieces a circuit converts to.
 *
 * "Stud Grid" is a WORKING NAME, kept in one constant so the product name can
 * change in one place. The system is generic press-stud electronics: a base
 * plate with a square grid of studs, modules that carry a snap at each
 * terminal, and modules that stack on each other's snaps. The mechanism is
 * long off-patent. Other kits' names, part numbering and artwork are
 * trademarks and copyrighted trade dress, so nothing here copies them. Our
 * shapes, codes and faces are our own.
 *
 * Geometry is in GRID UNITS (one unit = one stud pitch). A module is
 *
 *   snaps:   [[dx, dy, terminal], ...]   studs it lands on, each a terminal
 *   body:    [[dx, dy], ...]             grid points its body covers WITHOUT a
 *                                        snap (the middle of a 3-long part)
 *   squares: [[sx, sy], ...]             unit squares a diagonal edge crosses,
 *                                        named by their lower-left point
 *
 * Several snaps may share one terminal (an N-long wire has a stud at every
 * point it covers, and all of them are the same conductor).
 *
 * @module
 */

import { FOOTPRINTS } from '../footprints.js';

export const STUDGRID_NAME = 'Stud Grid';

/** Longest rigid wire, in studs. Wires come as 2..7 studs. */
export const WIRE_MAX_STUDS = 7;

const line = (n, a, b, mid = null) => {
  // n studs in a row; terminal `a` at the first, `b` at the last, `mid` (if
  // given) at the middle; any other point is body.
  const snaps = [[0, 0, a], [n - 1, 0, b]];
  const body = [];
  for (let i = 1; i < n - 1; i++) {
    if (mid && i === (n - 1) / 2) snaps.push([i, 0, mid]);
    else body.push([i, 0]);
  }
  return { snaps, body, squares: [] };
};

// A three-terminal "chevron": two outer studs on one column and the control
// stud one column over, like the transistor symbol it carries. The diagonal
// edges cross the two unit squares beside the middle point.
const chevron = (top, mid, bottom) => ({
  snaps: [[0, 0, top], [1, 1, mid], [0, 2, bottom]],
  body: [[0, 1]],
  squares: [[0, 0], [0, 1]],
});

// A right-triangle plate two points wide and two high: the control stud at
// the square corner, the two ends of a track one pitch away along each edge.
// No point is covered without a stud; the long edge cuts the one square.
const corner = (control, a, b) => ({
  snaps: [[0, 0, control], [1, 0, a], [0, 1, b]],
  body: [],
  squares: [[0, 0]],
});

/**
 * Two-terminal modules. `len` is the length in studs, `cat` drives the
 * preview colour, `code` is OUR part code (deliberately not any other kit's).
 */
const TWO_LEAD = {
  resistor:        { code: 'R',  len: 2, cat: 'passive', terms: ['a', 'b'] },
  capacitor:       { code: 'C',  len: 2, cat: 'passive', terms: ['a', 'b'] },
  polarized_cap:   { code: 'CE', len: 2, cat: 'passive', terms: ['pos', 'neg'] },
  tuning_cap:      { code: 'CV', len: 2, cat: 'passive', terms: ['a', 'b'] },
  inductor:        { code: 'L',  len: 2, cat: 'passive', terms: ['a', 'b'] },
  diode:           { code: 'D',  len: 2, cat: 'semi',    terms: ['anode', 'cathode'] },
  zener:           { code: 'DZ', len: 2, cat: 'semi',    terms: ['anode', 'cathode'] },
  led:             { code: 'LED', len: 2, cat: 'light',  terms: ['anode', 'cathode'] },
  ir_transmitter:  { code: 'IR', len: 2, cat: 'light',   terms: ['anode', 'cathode'] },
  photodiode:      { code: 'PD', len: 2, cat: 'sensor',  terms: ['anode', 'cathode'] },
  phototransistor: { code: 'PT', len: 2, cat: 'sensor',  terms: ['collector', 'emitter'] },
  ldr:             { code: 'LDR', len: 2, cat: 'sensor', terms: ['a', 'b'] },
  ntc:             { code: 'NTC', len: 2, cat: 'sensor', terms: ['a', 'b'] },
  ptc_sensor:      { code: 'PTC', len: 2, cat: 'sensor', terms: ['a', 'b'] },
  button:          { code: 'SB', len: 2, cat: 'control', terms: ['a', 'b'] },
  switch:          { code: 'SW', len: 2, cat: 'control', terms: ['a', 'b'] },
  reed_switch:     { code: 'SR', len: 2, cat: 'control', terms: ['a', 'b'] },
  tilt_sensor:     { code: 'ST', len: 2, cat: 'control', terms: ['a', 'b'] },
  light_bulb:      { code: 'LP', len: 2, cat: 'light',   terms: ['a', 'b'] },
  piezo:           { code: 'PZ', len: 2, cat: 'sound',   terms: ['a', 'b'] },
  earphone:        { code: 'EP', len: 2, cat: 'sound',   terms: ['a', 'b'] },
  buzzer:          { code: 'BZ', len: 3, cat: 'sound',   terms: ['a', 'b'] },
  speaker:         { code: 'SP', len: 3, cat: 'sound',   terms: ['a', 'b'] },
  dc_motor:        { code: 'M',  len: 3, cat: 'motion',  terms: ['a', 'b'] },
  solar_cell:      { code: 'SC', len: 3, cat: 'power',   terms: ['pos', 'neg'] },
  analog_meter:    { code: 'MT', len: 3, cat: 'meter',   terms: ['a', 'b'] },
  voltmeter:       { code: 'MV', len: 3, cat: 'meter',   terms: ['a', 'b'] },
  ammeter:         { code: 'MA', len: 3, cat: 'meter',   terms: ['a', 'b'] },
  battery:         { code: 'B',  len: 3, cat: 'power',   terms: ['pos', 'neg'] },
  vsource:         { code: 'B',  len: 3, cat: 'power',   terms: ['pos', 'neg'] },
};

/** Three-terminal modules. */
const THREE_LEAD = {
  npn:          { code: 'QN', cat: 'semi', ...chevron('collector', 'base', 'emitter') },
  pnp:          { code: 'QP', cat: 'semi', ...chevron('emitter', 'base', 'collector') },
  nmos:         { code: 'FN', cat: 'semi', ...chevron('drain', 'gate', 'source') },
  pmos:         { code: 'FP', cat: 'semi', ...chevron('source', 'gate', 'drain') },
  // The slider pot is a triangle, not a bar: wiper at the square corner, the
  // track across the long edge between the two ends.
  potentiometer: { code: 'RV', cat: 'control', ...corner('wiper', 'a', 'b') },
  slide_switch:  { code: 'SS', cat: 'control', ...line(3, 'a', 'b', 'com') },
};

/** Multi-terminal blocks with hand-placed studs. */
const BLOCKS = {
  // A square plate, 3 × 3: the coil's two studs down the left edge, the
  // switch's common, rest (nc) and work (no) contacts down the right edge.
  relay: {
    code: 'K', cat: 'control',
    snaps: [[0, 0, 'coil_a'], [0, 2, 'coil_b'], [2, 0, 'com'], [2, 1, 'nc'], [2, 2, 'no']],
    body: [[1, 0], [0, 1], [1, 1], [1, 2]], squares: [],
  },
  rgb_led: {
    code: 'RGB', cat: 'light',
    snaps: [[0, 0, 'r_anode'], [1, 0, 'g_anode'], [0, 1, 'b_anode'], [1, 1, 'cathode']],
    body: [], squares: [],
  },
  // Battery holders as the kit's are built: a flat plate with both studs on
  // one edge and the cells lying behind that edge, parallel to it. 2×AA is
  // 3 points wide and 2 deep; 3×AA is square, 3 × 3.
  holder_2aa: {
    code: 'AA2', cat: 'power',
    snaps: [[0, 0, 'pos'], [2, 0, 'neg']],
    body: [[1, 0], [0, 1], [1, 1], [2, 1]], squares: [],
  },
  holder_3aa: {
    code: 'AA3', cat: 'power',
    snaps: [[0, 0, 'pos'], [2, 0, 'neg']],
    body: [[1, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]], squares: [],
  },
  // The wall plug's 5 V box is bigger than a battery holder: two columns.
  wall_plug: {
    code: 'WP', cat: 'power',
    snaps: [[0, 0, 'pos'], [0, 2, 'neg']],
    body: [[0, 1], [1, 0], [1, 1], [1, 2]], squares: [],
  },
  // Sound modules (melody and sound effects): behavioural models in the
  // engine, from public datasheets; our own pieces and codes. The melody
  // module is a 2 × 2 square (supply studs down one edge, OUT beside +);
  // the sound-effect module 3 × 2: supply and OUT along the front, the two
  // effect selects at the back corners.
  um66t: {
    code: 'MEL', cat: 'sound',
    snaps: [[0, 0, 'vdd'], [0, 1, 'gnd'], [1, 0, 'out']],
    body: [[1, 1]], squares: [],
  },
  kd9561: {
    code: 'SFX', cat: 'sound',
    snaps: [[0, 0, 'vdd'], [1, 0, 'out'], [2, 0, 'gnd'], [0, 1, 'sel1'], [2, 1, 'sel2']],
    body: [[1, 1]], squares: [],
  },
  transformer: {
    code: 'T', cat: 'passive',
    snaps: [[0, 0, 'p1'], [0, 2, 'p2'], [1, 0, 's1'], [1, 2, 's2']],
    body: [[0, 1], [1, 1]], squares: [],
  },
};

/**
 * Supplies the kit actually has (ruling 2026-12-08, second round): battery
 * holders for 2×AA (3 V) and 3×AA (4.5 V), several in series for more
 * (two 3×AA = 9 V), and the wall plug for 5 V. No 9 V block, no single cell,
 * no USB box. Batteries come first: a 5 V circuit runs on 3×AA (4.5 V), and
 * the wall plug only when asked for (`wallPlug`). The holders take alkaline
 * cells (1.5 V) or rechargeable NiMH cells (1.2 V), never mixed in one chain;
 * NiMH only where it is exact and alkaline is not (2.4 V, 3.6 V). Any other voltage runs on the nearest
 * holder combination, and the change is reported, never silent.
 */
export const HOLDERS = Object.freeze([
  { module: 'holder_3aa', volts: 4.5, cells: 3, name: '3×AA' },
  { module: 'holder_2aa', volts: 3, cells: 2, name: '2×AA' },
]);
export const WALL_PLUG_VOLTS = 5;
const MAX_HOLDERS = 3;
/** Cells the holders take; alkaline first, so it wins a tie. */
export const CELLS = Object.freeze([
  { id: 'alkaline', volts: 1.5, tag: '' },
  { id: 'nimh', volts: 1.2, tag: ' NiMH' },
]);

/** Every holder chain of 1..MAX_HOLDERS holders, biggest holders first. */
const CHAINS = (() => {
  const out = [];
  const grow = (chain, from) => {
    if (chain.length) out.push(chain);
    if (chain.length === MAX_HOLDERS) return;
    for (let i = from; i < HOLDERS.length; i++) grow([...chain, HOLDERS[i]], i);
  };
  grow([], 0);
  return out;
})();

/**
 * The real supply for a wanted voltage: the holder chain nearest to it (a tie
 * goes to the lower voltage, then to fewer holders); the wall plug for 5 V
 * only when `wallPlug` is set.
 * @param {number} volts
 * @param {{wallPlug?: boolean}} [opts]
 * @returns {{volts:number, requested:number, exact:boolean, name:string,
 *   packs: Array<{module:string, volts:number, name:string}>}}
 */
export function supplyPlan(volts, { wallPlug = false } = {}) {
  const v = Number(volts);
  if (wallPlug && Math.abs(v - WALL_PLUG_VOLTS) < 1e-9) {
    return { volts: v, requested: v, exact: true, name: 'wall plug 5 V',
      packs: [{ module: 'wall_plug', volts: WALL_PLUG_VOLTS, name: 'wall plug 5 V' }] };
  }
  // NiMH only where it is exact (2.4 V, 3.6 V…) and alkaline is not; every
  // other voltage takes the nearest alkaline chain (5 V -> 3×AA, the ruling).
  const nearest = (cell) => {
    let best = null;
    for (const chain of CHAINS) {
      const total = Math.round(chain.reduce((a, h) => a + h.cells * cell.volts, 0) * 1e6) / 1e6;
      const d = Math.abs(total - v);
      if (!best || d < best.d - 1e-9 || (Math.abs(d - best.d) < 1e-9 && (total < best.total - 1e-9
        || (Math.abs(total - best.total) < 1e-9 && chain.length < best.chain.length)))) {
        best = { chain, total, d, cell };
      }
    }
    return best;
  };
  const alkaline = nearest(CELLS[0]), nimh = nearest(CELLS[1]);
  const best = alkaline.d > 1e-9 && nimh.d < 1e-9 ? nimh : alkaline;
  const packs = best.chain.map(h => ({ module: h.module, volts: Math.round(h.cells * best.cell.volts * 1e6) / 1e6,
    name: h.name + best.cell.tag, cell: best.cell.id }));
  return {
    volts: best.total, requested: v, exact: best.d < 1e-9,
    name: packs.map(p => p.name).join(' + '), packs,
  };
}

/** Kinds that are drawing conventions, not pieces: their nets merge instead. */
export const VIRTUAL_KINDS = new Set(['vcc', 'gnd', 'earth']);

/**
 * Kinds that stay OFF the plate and clip on with a lead: bench instruments.
 * (A plate meter module exists, see `voltmeter`; these are the bench boxes.)
 */
export const EXTERNAL_KINDS = new Set(['oscilloscope', 'function_gen', 'logic_probe', 'field_probe']);

/** Kinds with no electrical terminals that the conversion can drop. */
export const IGNORED_KINDS = new Set(['breadboard', 'meter', 'light_path']);

const modules = new Map();

function addModule(id, def) {
  modules.set(id, Object.freeze({ id, ...def }));
}

for (const [kind, d] of Object.entries(TWO_LEAD)) {
  addModule(kind, { code: d.code, cat: d.cat, kind, ...line(d.len, d.terms[0], d.terms[1]) });
}
for (const [kind, d] of Object.entries(THREE_LEAD)) addModule(kind, { kind, ...d });
for (const [kind, d] of Object.entries(BLOCKS)) addModule(kind, { kind, ...d });

/** Kinds whose module is another kind's (aliases in the corpus). */
const ALIAS = {
  timer_555: '555',
  battery_aa: 'battery', battery_9v: 'battery', battery_coin: 'battery',
  potato_battery: 'battery', lemon_battery: 'battery',
};

/**
 * DIP pin order (pin 1..N) from a breadboard footprint that straddles the
 * gutter: row 5 left→right is pins 1..N/2, row 0 right→left is N/2+1..N.
 * Returns null when the footprint is not a two-row DIP.
 */
export function dipPinOrder(footprint) {
  if (!footprint || !footprint.leads) return null;
  const rows = { 0: [], 5: [] };
  for (const [term, { dRow, dCol }] of Object.entries(footprint.leads)) {
    if (dRow !== 0 && dRow !== 5) return null;
    rows[dRow].push([dCol, term]);
  }
  if (rows[0].length === 0 || rows[0].length !== rows[5].length) return null;
  rows[5].sort((a, b) => a[0] - b[0]);
  rows[0].sort((a, b) => b[0] - a[0]);
  return [...rows[5], ...rows[0]].map(([, t]) => t);
}

/** An IC's pins in chip order (pin 1 first), or null when it is not a DIP. */
export function icPins(kind) {
  return dipPinOrder(FOOTPRINTS[ALIAS[kind] ?? kind]);
}

/**
 * The module a part kind converts to, or `{reason}` when it has none.
 * @param {string} kind
 * @returns {object|{reason: string}}
 */
/** The kind the catalogue actually looks up for `kind` (e.g. timer_555 → 555). */
export const catalogueKind = (kind) => ALIAS[kind] ?? kind;

export function moduleForKind(kind) {
  const k = catalogueKind(kind);
  if (modules.has(k)) return modules.get(k);
  // The kit has no IC pieces (no 555, no LM386): a chip sits on a small
  // breadboard beside the plate, joined to it by snap-to-pin leads.
  const pins = dipPinOrder(FOOTPRINTS[k]);
  if (pins) return { reason: `${pins.length}-pin IC: no kit piece, it sits on a breadboard`, breadboard: true };
  return { reason: 'no plate module for this part yet' };
}

/**
 * The plate piece a parts-palette entry becomes on the Plate view, or null
 * (no kit piece: chips, single cells, supply posts, instruments). A DC source
 * becomes its battery holder when one holder makes that voltage.
 * @param {string} kind @param {object} [params]
 * @returns {{module: string, kind: string, params: object}|null}
 */
export function plateModuleFor(kind, params = {}) {
  if (kind === 'vcc' || kind === 'gnd') return null;
  if (kind === 'vsource' || kind === 'battery') {
    const v = Number(params.volts);
    if (params.wave && params.wave !== 'dc') return null;
    if (!Number.isFinite(v) || v < 2) return null;
    const plan = supplyPlan(v);
    if (plan.packs.length !== 1) return null;
    return { module: plan.packs[0].module, kind: 'battery', params: { volts: plan.packs[0].volts } };
  }
  const mod = moduleForKind(kind);
  if (!mod || mod.reason || mod.cat === 'power') return null;
  return { module: mod.id, kind: mod.kind ?? kind, params: { ...params } };
}

/** The wire module of `studs` length (2..7). */
export function wireModule(studs) {
  const id = `wire${studs}`;
  if (!modules.has(id)) {
    const snaps = [];
    for (let i = 0; i < studs; i++) snaps.push([i, 0, 'w']);
    addModule(id, { code: `W${studs}`, cat: 'wire', kind: 'wire', snaps, body: [], squares: [] });
  }
  return modules.get(id);
}

/** A module by its id (`resistor`, `wire4`, ...). */
export function moduleById(id) {
  if (modules.has(id)) return modules.get(id);
  const wire = /^wire(\d)$/.exec(id);
  if (wire) return wireModule(Number(wire[1]));
  return null;
}

/** Every module defined so far (the face list for the art work). */
export function allModules() {
  return [...modules.values()];
}

/** Rotate a grid offset by `rot` quarter turns (clockwise on screen). */
export function rotate(dx, dy, rot) {
  switch (((rot % 4) + 4) % 4) {
    case 0: return [dx, dy];
    case 1: return [-dy, dx];
    case 2: return [-dx, -dy];
    default: return [dy, -dx];
  }
}

/**
 * Absolute geometry of a module placed with its origin at (x, y) and `rot`
 * quarter turns: snaps, body points and diagonal squares.
 */
export function placedGeometry(mod, x, y, rot) {
  const snaps = mod.snaps.map(([dx, dy, t]) => {
    const [rx, ry] = rotate(dx, dy, rot);
    return { x: x + rx, y: y + ry, terminal: t };
  });
  const body = mod.body.map(([dx, dy]) => {
    const [rx, ry] = rotate(dx, dy, rot);
    return { x: x + rx, y: y + ry };
  });
  // A unit square named by its lower-left corner (sx, sy) has its centre at
  // (sx + .5, sy + .5); rotate the centre and rename the square.
  const squares = mod.squares.map(([sx, sy]) => {
    const [cx, cy] = rotate(sx + 0.5, sy + 0.5, rot);
    return { x: x + cx - 0.5, y: y + cy - 0.5 };
  });
  return { snaps, body, squares };
}
