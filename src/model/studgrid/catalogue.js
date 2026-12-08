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
  usb_supply:      { code: 'USB', len: 3, cat: 'power',  terms: ['pos', 'neg'] },
  vsource:         { code: 'B',  len: 3, cat: 'power',   terms: ['pos', 'neg'] },
};

/** Three-terminal modules. */
const THREE_LEAD = {
  npn:          { code: 'QN', cat: 'semi', ...chevron('collector', 'base', 'emitter') },
  pnp:          { code: 'QP', cat: 'semi', ...chevron('emitter', 'base', 'collector') },
  nmos:         { code: 'FN', cat: 'semi', ...chevron('drain', 'gate', 'source') },
  pmos:         { code: 'FP', cat: 'semi', ...chevron('source', 'gate', 'drain') },
  potentiometer: { code: 'RV', cat: 'control', ...line(3, 'a', 'b', 'wiper') },
  slide_switch:  { code: 'SS', cat: 'control', ...line(3, 'a', 'b', 'com') },
};

/** Multi-terminal blocks with hand-placed studs. */
const BLOCKS = {
  relay: {
    code: 'K', cat: 'control',
    snaps: [[0, 0, 'coil_a'], [0, 2, 'coil_b'], [1, 0, 'com'], [1, 1, 'nc'], [1, 2, 'no']],
    body: [[0, 1]], squares: [],
  },
  rgb_led: {
    code: 'RGB', cat: 'light',
    snaps: [[0, 0, 'r_anode'], [1, 0, 'g_anode'], [0, 1, 'b_anode'], [1, 1, 'cathode']],
    body: [], squares: [],
  },
  transformer: {
    code: 'T', cat: 'passive',
    snaps: [[0, 0, 'p1'], [0, 2, 'p2'], [1, 0, 's1'], [1, 2, 's2']],
    body: [[0, 1], [1, 1]], squares: [],
  },
};

/**
 * Supplies a builder can actually buy. AA packs and the 9 V block are
 * batteries; 5 V is a USB supply module (power bank or charger). Ruling
 * 2026-12-08: an exact match is used as is; any other voltage gets the
 * NEAREST pack, and the change is reported, never silent.
 */
export const BATTERY_PACKS = Object.freeze([
  { volts: 1.5, cells: 1, cell: 'AA', name: '1×AA' },
  { volts: 3, cells: 2, cell: 'AA', name: '2×AA' },
  { volts: 4.5, cells: 3, cell: 'AA', name: '3×AA' },
  { volts: 6, cells: 4, cell: 'AA', name: '4×AA' },
  { volts: 9, cells: 1, cell: '9V', name: '9 V block' },
]);
export const USB_SUPPLY_VOLTS = 5;
export const packFor = (volts) => BATTERY_PACKS.find(p => Math.abs(p.volts - Number(volts)) < 1e-9) ?? null;

/**
 * The real supply for a wanted voltage.
 * @param {number} volts
 * @returns {{volts:number, requested:number, kind:'battery'|'usb_supply', name:string, exact:boolean}}
 */
export function realSupplyFor(volts) {
  const v = Number(volts);
  const pack = packFor(v);
  if (pack) return { volts: pack.volts, requested: v, kind: 'battery', name: pack.name, exact: true };
  if (Math.abs(v - USB_SUPPLY_VOLTS) < 1e-9) return { volts: USB_SUPPLY_VOLTS, requested: v, kind: 'usb_supply', name: 'USB 5 V', exact: true };
  // nearest pack; a tie goes to the lower voltage (the gentler mistake)
  let best = BATTERY_PACKS[0];
  for (const p of BATTERY_PACKS) if (Math.abs(p.volts - v) < Math.abs(best.volts - v) - 1e-9) best = p;
  return { volts: best.volts, requested: v, kind: 'battery', name: best.name, exact: false };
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

/**
 * Kinds that are never offered as a plate module, even where a footprint
 * would allow a carrier: boards and big digital parts belong on a breadboard.
 */
const CARRIER_MAX_PINS = 16;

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

/**
 * An IC carrier shaped like the chip seen from above: pin 1 at the top-left,
 * pins 1..N/2 down the left column (x = 0) and N/2+1..N up the right
 * (x = 2). The plastic is a U: it joins the two columns only across the top,
 * where the chip's notch is (point (1, 0)). The middle column below the notch
 * is OPEN, so wires can run between the pin rows and cross the chip.
 *
 * Two shapes were tried first and measured worse. A ring carrier with a
 * plastic centre meant no wire could ever cross the chip, and joining the
 * 555's pins 2 and 6 cost a jumper lead. A solid two-column carrier left each
 * middle pin one free direction, and the 555 bench needed two jumpers.
 */
export function carrierFor(pins) {
  const n = pins.length;
  const half = Math.ceil(n / 2);
  const snaps = pins.map((t, i) => (i < half ? [0, i, t] : [2, n - 1 - i, t]));
  return { snaps, body: [[1, 0]], squares: [], w: 3, h: half };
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
  const pins = dipPinOrder(FOOTPRINTS[k]);
  if (pins) {
    if (pins.length > CARRIER_MAX_PINS) {
      return { reason: `${pins.length}-pin part: too big for a plate carrier, keep it on a breadboard` };
    }
    const id = `dip:${k}`;
    if (!modules.has(id)) addModule(id, { code: 'U', cat: 'ic', kind: k, ...carrierFor(pins) });
    return modules.get(id);
  }
  return { reason: 'no plate module for this part yet' };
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

/**
 * A BRIDGE wire: studs at its two ends only; the points between are body, so
 * it passes one level above whatever lies there, other nets included, the way
 * a part body does. This is how one net crosses another without a flying
 * jumper lead. (A bus wire, `wireModule`, has a stud at every point and can be
 * tapped anywhere, but cannot cross anything.)
 * @param {number} studs  span in points, 3..WIRE_MAX_STUDS
 */
export function bridgeModule(studs) {
  const id = `bridge${studs}`;
  if (!modules.has(id)) {
    const body = [];
    for (let i = 1; i < studs - 1; i++) body.push([i, 0]);
    addModule(id, { code: `BW${studs}`, cat: 'wire', kind: 'wire', bridge: true,
      snaps: [[0, 0, 'w'], [studs - 1, 0, 'w']], body, squares: [] });
  }
  return modules.get(id);
}

/** A module by its id (`resistor`, `dip:lm386`, `wire4`, `bridge3`, ...). */
export function moduleById(id) {
  if (modules.has(id)) return modules.get(id);
  const wire = /^wire(\d)$/.exec(id);
  if (wire) return wireModule(Number(wire[1]));
  const bridge = /^bridge(\d)$/.exec(id);
  if (bridge) return bridgeModule(Number(bridge[1]));
  if (id.startsWith('dip:')) {
    const m = moduleForKind(id.slice(4));
    return m.reason ? null : m;
  }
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
