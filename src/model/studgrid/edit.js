/**
 * Stud Grid piece moves — editing on the plate, the conservative way.
 *
 * The CIRCUIT stays the source of truth (docs/STUDGRID.md, "In the
 * designer"). On the plate a builder may move a piece to another point,
 * rotation or level; the move is accepted only if the re-verified plate has
 * EXACTLY the circuit's nets (verifyLayout: no open, no short, every rule).
 * Accepted moves are stored with the circuit as overrides and re-applied to
 * later conversions while they still verify. Adding or removing parts happens
 * in the editor.
 *
 * A piece is named by where the CONVERTER put it, so an override finds its
 * piece again in a fresh conversion of the same circuit: a part by its
 * component id, a wire by its module and original position (the conversion
 * is deterministic, so that is stable while the circuit does not change).
 *
 * @module
 */

import { verifyLayout } from './verify.js';
import { moduleById, placedGeometry } from './catalogue.js';

/** Piece types a builder may move on the plate. */
const MOVABLE = new Set(['part', 'wire']);

/** The stable name of a piece in a fresh conversion, or null when it cannot move. */
export function pieceKey(pc) {
  if (!MOVABLE.has(pc.type)) return null;
  if (pc.type === 'part') return `part:${pc.part}`;
  return `wire:${pc.module}@${pc.x},${pc.y},${pc.rot},${pc.level}`;
}

/** Same layout with fresh spacers for its (moved) pieces. */
function withSpacers(layout, verification) {
  return { ...layout, spacers: verification.spacerPoints ?? layout.spacers };
}

/**
 * Plain words for a verifier error, naming the connection that would break.
 * @param {string} err  one verifyLayout error
 */
export function explainMoveError(err) {
  // The holders the converter added for supply posts have no circuit name.
  err = String(err).replace(/\bsupply_[\w]+\.(pos|neg)\b/g, (_, t) => (t === 'pos' ? 'supply+' : 'supply−'));
  let m = /^open: (\S+) and (\S+) should both be net/.exec(err);
  if (m) return `${m[1]} would lose its connection to ${m[2]}`;
  m = /^short: (\S+) \(net [^)]*\) and (\S+) \(net/.exec(err);
  if (m) return `${m[1]} and ${m[2]} would be shorted together`;
  m = /^(\S+) is not on the plate/.exec(err);
  if (m) return `${m[1]} would come off the plate`;
  if (/leaves the plate/.test(err)) return 'the piece would hang off the plate';
  if (/claimed by/.test(err)) return 'another piece is already there';
  if (/stands on the body/.test(err)) return 'a stud would stand on a part\'s plastic';
  if (/lies along/.test(err)) return 'it would lie along a part and hide it';
  return err;
}

/**
 * Move one piece and judge the result.
 * @param {{w:number,h:number,levels:number,pieces:Array,spacers?:Array}} layout
 * @param {object} netlist  the conversion's netlist
 * @param {number} index    index into layout.pieces
 * @param {{x:number,y:number,rot:number,level:number}} to
 * @returns {{ok: true, layout: object} | {ok: false, reason: string, errors: string[]}}
 */
export function movePiece(layout, netlist, index, to) {
  const pc = layout.pieces[index];
  if (!pc || !MOVABLE.has(pc.type)) return { ok: false, reason: 'this piece cannot be moved', errors: [] };
  const level = Math.round(to.level ?? pc.level ?? 1);
  // The top level is kept for jumper ends and clips (layout.js BUILD_LEVELS).
  if (level < 1 || level > layout.levels - 1) {
    return { ok: false, reason: `pieces sit on levels 1 to ${layout.levels - 1}`, errors: [] };
  }
  const moved = { ...pc, x: Math.round(to.x), y: Math.round(to.y), rot: ((Math.round(to.rot ?? pc.rot) % 4) + 4) % 4, level };
  const pieces = layout.pieces.slice();
  pieces[index] = moved;
  const next = { ...layout, pieces };
  const v = verifyLayout(next, netlist);
  if (!v.ok) {
    // Name a broken CONNECTION when there is one: that is what the builder
    // needs to hear, more than which cell is in the way.
    const first = v.errors.find(e => /^(open|short):/.test(e)) ?? v.errors[0];
    return { ok: false, reason: explainMoveError(first), errors: v.errors };
  }
  return { ok: true, layout: withSpacers(next, v) };
}

/**
 * Re-apply stored overrides to a fresh conversion, one at a time; each is
 * kept only if the plate still verifies with it. Pieces carry `key` (their
 * name in the fresh conversion) so a later move updates the same override.
 * @param {{layout: object, netlist: object}} result  a successful conversion
 * @param {Array<{key:string,x:number,y:number,rot:number,level:number}>} overrides
 * @returns {{layout: object, applied: Array, dropped: Array}}
 */
