/**
 * Plate → circuit: the second direction of the circuit ⇄ plate translation.
 *
 * Circuit → plate is the converter (`convertToStudGrid`). This is the way
 * back, modelled on Brickwright's blocks ⇄ code: a plate the user edited
 * freely (pieces added, removed, moved, values changed) is read back into a
 * circuit. The nets come from PLATE GEOMETRY alone (roundtrip.js
 * `plateConductors`: stacked studs touch, a bar is one conductor, a jumper
 * lead joins its ends, a clip touches its stack). Where the translation
 * cannot be made, it says so plainly, changes nothing, and never drops a
 * part silently:
 *
 *  - the plate breaks a physical rule (verifyLayout's cell, support and
 *    visibility checks);
 *  - a piece names no component and is not a new piece;
 *  - a supply's holders are no longer one series chain, or a lead taps
 *    between them (the circuit has ONE source there);
 *  - the holder standing in for supply posts is removed (remove the posts
 *    in the editor).
 *
 * What maps:
 *  - a part piece keeps its component (its id, its other params; a value
 *    changed on the plate is written back);
 *  - a new piece becomes a new component (a battery holder: a `vsource` at
 *    the holder's voltage);
 *  - a part piece removed from the plate removes its component;
 *  - holders the converter added for supply posts map back onto the posts,
 *    and a circuit source built as a chain of holders back onto the source;
 *  - parts that are never on the plate (chips on the breadboard beside it,
 *    bench instruments, meters, earth markers) stay, joined through their
 *    clips or, where they have none, to the plate net their original net
 *    reached.
 *
 * When the connections are unchanged (a value edit), the circuit keeps its
 * own wiring and breadboard. When they changed, the circuit is rewired from
 * the plate's nets and laid out on the breadboard again with the auto-seat
 * library (seat-circuit.js `autoSeatCircuit`, the breadboard auto-placer),
 * so it stays a buildable bench.
 *
 * @module
 */

import { verifyLayout } from './verify.js';
import { plateConductors } from './roundtrip.js';
import { moduleById } from './catalogue.js';
import { autoSeatCircuit } from '../seat-circuit.js';
import { wireEndpoint } from '../wire-endpoints.js';
import { Circuit } from '../circuit.js';

const node = (part, terminal) => `${part}.${String(terminal).toLowerCase()}`;
const POST_KINDS = new Set(['vcc', 'gnd']);
/** Battery-holder modules and the circuit kind a new one becomes. */
const HOLDER_MODULES = new Set(['holder_2aa', 'holder_3aa', 'wall_plug']);
/** Params a value edit on the plate may change. */
export const PLATE_VALUE_PARAMS = Object.freeze(['ohms', 'farads', 'henrys', 'volts', 'color']);

/** Prefix of a piece added on the plate (no component yet). */
export const NEW_PIECE_PREFIX = 'new:';

/**
 * Nets of a circuit as a canonical partition, with the converter's supply
 * convention applied (every gnd post is one node, every vcc post of one
 * voltage is one node) and breadboards left out. Two circuits with equal
 * partitions connect the same terminals.
 * @param {Array} parts
 * @param {Array<{terminals: Array<{part:string,terminal:string}>}>} nets  resolved nets
 * @param {number} [vcc]
 * @returns {string[]} one sorted "a.x,b.y" string per net of two or more terminals, sorted
 */
export function netPartition(parts, nets, vcc = 5) {
  const kind = new Map(parts.map(p => [p.id, p.kind]));
  const parent = new Map();
  const find = (a) => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
  const add = (a) => { if (!parent.has(a)) parent.set(a, a); };
  const union = (a, b) => { add(a); add(b); a = find(a); b = find(b); if (a !== b) parent.set(a, b); };
  const keep = (t) => kind.has(t.part) && kind.get(t.part) !== 'breadboard';
  for (const n of nets) {
    const ts = n.terminals.filter(keep).map(t => node(t.part, t.terminal));
    ts.forEach(add);
    for (let i = 1; i < ts.length; i++) union(ts[0], ts[i]);
  }
  // Supply posts: one node per voltage, one ground.
  const posts = new Map();
  for (const p of parts) {
    if (!POST_KINDS.has(p.kind)) continue;
    const key = p.kind === 'gnd' ? 'gnd' : `vcc:${Number(p.params?.volts ?? vcc)}`;
    const t = node(p.id, (p.terminals ?? [p.kind])[0] ?? p.kind);
    add(t);
    if (posts.has(key)) union(posts.get(key), t); else posts.set(key, t);
  }
  const groups = new Map();
  for (const a of parent.keys()) {
    const r = find(a);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(a);
  }
  return [...groups.values()].filter(g => g.length > 1).map(g => g.sort().join(',')).sort();
}

