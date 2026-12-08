/**
 * Plate → circuit.json: rebuild the circuit a child would actually have built.
 *
 * The connections come from PLATE GEOMETRY ONLY: studs stacked on one point
 * touch, a wire's studs are one conductor, a jumper's two ends are one
 * conductor, a clip touches the stack it sits on. The original netlist is
 * never consulted for a module terminal, so simulating the rebuilt circuit
 * next to the original is an end-to-end test of the plate. It does not
 * re-read the converter's own claims.
 *
 * Joins that are a drawing CONVENTION and not a piece are the one exception,
 * and they are listed in `conventionJoins` so a report can say so: the ground
 * reference post (the engine needs one), and parts with no stud of their own
 * (an `earth` marker, a `light_path`, a bench meter).
 *
 * @module
 */

import { moduleById, placedGeometry } from './catalogue.js';
import { wireEndpoint } from '../wire-endpoints.js';

const same = (e, t) => !!e && e.part === t.part && e.terminal === t.terminal;

const node = (part, terminal) => `${part}.${String(terminal).toLowerCase()}`;

/** Conductors of a plate layout: Map root → [{part, terminal}], from geometry alone. */
export function plateConductors(layout) {
  const parent = new Map();
  const find = (a) => {
    if (!parent.has(a)) parent.set(a, a);
    while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); }
    return a;
  };
  const union = (a, b) => { parent.set(find(a), find(b)); };
  const atPoint = new Map(); // "x,y" → first node seen there
  const terminals = new Map(); // node → {part, terminal}
  const put = (x, y, n) => {
    const k = `${x},${y}`;
    if (atPoint.has(k)) union(n, atPoint.get(k));
    else { atPoint.set(k, n); find(n); }
  };
  layout.pieces.forEach((pc, i) => {
    if (pc.type === 'jumper') {
      for (const e of pc.ends) put(e.x, e.y, `#lead${i}`);
    } else if (pc.type === 'clip') {
      // A breadboard lead lands on one pin; the chip's other pins on that
      // net are joined to it on the breadboard.
      for (const t of pc.taps ?? [{ part: pc.part, terminal: pc.terminal }]) {
        const n = node(t.part, t.terminal);
        terminals.set(n, { part: t.part, terminal: t.terminal });
        put(pc.x, pc.y, n);
      }
    } else {
      const g = placedGeometry(moduleById(pc.module), pc.x, pc.y, pc.rot);
      for (const s of g.snaps) {
        if (pc.type === 'wire') { put(s.x, s.y, `#wire${i}`); continue; }
        const n = node(pc.part, s.terminal);
        terminals.set(n, { part: pc.part, terminal: s.terminal });
        put(s.x, s.y, n);
      }
    }
  });
  const conductors = new Map();
  for (const [n, t] of terminals) {
    const r = find(n);
    if (!conductors.has(r)) conductors.set(r, []);
    conductors.get(r).push(t);
  }
  return conductors;
}

/**
 * @param {object} original     the original circuit.json
 * @param {Array} engineNets    Circuit.fromJSON(original).resolvedNets
 * @param {{layout: object, netlist: object}} result  convertToStudGrid result
 */
