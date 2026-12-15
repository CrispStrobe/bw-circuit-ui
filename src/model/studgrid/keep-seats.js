/**
 * Plate → circuit, when the connections changed: keep the breadboard places
 * of the parts the edit did not touch (owner, 2026-12-09). Only new parts and
 * parts whose connections changed are seated again, into free columns; the
 * joins the bench then lacks are added as wires (and, between parts on one
 * board, jumpers). The result must have exactly the plate's nets, or it is
 * not used and the caller lays the whole bench out again, saying so.
 *
 * Which parts are "touched" is decided from the nets alone, by the smallest
 * change that explains the edit: a part moved from one net to another
 * changes that part's view of its net a lot, and every other member's by
 * one terminal. So the part whose view changed most is taken as touched,
 * its terminals are set aside, and the rest is compared again, until every
 * remaining part sees the same nets as before.
 *
 * @module
 */

import { Circuit } from '../circuit.js';
import { FOOTPRINTS, computeLeadMap, straddleRefRow } from '../footprints.js';
import { wireEndpoint } from '../wire-endpoints.js';
import { breadboardFootprintForPart } from '../carriers.js';

const node = (part, terminal) => `${part}.${String(terminal).toLowerCase()}`;
const POSTS = new Set(['vcc', 'gnd']);
const TOP = ['a', 'b', 'c', 'd', 'e'];
const BOTTOM = ['f', 'g', 'h', 'i', 'j'];
const COLORS = ['green', 'blue', 'yellow', 'orange', 'purple'];

/**
 * Terminal → group id, with the supply convention (every gnd post one node,
 * every vcc post of one voltage one node), breadboards left out.
 */
export function groupsOf(parts, nets, vcc = 5) {
  const kind = new Map(parts.map(p => [p.id, p.kind]));
  const parent = new Map();
  const find = (a) => { if (!parent.has(a)) parent.set(a, a); while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent.set(a, b); };
  for (const p of parts) if (p.kind !== 'breadboard') for (const t of p.terminals ?? []) find(node(p.id, t));
  for (const n of nets) {
    const ts = n.terminals.filter(t => kind.has(t.part) && kind.get(t.part) !== 'breadboard').map(t => node(t.part, t.terminal));
    for (let i = 1; i < ts.length; i++) union(ts[0], ts[i]);
  }
  const posts = new Map();
  for (const p of parts) {
    if (!POSTS.has(p.kind)) continue;
    const k = p.kind === 'gnd' ? 'gnd' : `vcc:${Number(p.params?.volts ?? vcc)}`;
    const t = node(p.id, (p.terminals ?? [p.kind])[0] ?? p.kind);
    if (posts.has(k)) union(posts.get(k), t); else posts.set(k, t);
  }
  const members = new Map();
  for (const a of parent.keys()) {
    const r = find(a);
    if (!members.has(r)) members.set(r, []);
    members.get(r).push(a);
  }
  return { find, members };
}

/**
 * The parts whose connections the edit changed (see the module comment).
 * @param {Array} beforeParts @param {Array} beforeNets
 * @param {Array} afterParts  @param {Array} afterNets
 * @returns {Set<string>}
 */
export function touchedParts(beforeParts, beforeNets, afterParts, afterNets, vcc = 5) {
  const B = groupsOf(beforeParts, beforeNets, vcc);
  const A = groupsOf(afterParts, afterNets, vcc);
  const afterIds = new Set(afterParts.map(p => p.id));
  const both = beforeParts.filter(p => p.kind !== 'breadboard' && afterIds.has(p.id));
  const termsOf = new Map(both.map(p => [p.id, (p.terminals ?? []).map(t => node(p.id, t))]));
  const K = new Set([...termsOf.values()].flat());
  const touched = new Set();
  for (;;) {
    const view = (G, t) => new Set((G.members.get(G.find(t)) ?? [t]).filter(x => K.has(x)));
    let worst = null, worstScore = 0;
    for (const [id, terms] of termsOf) {
      if (touched.has(id)) continue;
      let score = 0;
      for (const t of terms) {
        const b = view(B, t), a = view(A, t);
        for (const x of b) if (!a.has(x)) score++;
        for (const x of a) if (!b.has(x)) score++;
      }
      if (score > worstScore) { worst = id; worstScore = score; }
    }
    if (!worst) return touched;
    touched.add(worst);
    for (const t of termsOf.get(worst)) K.delete(t);
  }
}

/** Columns a seated part's body covers, beside its leads (a simple box). */
function spanOf(leadMap) {
  const cols = Object.values(leadMap).map(h => Number(String(h).replace(/^[a-j]/, ''))).filter(Number.isFinite);
  return [Math.min(...cols), Math.max(...cols)];
}

/**
 * A free place for `part` on any board: every strip its leads touch unused,
 * and one free column either side so bodies do not overlap.
 */
function freePlace(part, boards) {
  // The part's own package, not its kind's: an `mcu` with device esp8266 has
  // none (a module, not the generic 8051 DIP), an ATmega328P is a DIP-28.
  const fp = breadboardFootprintForPart(part, FOOTPRINTS);
  if (!fp) return null;
  const rows = fp.straddlesGutter ? [straddleRefRow(fp)] : ['a', 'f'];
  for (const [boardId, bb] of boards) {
    for (const row of rows) {
      for (let col = 2; col <= bb.cols - 1; col++) {
        let leadMap;
        try { leadMap = computeLeadMap(fp, `${row}${col}`); } catch { continue; }
        const holes = Object.values(leadMap);
        if (!holes.every(h => bb.isValidHole(h))) continue;
        const [lo, hi] = spanOf(leadMap);
        const blocks = new Set(holes.map(h => (TOP.includes(h[0]) ? TOP : BOTTOM)));
        let free = true;
        for (const rowsOf of blocks) {
          for (let c = lo - 1; c <= hi + 1 && free; c++) {
            if (rowsOf.some(r => bb.occupants.has(`${r}${c}`))) free = false;
          }
        }
        if (!free) continue;
        try { bb.occupy(part.id, leadMap); } catch { continue; }
        return { boardId, leadMap };
      }
    }
  }
  return null;
}

