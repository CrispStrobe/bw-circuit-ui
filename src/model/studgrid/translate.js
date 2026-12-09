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
import { extractStudNetlist } from './extract.js';
import { keepSeats } from './keep-seats.js';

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
 * New battery holders → supply posts (owner, 2026-12-09). Posts are the
 * circuit editor's global rails: every gnd post is 0 V and every vcc post
 * holds its voltage. So holders become posts by POTENTIAL: within one group
 * of holders joined at their terminals (in series, in parallel, or feeding
 * different nets from one ground) every node gets a voltage above the
 * group's lowest node, which becomes a gnd post; every other node a vcc post
 * at its voltage. A group holding a converter supply (the holder standing in
 * for existing posts) keeps that supply's ground.
 *
 * Posts would join what the plate keeps apart, so a holder stays a battery
 * (`vsource`) of its own, with a note, when:
 *  - its group's voltages disagree (3 V and 4.5 V in parallel), or a node
 *    would sit below an existing ground;
 *  - its electrical circuit (island) already has a group on posts: two
 *    grounds in one circuit would be joined.
 * Separate circuits (islands) each get their own posts; they share the
 * rails only as the editor's posts always do, which joins no current path.
 */
function assignHolderPosts({ conductors, partPieces, groups, newHolders, taken, notes }) {
  const condOf = new Map();
  conductors.forEach((list, i) => list.forEach(t => condOf.set(node(t.part, t.terminal), i)));
  let extra = conductors.length;
  const cOf = (part, term) => {
    const k = node(part, term);
    if (!condOf.has(k)) condOf.set(k, extra++);
    return condOf.get(k);
  };
  // Islands: conductors joined through every part piece.
  const ip = new Map();
  const f = (a) => { if (!ip.has(a)) ip.set(a, a); while (ip.get(a) !== a) { ip.set(a, ip.get(ip.get(a))); a = ip.get(a); } return a; };
  const u = (a, b) => { a = f(a); b = f(b); if (a !== b) ip.set(a, b); };
  const byPart = new Map();
  for (const [k, c] of condOf) {
    const part = k.slice(0, k.lastIndexOf('.'));
    if (!byPart.has(part)) byPart.set(part, []);
    byPart.get(part).push(c);
  }
  for (const pc of partPieces) { const cs = byPart.get(pc.part) ?? []; for (let i = 1; i < cs.length; i++) u(cs[0], cs[i]); }

  // Holder edges: new holders, and the converter's supplies (fixed).
  const edges = [];
  for (const h of newHolders) edges.push({ h, pos: cOf(h.piece.part, 'pos'), neg: cOf(h.piece.part, 'neg'), v: h.volts });
  for (const g of groups.filter(x => x.posts && x.present)) {
    edges.push({ g, pos: cOf(g.packs[0], 'pos'), neg: cOf(g.packs[g.packs.length - 1], 'neg'), v: g.volts });
  }
  const hp = new Map();
  const hf = (a) => { if (!hp.has(a)) hp.set(a, a); while (hp.get(a) !== a) a = hp.get(a); return a; };
  for (const e of edges) { const a = hf(e.pos), b = hf(e.neg); if (a !== b) hp.set(a, b); }
  const comps = new Map();
  for (const e of edges) { const r = hf(e.pos); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(e); }

  const asPosts = new Set(), batteries = [], posts = [];
  const postAt = new Map(); // conductor → post terminals
  const fixedIsland = new Set();
  const order = [...comps.values()].sort((a, b) => (b.some(e => e.g) - a.some(e => e.g)));
  for (const comp of order) {
    const news = comp.filter(e => e.h);
    if (!news.length) { for (const e of comp) fixedIsland.add(f(e.neg)); continue; }
    const why = (() => {
      // Potentials by walking the holders.
      const phi = new Map([[comp[0].neg, 0]]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const e of comp) {
          for (const [a, b, d] of [[e.neg, e.pos, e.v], [e.pos, e.neg, -e.v]]) {
            if (!phi.has(a)) continue;
            const want = phi.get(a) + d;
            if (!phi.has(b)) { phi.set(b, want); changed = true; } else if (Math.abs(phi.get(b) - want) > 1e-6) return 'its voltages disagree with a holder it is joined to';
          }
        }
      }
      const fixed = comp.find(e => e.g);
      const zero = fixed ? phi.get(fixed.neg) : Math.min(...phi.values());
      for (const [k, v] of phi) phi.set(k, Math.round((v - zero) * 1e6) / 1e6);
      if ([...phi.values()].some(v => v < 0)) return 'it would need a supply post below ground';
      const isl = f(comp[0].neg);
      if (!fixed && fixedIsland.has(isl)) return 'its circuit already has a supply on posts, and posts would join the two grounds';
      fixedIsland.add(isl);
      // Posts for every node the converter's supply does not already cover.
      const covered = new Set();
      for (const e of comp.filter(x => x.g)) { covered.add(e.pos); covered.add(e.neg); }
      const holderIds = new Set(news.map(e => e.h.piece.part));
      for (const [c, v] of phi) {
        if (covered.has(c)) continue;
        // A join only between these holders (inside a stack) needs no post.
        if ((conductors[c] ?? []).every(t => holderIds.has(t.part))) continue;
        const kind = v === 0 ? 'gnd' : 'vcc';
        const id = freshId(kind, taken);
        posts.push({ id, kind, ...(kind === 'vcc' ? { params: { volts: v } } : {}) });
        postAt.set(c, [{ part: id, terminal: kind }]);
      }
      return null;
    })();
    for (const e of news) {
      if (why) { batteries.push(e.h); notes.push(`${e.h.piece.part.replace(NEW_PIECE_PREFIX, 'new ')}: kept as a battery of its own — ${why}`); }
      else asPosts.add(e.h.piece.part);
    }
  }
  return { asPosts, postAt, condOf, posts, batteries };
}

