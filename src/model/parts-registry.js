/**
 * Parts registry — consumes bw-parts sidecar JSON for terminal positions.
 *
 * bw-parts owns the drawing and terminal geometry; bw-circuit-ui owns
 * the electrical meaning. This module bridges them: it reads sidecar
 * JSON and provides terminal names + positions for each part kind.
 *
 * In dev: reads from ../../bw-parts/parts/<kind>.json (sibling checkout).
 * In production: reads from vendored assets (bw-bundle copies them).
 *
 * @module
 */

/**
 * @typedef {object} PartSidecar
 * @property {string} kind
 * @property {number} w — width in the SVG's coordinate space
 * @property {number} h — height
 * @property {Array<{name: string, x: number, y: number}>} terminals
 *   ORDER IS LOAD-BEARING. A sidecar is consulted before circuit.js's own
 *   terminalsForKind case, so this array's order becomes the order of
 *   `part.terminals`, and downstream contracts assert it — bw-board's E/G
 *   cards are specified as outp/outn/inp/inn and a test holds that through
 *   Circuit.fromJSON. Authoring a sidecar in reading order instead broke it
 *   on 2026-09-14, correctly by the author's lights, because nothing here
 *   said so. Reorder only with the consuming contract in hand.
 * @property {*} variants
 */

import { atmegaDip28 } from './atmega328p-dip.js';

/** @type {Map<string, PartSidecar>} */
const _cache = new Map();

/**
 * Register a sidecar (for use in tests or when bulk-loading).
 * @param {PartSidecar} sidecar
 */
export function registerSidecar(sidecar) {
  _cache.set(sidecar.kind, sidecar);
}

/**
 * Slug aliases: palette name → sidecar slug.
 * These resolve the 6 known mismatches where our palette uses a
 * different slug than bw-parts' sidecar filename.
 */
const SLUG_ALIASES = {
  shift_register: '74hc595',
  motor_encoder: 'dc_motor_encoder',
  pir_sensor: 'pir',
  tilt_sensor: 'tilt_switch',
  dip_switch: 'dip_switch_spst',
  keypad: 'keypad_4x4',
  breadboard: 'breadboard_full',
  meter: 'multimeter',
};

/**
 * Resolve a palette slug to its sidecar/art slug (for art lookups).
 * Returns the alias target if one exists, otherwise the original kind.
 * @param {string} kind
 * @returns {string}
 */
export function resolveArtSlug(kind) {
  return SLUG_ALIASES[kind] || (!_cache.has(kind) && _cache.has(hcTwin(kind)) ? hcTwin(kind) : kind);
}

/**
 * A 74HCT chip has its 74HC twin's package and pinout (TTL input thresholds
 * are the only difference), and bw-board registers e.g. 74hct245 as the
 * 74hc245 device. Without its own sidecar the HCT kind borrows the twin's,
 * relabelled, so it is drawn and seated instead of floating as a box.
 * @param {string} kind
 * @returns {string | null}
 */
function hcTwin(kind) {
  return /^74hct\d/.test(kind) ? kind.replace(/^74hct/, '74hc') : null;
}

const _hct = new Map();
function hctSidecar(kind) {
  const twin = _cache.get(hcTwin(kind));
  if (!twin) return null;
  if (_hct.get(kind)?.twin === twin) return _hct.get(kind).sidecar;
  const sidecar = { ...twin, kind };
  if (twin.dip?.label) sidecar.dip = { ...twin.dip, label: twin.dip.label.replace(/^74HC/i, '74HCT') };
  _hct.set(kind, { twin, sidecar });
  return sidecar;
}

/**
 * Get the sidecar for a kind, or null if not registered.
 * Resolves slug aliases so palette names find their sidecars.
 * @param {string} kind
 * @returns {PartSidecar | null}
 */
export function getSidecar(kind) {
  return _cache.get(kind) || _cache.get(SLUG_ALIASES[kind]) || (hcTwin(kind) && hctSidecar(kind)) || null;
}