/** A fresh id for a new component, unique in `taken`. */
function freshId(kind, taken) {
  let n = 1, id;
  do { id = `${kind}_plate${n++}`; } while (taken.has(id));
  taken.add(id);
  return id;
}

/**
 * @param {object} circuitJson   the circuit now (Circuit#toJSON)
 * @param {{netlist: object, layout: object}} result  the converter's result FOR THAT circuit
 * @param {{w:number,h:number,levels:number,pieces:Array}} plate  the edited plate
 * @param {{engineNets?: Array, rewire?: boolean}} [opts]  the circuit's resolved nets (for parts off
 *   the plate); `rewire` rebuilds the wiring even when the nets are unchanged
 * @returns {{ok: false, reasons: string[]} | {ok: true, circuit: object, idMap: Object<string,string>,
 *   report: {kept: string[], added: string[], removed: string[], changed: string[], notes: string[], rewired: boolean, seated: boolean}}}
 */
export function plateToCircuit(circuitJson, result, plate, opts = {}) {
  const reasons = [];
  const { netlist } = result;
  const parts = circuitJson.parts ?? [];
  const byId = new Map(parts.map(p => [p.id, p]));
  const vcc = circuitJson.vcc ?? 5;

  // ── 1. The plate must be buildable ────────────────────────────────────
  const physical = verifyLayout(plate, { modules: [], externals: [] });
  if (!physical.ok) {
    return { ok: false, reasons: ['the plate breaks a building rule:', ...physical.errors.slice(0, 6)] };
  }

  // ── 2. Supplies: the converter's holder groups ───────────────────────
  // A group is one source on the circuit side: the holders for a voltage's
  // supply posts, or a circuit source built as several holders in series.
  const groups = [];
  for (const s of netlist.supplies ?? []) {
    const posts = parts.filter(p => p.kind === 'vcc' && Number(p.params?.volts ?? vcc) === Number(s.requested));
    const grounds = parts.filter(p => p.kind === 'gnd');
    groups.push({
      name: `the ${s.requested} V supply`, posts: true,
      packs: (s.packs ?? [s]).map(pk => pk.part),
      pos: posts.map(p => ({ part: p.id, terminal: (p.terminals ?? ['vcc'])[0] ?? 'vcc' })),
      neg: grounds.map(p => ({ part: p.id, terminal: (p.terminals ?? ['gnd'])[0] ?? 'gnd' })),
    });
  }
  for (const [id, packs] of Object.entries(netlist.chains ?? {})) {
    groups.push({ name: id, posts: false, source: id, packs: packs.map(pk => pk.part),
      pos: [{ part: id, terminal: 'pos' }], neg: [{ part: id, terminal: 'neg' }] });
  }
  const packGroup = new Map();
  for (const g of groups) g.packs.forEach((p, i) => packGroup.set(p, { g, i }));

  const pieces = plate.pieces;
  const partPieces = pieces.filter(pc => pc.type === 'part');
  const onPlate = new Set(partPieces.map(pc => pc.part));
  for (const g of groups) {
    const have = g.packs.filter(p => onPlate.has(p));
    g.present = have.length === g.packs.length;
    if (have.length && !g.present) reasons.push(`the holders of ${g.name} must stay together, in series (${have.length} of ${g.packs.length} on the plate)`);
    if (!have.length && g.posts) reasons.push(`${g.name} has no holder on the plate: remove its supply posts in the editor instead`);
  }

  // ── 3. Pieces → components ───────────────────────────────────────────
  const taken = new Set(parts.map(p => p.id));
  const idMap = {};           // new piece id → new component id
  const added = [], kept = [], changed = [];
  const newParts = [];
  const params = new Map();   // existing id → params after the plate's value edits
  const right = Math.max(0, ...parts.map(p => Number(p.x) || 0)) + 120;
  const moduleSeen = new Set();
  for (const pc of partPieces) {
    if (moduleSeen.has(pc.part)) continue; // one component per piece id
    moduleSeen.add(pc.part);
    if (packGroup.has(pc.part)) continue;
    if (byId.has(pc.part)) {
      kept.push(pc.part);
      const orig = byId.get(pc.part);
      // Only what the user set on the plate (`pc.edits`): a holder's params
      // carry the KIT's voltage, which must not overwrite the circuit's.
      const next = { ...(orig.params ?? {}) };
      let edited = false;
      for (const [k, v] of Object.entries(pc.edits ?? {})) {
        if (PLATE_VALUE_PARAMS.includes(k) && next[k] !== v) { next[k] = v; edited = true; }
      }
      if (edited) { params.set(pc.part, next); changed.push(pc.part); }
      continue;
    }
    if (String(pc.part).startsWith(NEW_PIECE_PREFIX)) {
      const mod = moduleById(pc.module);
      if (!mod) { reasons.push(`${pc.part}: unknown piece ${pc.module}`); continue; }
      const holder = HOLDER_MODULES.has(mod.id);
      const kind = holder ? 'vsource' : mod.kind;
      const id = freshId(kind, taken);
      idMap[pc.part] = id;
      const p = { id, kind, params: holder ? { volts: Number(pc.params?.volts ?? 4.5) } : { ...(pc.params ?? {}), ...(pc.edits ?? {}) },
        x: right + 80 * newParts.length, y: 40, rotation: 0 };
      if (pc.label) p.label = pc.label;
      newParts.push(p);
      added.push(id);
      continue;
    }
    reasons.push(`piece ${pc.part} maps to no component of this circuit`);
  }
  if (reasons.length) return { ok: false, reasons };

  // Plate modules of the circuit that are no longer on the plate.
  const removed = [];
  for (const m of netlist.modules ?? []) {
    if (packGroup.has(m.part)) {
      const { g } = packGroup.get(m.part);
      if (!g.present && !g.posts && g.source === m.part) removed.push(m.part);
      continue;
    }
    if (byId.has(m.part) && !onPlate.has(m.part)) removed.push(m.part);
  }
  const gone = new Set(removed);

  // ── 4. Nets from geometry ────────────────────────────────────────────
  const conductors = [...plateConductors(plate).values()];
  const translate = (t) => {
    const pg = packGroup.get(t.part);
    if (pg) {
      const { g, i } = pg;
      const term = String(t.terminal).toLowerCase();
      if (term === 'pos' && i === 0) return g.pos;
      if (term === 'neg' && i === g.packs.length - 1) return g.neg;
      return null; // a join inside the chain
    }
    const id = idMap[t.part] ?? t.part;
    return [{ part: id, terminal: t.terminal }];
  };
  // The joins inside a holder chain must be exactly holder-to-holder.
  for (const g of groups.filter(x => x.present)) {
    for (let i = 0; i + 1 < g.packs.length; i++) {
      const a = node(g.packs[i], 'neg'), b = node(g.packs[i + 1], 'pos');
      const c = conductors.find(list => list.some(t => node(t.part, t.terminal) === a));
      if (!c || !c.some(t => node(t.part, t.terminal) === b)) {
        reasons.push(`the holders of ${g.name} are no longer in series`);
      } else if (c.length > 2) {
        reasons.push(`a lead taps between the holders of ${g.name}: the circuit has one source there`);
      }
    }
  }
  if (reasons.length) return { ok: false, reasons };

  const nets = [];
  const netOf = new Map(); // node → net index
  for (const list of conductors) {
    const ts = list.flatMap(t => translate(t) ?? []);
    if (ts.length === 0) continue;
    const i = nets.length;
    nets.push(ts);
    for (const t of ts) netOf.set(node(t.part, t.terminal), i);
  }

  // ── 5. Parts that are never on the plate ─────────────────────────────
  const notes = [];
  // Supply posts not mapped through a holder group (a gnd post beside a
  // circuit's own battery) are anchored the same way.
  const offPlate = parts.filter(p => p.kind !== 'breadboard'
    && !onPlate.has(p.id) && !gone.has(p.id) && !packGroup.has(p.id));
  const engineNets = opts.engineNets ?? [];
  for (const p of offPlate) {
    for (const term of p.terminals ?? []) {
      const k = node(p.id, term);
      if (netOf.has(k)) continue; // a clip brought it onto the plate
      const en = engineNets.find(n => n.terminals.some(t => node(t.part, t.terminal) === k));
      if (!en) continue; // it was unconnected, and stays so
      const anchor = en.terminals.map(t => node(t.part, t.terminal)).find(n => n !== k && netOf.has(n));
      if (anchor != null) {
        const i = netOf.get(anchor);
        nets[i].push({ part: p.id, terminal: term });
        netOf.set(k, i);
        continue;
      }
      // No plate net left on that net: keep the off-plate joins it had.
      const others = en.terminals.filter(t => node(t.part, t.terminal) !== k
        && byId.has(t.part) && byId.get(t.part).kind !== 'breadboard' && !gone.has(t.part));
      if (others.length) {
        const i = nets.length;
        nets.push([{ part: p.id, terminal: term }, ...others.map(t => ({ part: t.part, terminal: t.terminal }))]);
        for (const t of nets[i]) netOf.set(node(t.part, t.terminal), i);
      } else {
        notes.push(`${p.id}.${term}: its net is no longer on the plate, so it is left unconnected`);
      }
    }
  }

  // ── 6. The new circuit ───────────────────────────────────────────────
  const remaining = parts.filter(p => !gone.has(p.id)).map(p => (params.has(p.id) ? { ...p, params: params.get(p.id) } : p));
  const allParts = [...remaining, ...newParts];
  const before = netPartition(parts, engineNets, vcc);
  const after = netPartition(allParts.filter(p => p.kind !== 'breadboard'),
    nets.map(ts => ({ terminals: ts })), vcc);
  const rewired = opts.rewire === true || added.length > 0 || removed.length > 0
    || before.length !== after.length || before.some((s, i) => s !== after[i]);

  if (!rewired) {
    // A value edit: the circuit keeps its own wiring and breadboard.
    return {
      ok: true, idMap,
      circuit: { ...circuitJson, parts: remaining },
      report: { kept, added, removed, changed, notes, rewired: false, seated: false },
    };
  }

  // Rewired: logical wires from the plate's nets (a star per net), then the
  // auto-placer lays the bench out again where the circuit had one.
  const wires = [];
  let w = 0;
  for (const ts of nets) {
    const uniq = [...new Map(ts.map(t => [node(t.part, t.terminal), t])).values()];
    for (let i = 1; i < uniq.length; i++) {
      wires.push({ id: `plate_w${++w}`, from: { part: uniq[0].part, terminal: uniq[0].terminal },
        to: { part: uniq[i].part, terminal: uniq[i].terminal } });
    }
  }
  const hadBoard = parts.some(p => p.kind === 'breadboard');
  const floating = allParts.filter(p => p.kind !== 'breadboard').map(({ seat, ...p }) => p);
  let circuit = { ...circuitJson, parts: floating, wires, holeWires: [] };
  delete circuit.nets; // the wires are the nets now
  let seated = false;
  if (hadBoard) {
    const s = autoSeatCircuit(circuit);
    if (!s.circuit) {
      notes.push(`breadboard layout skipped (${s.skip ?? 'no seatable part'}); parts float with their wires`);
    } else {
      // The seater may put legs on a powered rail (a board's supply pins):
      // a seat that changes the plate's nets is not used.
      const seatedNets = (() => { try { const c = Circuit.fromJSON(s.circuit); return netPartition(c.parts, c.resolvedNets, c.vcc); } catch { return null; } })();
      if (seatedNets && seatedNets.length === after.length && seatedNets.every((x, i) => x === after[i])) {
        circuit = s.circuit; seated = true;
      } else {
        notes.push('the breadboard layout would have changed a connection, so the parts float with their wires; seat them in the editor');
      }
    }
  }
  // Wires must name real parts (a dangling end would be dropped on load).
  const ids = new Set(circuit.parts.map(p => p.id));
  for (const x of circuit.wires ?? []) {
    for (const end of ['from', 'to']) {
      const e = wireEndpoint(x, end);
      if (e && typeof e.part === 'string' && !ids.has(e.part)) return { ok: false, reasons: [`internal: wire end ${e.part}.${e.terminal} names no part`] };
    }
  }
  return { ok: true, idMap, circuit, report: { kept, added, removed, changed, notes, rewired: true, seated } };
}