/**
 * The converter's ids for the holders that became supply posts, so the plate
 * as built can be kept for the rebuilt circuit (StudGridPanel adoptPlate):
 * a holder is the converter's single-pack supply whose + reaches the same
 * terminals. None found: the view shows a fresh conversion and says why.
 * @returns {Object<string, {part: string, kind: string}>}
 */
function holderPlateIds(circuit, holderPost, nets, idMap) {
  if (!holderPost.asPosts.size) return {};
  let netlist;
  try {
    const c = Circuit.fromJSON(circuit);
    netlist = extractStudNetlist(c.parts, c.resolvedNets, { vcc: c.vcc });
  } catch { return {}; }
  const denseOf = new Map();
  for (const m of netlist.modules) for (const [t, n] of Object.entries(m.terminals)) denseOf.set(node(m.part, t), n);
  const out = {};
  const used = new Set();
  for (const holder of holderPost.asPosts) {
    const posts = holderPost.postAt.get(holderPost.condOf.get(node(holder, 'pos'))) ?? [];
    const net = nets.find(ts => ts.some(t => posts.some(p => p.part === t.part)));
    const other = net?.find(t => !posts.some(p => p.part === t.part) && denseOf.has(node(idMap[t.part] ?? t.part, t.terminal)));
    if (!other) continue;
    const n = denseOf.get(node(idMap[other.part] ?? other.part, other.terminal));
    const s = netlist.supplies.find(x => !used.has(x.part) && x.packs.length === 1
      && netlist.modules.find(m => m.part === x.part)?.terminals.pos === n);
    if (s) { used.add(s.part); out[holder] = { part: s.part, kind: 'battery' }; }
  }
  return out;
}