/**
 * @param {object} original  the circuit before (circuit.json, seated)
 * @param {Array} parts      the circuit's parts after the edit (seats as before)
 * @param {Array<Array<{part:string,terminal:string}>>} nets  the plate's nets
 * @param {{engineNets: Array, vcc?: number}} opts
 * @returns {{ok: true, circuit: object, kept: string[], reseated: string[], floating: string[]}
 *   | {ok: false, reason: string}}
 */
export function keepSeats(original, parts, nets, opts) {
  const vcc = opts.vcc ?? original.vcc ?? 5;
  const target = nets.map(ts => ({ terminals: ts }));
  const touched = touchedParts(original.parts, opts.engineNets ?? [], parts, target, vcc);
  const oldIds = new Set(original.parts.map(p => p.id));
  const moved = new Set([...parts.filter(p => !oldIds.has(p.id)).map(p => p.id), ...touched]);
  const ids = new Set(parts.map(p => p.id));

  // 1. Untouched parts keep their seats; the others float until seated again.
  const out = JSON.parse(JSON.stringify({ ...original, parts }));
  delete out.nets;
  for (const p of out.parts) if (moved.has(p.id)) delete p.seat;
  // The bench's own jumpers stay (their strips belong to kept parts or are
  // left empty); wires stay only between parts the edit did not touch.
  out.wires = (original.wires ?? []).filter(w => ['from', 'to'].every(side => {
    const e = wireEndpoint(w, side);
    if (!e) return false;
    if (typeof e.part !== 'string') return true; // a hole
    return ids.has(e.part) && !moved.has(e.part);
  })).map(({ netId, ...w }) => w); // the loader groups wires by netId: old ids would rejoin old nets

  // 2. Seat new and rewired parts in free columns.
  let c;
  try { c = Circuit.fromJSON(out); } catch (e) { return { ok: false, reason: `the kept bench does not load (${e.message})` }; }
  const boards = c.breadboards;
  if (!boards?.size) return { ok: false, reason: 'no breadboard to keep' };
  const reseated = [], floating = [];
  for (const p of out.parts) {
    if (!moved.has(p.id) || POSTS.has(p.kind) || !breadboardFootprintForPart(p, FOOTPRINTS)) { if (moved.has(p.id)) floating.push(p.id); continue; }
    const place = freePlace(p, boards);
    if (!place) return { ok: false, reason: `no free columns left for ${p.id}` };
    p.seat = place;
    reseated.push(p.id);
  }

  // 3. Join what the plate joins and the bench does not yet.
  try { c = Circuit.fromJSON(out); } catch (e) { return { ok: false, reason: `the re-seated bench does not load (${e.message})` }; }
  const netOfTerm = new Map();
  for (const n of c.resolvedNets ?? []) for (const t of n.terminals) netOfTerm.set(node(t.part, t.terminal), n.id);
  const partById = new Map(out.parts.map(p => [p.id, p]));
  const holeWires = [...(out.holeWires ?? [])];
  const used = new Set();
  for (const [bid, bb] of c.breadboards) for (const h of bb.occupants.keys()) used.add(`${bid}:${h}`);
  const freeHoleBeside = (bid, hole) => {
    const rows = TOP.includes(hole[0]) ? TOP : BOTTOM;
    for (const r of rows) {
      const h = `${r}${hole.slice(1)}`;
      if (!used.has(`${bid}:${h}`)) { used.add(`${bid}:${h}`); return h; }
    }
    return null;
  };
  let w = 0, ci = 0;
  for (const ts of nets) {
    const seen = new Map(); // bench net → representative terminal
    for (const t of ts) {
      const k = node(t.part, t.terminal);
      const bench = netOfTerm.get(k) ?? k;
      if (!seen.has(bench)) seen.set(bench, t);
    }
    const reps = [...seen.values()];
    for (let i = 1; i < reps.length; i++) {
      const a = reps[0], b = reps[i];
      out.wires.push({ id: `plate_w${++w}`, from: { part: a.part, terminal: a.terminal }, to: { part: b.part, terminal: b.terminal } });
      // Between two parts on one board, also the jumper a builder would use.
      const sa = partById.get(a.part)?.seat, sb = partById.get(b.part)?.seat;
      const ha = sa?.leadMap?.[a.terminal], hb = sb?.leadMap?.[b.terminal];
      if (ha && hb && sa.boardId === sb.boardId && /^[a-j]\d+$/.test(ha) && /^[a-j]\d+$/.test(hb)) {
        const x = freeHoleBeside(sa.boardId, ha), y = freeHoleBeside(sa.boardId, hb);
        if (x && y) holeWires.push({ ref: `bbw:${sa.boardId}:plate_${w}`, boardId: sa.boardId, a: x, b: y, color: COLORS[ci++ % COLORS.length] });
      }
    }
  }
  out.holeWires = holeWires;
  const kept = out.parts.filter(p => p.seat && !moved.has(p.id)).map(p => p.id);
  return { ok: true, circuit: out, kept, reseated, floating };
}