export function plateToCircuitJson(original, engineNets, result) {
  const { layout, netlist } = result;
  const conductors = plateConductors(layout);
  const onPlate = new Set();
  for (const list of conductors.values()) for (const t of list) onPlate.add(node(t.part, t.terminal));

  const byId = new Map((original.parts ?? []).map(p => [p.id, p]));
  // A source with no real supply at its voltage runs on the nearest holders.
  const changed = new Map((netlist.voltageChanges ?? []).map(c => [c.part, c.volts]));
  const chains = netlist.chains ?? {};
  const vsource = (id, volts) => ({ id, kind: 'vsource', params: { volts, rInternal: 0 }, x: 0, y: 0, rotation: 0 });
  // Where holders sit in series, the joins between them are plate nets of
  // their own: never an anchor for an off-plate terminal of the source's nets.
  const internal = new Set();
  const markChain = (packs) => packs.forEach((pk, i) => {
    if (i > 0) internal.add(node(pk.part, 'pos'));
    if (i < packs.length - 1) internal.add(node(pk.part, 'neg'));
  });
  const parts = [];
  for (const p of original.parts ?? []) {
    if (p.kind === 'breadboard' || p.kind === 'vcc' || p.kind === 'gnd') continue;
    const { seat, ...rest } = p;
    if (chains[p.id]) {
      // The source is the first holder of its chain; the others follow it.
      rest.params = { ...rest.params, volts: chains[p.id][0].volts };
      parts.push(rest);
      for (const pk of chains[p.id].slice(1)) parts.push(vsource(pk.part, pk.volts));
      markChain(chains[p.id]);
      continue;
    }
    if (changed.has(p.id)) rest.params = { ...rest.params, volts: changed.get(p.id) };
    parts.push(rest);
  }
  // The holders the converter added for supply posts.
  for (const s of netlist.supplies) {
    const packs = s.packs ?? [{ part: s.part, volts: s.volts }];
    for (const pk of packs) parts.push(vsource(pk.part, pk.volts));
    markChain(packs);
  }

  const wires = [];
  const wire = (a, b) => wires.push({ from: a.part, fromTerminal: a.terminal, to: b.part, toTerminal: b.terminal });
  for (const list of conductors.values()) for (let i = 1; i < list.length; i++) wire(list[0], list[i]);

  // Convention joins. An engine net that holds an on-plate terminal names its
  // plate conductor; an off-plate terminal on that net joins the conductor.
  const conventionJoins = [];
  const anchorOf = (net) => net.terminals.find(t => onPlate.has(node(t.part, t.terminal)) && !internal.has(node(t.part, t.terminal)));
  for (const net of engineNets) {
    const anchor = anchorOf(net);
    for (const t of net.terminals) {
      const kind = byId.get(t.part)?.kind;
      if (onPlate.has(node(t.part, t.terminal))) continue;
      if (kind === 'breadboard' || kind === 'vcc' || kind === 'gnd') continue;
      if (!byId.has(t.part)) continue;
      // Off-plate on purpose: virtual markers, ignored kinds, instruments
      // whose net never reached the plate.
      if (anchor) {
        wire(anchor, t);
        conventionJoins.push(`${t.part}.${t.terminal} (${kind}) → plate net of ${anchor.part}.${anchor.terminal}`);
      } else {
        // A net with no plate terminal at all (e.g. scope probe to signal
        // generator directly): keep it as the original wire.
        const first = net.terminals.find(u => u !== t && byId.has(u.part) && !['breadboard', 'vcc', 'gnd'].includes(byId.get(u.part).kind));
        if (first && first !== t && !wires.some(w => same(wireEndpoint(w, 'from'), first) && same(wireEndpoint(w, 'to'), t))) {
          wire(first, t);
          conventionJoins.push(`${t.part}.${t.terminal} (${kind}) → ${first.part}.${first.terminal}, off plate`);
        }
      }
    }
  }

  // Ground reference: one post on the conductor holding the circuit's ground.
  const hadGround = (original.parts ?? []).some(p => p.kind === 'gnd');
  if (hadGround) {
    const gndNet = engineNets.find(n => n.terminals.some(t => byId.get(t.part)?.kind === 'gnd'));
    let anchor = gndNet && anchorOf(gndNet);
    // A supply battery's negative is the ground by construction.
    if (!anchor && netlist.supplies.length > 0) {
      const s = netlist.supplies[0];
      anchor = { part: (s.packs ?? [s]).at(-1).part, terminal: 'neg' };
    }
    if (anchor) {
      parts.push({ id: 'plate_gnd', kind: 'gnd', params: {}, x: 0, y: 0, rotation: 0 });
      wire(anchor, { part: 'plate_gnd', terminal: 'gnd' });
      conventionJoins.push(`ground reference → plate net of ${anchor.part}.${anchor.terminal}`);
    }
  }
  return { circuit: { ...original, parts, wires, holeWires: [] }, conventionJoins };
}