/**
 * @param {object} circuitJson   the circuit now (Circuit#toJSON)
 * @param {{netlist: object, layout: object}} result  the converter's result FOR THAT circuit
 * @param {{w:number,h:number,levels:number,pieces:Array}} plate  the edited plate
 * @param {{engineNets?: Array, rewire?: boolean, relayAll?: boolean}} [opts]  the circuit's resolved nets (for parts off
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
    // Each island's holder stands for that island's posts only.
    const posts = s.posts ? s.posts.map(id => byId.get(id)).filter(Boolean)
      : parts.filter(p => p.kind === 'vcc' && Number(p.params?.volts ?? vcc) === Number(s.requested));
    const grounds = s.grounds ? s.grounds.map(id => byId.get(id)).filter(Boolean) : parts.filter(p => p.kind === 'gnd');
    groups.push({
      name: `the ${s.requested} V supply${s.island > 1 ? ` of circuit ${s.island}` : ''}`, posts: true, volts: Number(s.requested),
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
  const newHolders = [];      // {piece, volts}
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
      if (HOLDER_MODULES.has(mod.id)) {
        // A new battery holder: supply posts where it can be (below), else
        // a battery of its own.
        newHolders.push({ piece: pc, volts: Number(pc.edits?.volts ?? pc.params?.volts ?? (mod.id === 'wall_plug' ? 5 : 4.5)) });
        continue;
      }
      const kind = mod.kind;
      const id = freshId(kind, taken);
      idMap[pc.part] = id;
      const p = { id, kind, params: { ...(pc.params ?? {}), ...(pc.edits ?? {}) },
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
  let holderPost = { asPosts: new Set(), postAt: null, condOf: new Map(), posts: [], batteries: [] };
  const translate = (t) => {
    const pg = packGroup.get(t.part);
    if (pg) {
      const { g, i } = pg;
      const term = String(t.terminal).toLowerCase();
      if (term === 'pos' && i === 0) return g.pos;
      if (term === 'neg' && i === g.packs.length - 1) return g.neg;
      return null; // a join inside the chain
    }
    if (holderPost.postAt && holderPost.asPosts.has(t.part)) {
      return holderPost.postAt.get(holderPost.condOf.get(node(t.part, t.terminal))) ?? [];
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

  // ── 4b. New battery holders → supply posts ───────────────────────────
  const notes = [];
  holderPost = assignHolderPosts({ conductors, partPieces, groups, newHolders, taken, notes });
  for (const p of holderPost.posts) {
    newParts.push({ ...p, x: right + 80 * newParts.length, y: 40, rotation: 0 });
    added.push(p.id);
  }
  for (const h of holderPost.batteries) {
    const id = freshId('vsource', taken);
    idMap[h.piece.part] = id;
    newParts.push({ id, kind: 'vsource', params: { volts: h.volts }, x: right + 80 * newParts.length, y: 40, rotation: 0 });
    added.push(id);
  }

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
  let places = null; // {kept, reseated} when the bench kept its places
  const sameNets = (json) => {
    try { const c = Circuit.fromJSON(json); const got = netPartition(c.parts, c.resolvedNets, c.vcc); return got.length === after.length && got.every((x, i) => x === after[i]); } catch { return false; }
  };
  if (hadBoard) {
    // First: the untouched parts keep their breadboard places; only new
    // and rewired parts are seated again (owner, 2026-12-09).
    const k = opts.relayAll ? { ok: false, reason: 'asked to lay it all out again' }
      : keepSeats(circuitJson, allParts, nets, { engineNets, vcc });
    if (k.ok && sameNets(k.circuit)) {
      circuit = k.circuit; seated = true;
      places = { kept: k.kept, reseated: k.reseated };
    } else {
      if (!opts.relayAll) notes.push(`the parts could not keep their breadboard places (${k.ok ? 'the kept bench would change a connection' : k.reason}), so the whole bench was laid out again`);
      const s = autoSeatCircuit(circuit);
      if (!s.circuit) {
        notes.push(`breadboard layout skipped (${s.skip ?? 'no seatable part'}); parts float with their wires`);
      } else if (sameNets(s.circuit)) {
        // The seater may put legs on a powered rail (a board's supply
        // pins): a seat that changes the plate's nets is not used.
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
  return { ok: true, idMap, plateIds: holderPlateIds(circuit, holderPost, nets, idMap),
    circuit, report: { kept, added, removed, changed, notes, rewired: true, seated, places } };
}
