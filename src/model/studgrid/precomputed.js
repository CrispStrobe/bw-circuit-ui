/**
 * Precomputed plates — gallery examples show their plate instantly.
 *
 * A conversion of a 40-module circuit takes up to ~27 s. The example benches
 * never change between releases, so `scripts/studgrid-precompute.mjs` converts
 * them all ahead of time and the host serves the results; the Plate view asks
 * the host first (`getPrecomputedPlate(key)`) and runs the live worker only on
 * a miss: a circuit the user built, or any edit that changes what the
 * converter reads.
 *
 * THE KEY is a hash of exactly what the converter consumes, in the order it
 * consumes it (part and net order decide net numbering and tie-breaks, so they
 * are NOT sorted away): the plain parts `client.js` posts to the worker, each
 * net's terminals (not the net's id, a name the layout never reads), the
 * options, STUDGRID_LIMITS, and STUDGRID_CONVERTER_VERSION. Part ids ARE in
 * it: every part piece carries its component id.
 *
 * THE BUMP RULE: raise STUDGRID_CONVERTER_VERSION in the same commit as any
 * change that can change a conversion's output for the same input — layout
 * costs, search, routing, the catalogue (module shapes, codes, supplies),
 * extraction rules, refusal rules, footprints the catalogue reads — and then
 * regenerate the precomputed plates. `test/studgrid-precomputed.test.js` pins
 * a fingerprint of a few reference conversions next to the version and fails
 * when the output changes but the version did not.
 *
 * A hit is never trusted blindly: the netlist is extracted again (cheap) and
 * the stored layout must pass verifyLayout against it, exactly like a plate
 * the user stored with the circuit. A stale or foreign entry is a miss.
 *
 * @module
 */

import { extractStudNetlist } from './extract.js';
import { verifyLayout } from './verify.js';
import { STUDGRID_LIMITS, STUDGRID_NAME, billOfMaterials } from './index.js';

/** Bump on every change to conversion output (see the bump rule above). */
export const STUDGRID_CONVERTER_VERSION = 1;

/** What the conversion reads from a part, as plain data (also what the worker gets). */
export const plainPart = (p) => ({
  id: p.id, kind: p.kind, params: p.params ?? {}, label: p.label, declName: p.declName,
  terminals: p.terminals ? [...p.terminals] : [],
});
export const plainNet = (n) => ({ id: n.id, terminals: n.terminals.map(t => ({ part: t.part, terminal: t.terminal })) });

/** The converter's input for a designer circuit: what the Plate view converts. */
export function plateInput(circuit) {
  return { parts: circuit.parts ?? [], nets: circuit.resolvedNets ?? [], opts: { vcc: circuit.vcc } };
}

/** JSON with object keys sorted (arrays keep their order); undefined dropped. */
export function stableStringify(v) {
  if (v === null || typeof v !== 'object') {
    const s = JSON.stringify(v);
    return s === undefined ? 'null' : s;
  }
  if (Array.isArray(v)) return `[${v.map(x => (x === undefined ? 'null' : stableStringify(x))).join(',')}]`;
  const keys = Object.keys(v).filter(k => v[k] !== undefined && typeof v[k] !== 'function').sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
}

/** 64-bit string hash (two 32-bit lanes, cyrb53-style mixing) as 16 hex digits. Sync, no crypto. */
export function hash64(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/**
 * The cache key of a conversion: `sg<version>-<hash>`. File-name safe.
 * @param {Array} parts  circuit parts (or plain parts)
 * @param {Array} nets   the engine's resolved nets
 * @param {object} [opts] convertToStudGrid options
 */
export function plateCacheKey(parts, nets, opts = {}) {
  const canonical = stableStringify({
    v: STUDGRID_CONVERTER_VERSION,
    limits: { ...STUDGRID_LIMITS, ...(opts.limits ?? {}) },
    opts,
    parts: parts.map(plainPart),
    // Net ids are names only: they reach the netlist's name table, never a
    // layout, and a re-extracted netlist carries the current ones. Leaving
    // them out keeps a hit when a host renumbers wires.
    nets: nets.map(n => plainNet(n).terminals),
  });
  return `sg${STUDGRID_CONVERTER_VERSION}-${hash64(canonical)}`;
}

/** A layout without derived per-piece fields (edit.js adds `key`, `geom`, `cover`). */
function compactLayout(layout) {
  return { ...layout, pieces: layout.pieces.map(({ key, geom, cover, ...pc }) => pc) };
}

/**
 * The stored form of a conversion result: what the precompute script writes
 * and the host serves. Refusals are stored too, so the view says so instantly.
 * @param {string} key  plateCacheKey of the input
 * @param {object} result  convertToStudGrid's result
 * @param {object} [metrics]  anything worth keeping (time, piece counts)
 */
export function packPlate(key, result, metrics = {}) {
  const entry = {
    key, converterVersion: STUDGRID_CONVERTER_VERSION,
    ok: !!result.ok, stage: result.stage, reasons: result.reasons ?? [],
    metrics,
  };
  if (result.ok) { entry.layout = compactLayout(result.layout); entry.bom = result.bom; }
  return entry;
}

/**
 * A stored entry as a convertToStudGrid result for THIS input, or null when it
 * must not be used (another key, an older converter, a layout that no longer
 * verifies against the freshly extracted netlist).
 * @param {object|null} entry  from the host
 * @param {string} key  plateCacheKey of the input
 * @param {{parts: Array, nets: Array, opts?: object}} input
 */
export function adoptPrecomputed(entry, key, { parts, nets, opts = {} }) {
  if (!entry || typeof entry !== 'object') return null;
  if (entry.key !== key || entry.converterVersion !== STUDGRID_CONVERTER_VERSION) return null;
  const netlist = extractStudNetlist(parts.map(plainPart), nets.map(plainNet), opts);
  if (!entry.ok) {
    if (typeof entry.stage !== 'string') return null;
    return { ok: false, stage: entry.stage, reasons: entry.reasons ?? [], netlist, precomputed: true };
  }
  if (!entry.layout?.pieces || !netlist.convertible) return null;
  const verification = verifyLayout(entry.layout, netlist);
  if (!verification.ok) return null;
  return {
    ok: true, stage: 'done', reasons: [],
    netlist, layout: entry.layout, verification,
    bom: entry.bom ?? billOfMaterials(entry.layout),
    system: STUDGRID_NAME,
    precomputed: true,
  };
}