/** The generic MCU kind also carries a selected device identity. */
export function getMcuSidecar(device) {
  const key = String(device || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const atmega = atmegaDip28(key);
  if (atmega) return getSidecar(key) || atmega;
  // The simulator exposes the ESP8266 GPIOs through a pin interface.
  // It is not the STC PDIP-40 fallback or a particular product's breakout.
  if (key === 'esp8266') return getSidecar(key) || esp8266Interface;
  if (key === 'stm32g030') return getSidecar(key) || stm32g030Interface;
  return getSidecar(key) || getSidecar('mcu');
}

const esp8266Interface = {
  kind: 'esp8266',
  w: 100,
  h: 38,
  dip: { label: 'ESP8266', subtitle: 'GPIO interface' },
  terminals: ['VCC', 'gp0', 'gp1', 'gp2', 'gp3', 'gp4', 'GND', 'gp5', 'gp12', 'gp13', 'gp14', 'gp15']
    .map((name, pin) => ({ name, x: 15 + pin % 6 * 14, y: pin < 6 ? 0 : 38 })),
};

// Logical pins exposed by the STM32G030 Circuit firmware benches.
const stm32g030Interface = {
  kind: 'stm32g030',
  w: 122,
  h: 38,
  dip: { label: 'STM32G030', subtitle: 'GPIO interface' },
  terminals: ['vcc', 'vcc2', 'pa0', 'pa1', 'pa2', 'pa3',
    'gnd', 'pa4', 'pa5', 'pa6', 'pa7', 'pa9']
    .map((name, pin) => ({ name, x: 16 + pin % 6 * 18, y: pin < 6 ? 0 : 38 })),
};

/**
 * Get terminal names from the sidecar.
 * @param {string} kind
 * @returns {string[] | null}
 */
export function sidecarTerminals(kind) {
  // Do NOT resolve slug aliases for terminals — shift_register has
  // friendly names (data/clock/latch) that differ from 74hc595's DIP
  // names (ser/srclk/rclk). The alias is for art/dimensions only.
  const sc = _cache.get(kind);
  if (!sc) return null;
  return sc.terminals.map(t => t.name);
}

/**
 * Get terminal positions (relative to part origin) from the sidecar.
 * @param {string} kind
 * @returns {Record<string, {x: number, y: number}> | null}
 */
export function sidecarTerminalPositions(kind) {
  const sc = _cache.get(kind);
  if (!sc) return null;
  const pos = {};
  for (const t of sc.terminals) {
    pos[t.name] = { x: t.x, y: t.y };
    // An alias is a second name bw-board accepts for the SAME metal, not a
    // second pin: it shares its twin's coordinates exactly.
    if (Array.isArray(t.aliases)) {
      for (const a of t.aliases) pos[a] = { x: t.x, y: t.y };
    }
  }
  return pos;
}

/**
 * Sidecar terminal positions expressed relative to the BODY CENTRE.
 *
 * Sidecar coordinates have their origin at the top-left of the viewBox; the
 * canvas places a part by its anchor, which is the centre of the body. This
 * is that one conversion, in one place, so a renderer never has to retype a
 * part's geometry — a second copy is right until the art moves.
 *
 * Returns null when the kind has no sidecar, so a caller can fall back
 * rather than silently placing every terminal at the origin.
 *
 * @param {string} kind
 * @returns {Record<string, {dx: number, dy: number}> | null}
 */
export function sidecarCenterOffsets(kind) {
  const sc = _cache.get(kind);
  if (!sc) return null;
  const positions = sidecarTerminalPositions(kind);
  if (!positions) return null;
  const out = {};
  for (const [name, p] of Object.entries(positions)) {
    out[name] = { dx: p.x - sc.w / 2, dy: p.y - sc.h / 2 };
  }
  return out;
}

/**
 * Alias → physical-twin pairs declared by a kind's sidecar.
 *
 * bw-board registers some devices under two namespaces over one set of
 * legs (74hc595's ser/data, stc15_mcu's P3.0/p3.0). The sidecar marks the
 * second spelling on the pin it belongs to; this is the flat view of that,
 * for callers that hold a name→position map and need the extra keys.
 *
 * They deliberately do NOT go into `footprint.leads`: BreadboardModel's
 * occupy() rejects "hole used twice by this part", so a leads map with
 * aliases in it makes the chip refuse to seat at all.
 *
 * @param {string} kind
 * @returns {Array<[string, string]>} [alias, twin] pairs
 */
export function terminalAliasPairs(kind) {
  const sc = _cache.get(kind);
  if (!sc?.terminals) return [];
  const pairs = [];
  for (const t of sc.terminals) {
    for (const a of (t.aliases || [])) pairs.push([a, t.name]);
  }
  return pairs;
}

/**
 * List all registered kinds.
 * @returns {string[]}
 */
export function registeredKinds() {
  return [..._cache.keys()];
}

/**
 * Bulk-register all sidecars from an array of JSON objects.
 * @param {PartSidecar[]} sidecars
 */
export function registerAll(sidecars) {
  for (const sc of sidecars) registerSidecar(sc);
}

/**
 * Report which kinds have sidecar art and which fall back to inline SVG.
 * @param {string[]} paletteKinds — all kinds the palette offers
 * @returns {{ withArt: string[], fallback: string[] }}
 */
export function artCoverage(paletteKinds) {
  const withArt = [];
  const fallback = [];
  for (const kind of paletteKinds) {
    if (_cache.has(kind) || _cache.has(SLUG_ALIASES[kind])) withArt.push(kind);
    else fallback.push(kind);
  }
  return { withArt, fallback };
}