export function applyOverrides(result, overrides = []) {
  let layout = { ...result.layout, pieces: result.layout.pieces.map(pc => ({ ...pc, key: pieceKey(pc) })) };
  const applied = [], dropped = [];
  for (const o of overrides ?? []) {
    const i = layout.pieces.findIndex(pc => pc.key === o.key);
    if (i < 0) { dropped.push({ ...o, reason: 'piece no longer in the circuit' }); continue; }
    const r = movePiece(layout, result.netlist, i, o);
    if (r.ok) { layout = r.layout; applied.push(o); } else dropped.push({ ...o, reason: r.reason });
  }
  return { layout, applied, dropped };
}

/**
 * The override list after one accepted move of the piece named `key`: a
 * piece moved back to where the converter put it needs no override.
 * @param {Array} overrides
 * @param {string} key
 * @param {{x:number,y:number,rot:number,level:number}} to
 * @param {{x:number,y:number,rot:number,level:number}|null} original  where the converter put it
 */
export function updateOverrides(overrides, key, to, original) {
  const rest = (overrides ?? []).filter(o => o.key !== key);
  const same = original && original.x === to.x && original.y === to.y
    && original.rot === to.rot && (original.level ?? 1) === to.level;
  return same ? rest : [...rest, { key, x: to.x, y: to.y, rot: to.rot, level: to.level }];
}

/**
 * Give every bar and jumper lead the netlist net its conductor carries,
 * read from the part studs it touches (a plate built on the Plate view has
 * no converter nets on its bars). Pure: returns a new layout.
 * @param {{pieces: Array}} layout
 * @param {{modules: Array, externals?: Array}} netlist
 */
export function relabelNets(layout, netlist) {
  const parent = new Map();
  const find = (a) => { if (!parent.has(a)) parent.set(a, a); while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent.set(a, b); };
  const termNet = new Map();
  for (const m of netlist.modules ?? []) for (const [t, n] of Object.entries(m.terminals)) termNet.set(`${m.part}.${t.toLowerCase()}`, n);
  const label = new Map(); // point → net
  layout.pieces.forEach((pc) => {
    if (pc.type === 'jumper') { union(`${pc.ends[0].x},${pc.ends[0].y}`, `${pc.ends[1].x},${pc.ends[1].y}`); return; }
    if (pc.type === 'clip') return;
    const g = placedGeometry(moduleById(pc.module), pc.x, pc.y, pc.rot);
    if (pc.type === 'wire') { for (const s of g.snaps) union(`${g.snaps[0].x},${g.snaps[0].y}`, `${s.x},${s.y}`); return; }
    for (const s of g.snaps) {
      const n = termNet.get(`${pc.part}.${String(s.terminal).toLowerCase()}`);
      if (n != null) label.set(`${s.x},${s.y}`, n);
    }
  });
  const rootNet = new Map();
  for (const [pt, n] of label) rootNet.set(find(pt), n);
  const netAt = (x, y) => rootNet.get(find(`${x},${y}`));
  return {
    ...layout,
    pieces: layout.pieces.map(pc => {
      if (pc.type === 'wire') { const n = netAt(pc.x, pc.y); return n == null ? pc : { ...pc, net: n, nets: { w: n } }; }
      if (pc.type === 'jumper') { const n = netAt(pc.ends[0].x, pc.ends[0].y); return n == null ? pc : { ...pc, net: n }; }
      return pc;
    }),
  };
}

/**
 * A plate stored with the circuit (built on the Plate view), if it still has
 * exactly the circuit's nets; null otherwise (the converter's plate is shown
 * then, and the view says why).
 * @returns {{layout: object}|{layout: null, reason: string}}
 */
export function adoptPlate(plate, netlist) {
  if (!plate?.pieces) return { layout: null, reason: 'no stored plate' };
  const v = verifyLayout(plate, netlist);
  if (!v.ok) return { layout: null, reason: explainMoveError(v.errors.find(e => /^(open|short):/.test(e)) ?? v.errors[0]) };
  const layout = relabelNets({ ...plate, spacers: v.spacerPoints }, netlist);
  return { layout: { ...layout, pieces: layout.pieces.map(pc => ({ ...pc, key: pieceKey(pc) })) } };
}

/** A layout as stored with the circuit: no derived fields. */
export function storablePlate(layout) {
  const { w, h, levels } = layout;
  return { w, h, levels, pieces: layout.pieces.map(({ key, geom, cover, ...pc }) => pc) };
}
