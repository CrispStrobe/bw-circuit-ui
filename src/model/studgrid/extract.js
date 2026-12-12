/**
 * Circuit → Stud Grid netlist: which parts become plate modules, which clip
 * on from outside, and which nets join which terminals.
 *
 * Input is the ENGINE's resolved nets (wires and breadboard strips already
 * merged), so a seated bench and its unseated twin convert identically.
 *
 * Supply posts are a drawing convention, not a piece. Every `gnd` post is the
 * one reference node, and every `vcc` post at the same voltage is the one
 * supply node. So their nets merge, and a battery module between them stands
 * in for the bench supply the posts implied.
 *
 * Several circuits on one canvas: posts join only within ONE electrical
 * circuit (an island: parts joined through their own terminals and nets,
 * not through the posts). Each island gets its own holder for each post
 * voltage and its own ground, so independent circuits stay separate islands
 * on the plate (docs/STUDGRID.md, "Several circuits").
 *
 * @module
 */

import {
  moduleForKind, moduleById, supplyPlan, VIRTUAL_KINDS, EXTERNAL_KINDS, IGNORED_KINDS,
} from './catalogue.js';

/** Sources that become the kit's battery holders or wall plug. */
const SUPPLY_KINDS = new Set(['battery', 'vsource', 'battery_aa', 'battery_9v', 'battery_coin']);
/** Below this a source is one cell (a fresh AA is 1.5–1.6 V, NiMH 1.2–1.4 V). */
const SINGLE_CELL_MAX_VOLTS = 2;

const key = (part, terminal) => `${part}.${String(terminal).toLowerCase()}`;

/**
 * @param {Array<object>} parts  circuit parts
 * @param {Array<{id: string, terminals: Array<{part: string, terminal: string}>}>} nets
 * @param {object} [opts]
 * @param {number} [opts.vcc]            circuit-level supply voltage
 * @param {boolean} [opts.wallPlug]     5 V from the wall plug instead of 3×AA
 * @param {number} [opts.maxBridgeParts] off-plate parts allowed via breadboard bridge leads
 * @param {number} [opts.maxBridgeLeads] connected leads allowed across those bridges
 */
export function extractStudNetlist(parts, nets, opts = {}) {
  const { vcc = 5, maxBridgeParts = 3, maxBridgeLeads = 16, wallPlug = false } = opts;

  // ── net ids: union-find over resolved nets, so posts can merge them ──────
  const parent = [];
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  const fresh = () => { parent.push(parent.length); return parent.length - 1; };
  fresh(); // id 0 is "no net"

  const termNet = new Map();   // part.terminal → raw net id
  const termPart = new Map();  // part.terminal → part
  const netName = new Map();   // raw id → engine name
  for (const net of nets) {
    const id = fresh();
    netName.set(id, net.id);
    for (const t of net.terminals) { termNet.set(key(t.part, t.terminal), id); termPart.set(key(t.part, t.terminal), t.part); }
  }
  const netOf = (part, terminal) => {
    const k = key(part, terminal);
    if (!termNet.has(k)) termNet.set(k, fresh()); // unconnected: its own net
    return termNet.get(k);
  };

  // ── classify parts ───────────────────────────────────────────────────────
  const modules = [];
  const externals = [];
  const rejected = [];
  const ignored = [];
  const voltageChanges = [];    // supplies that run at a different voltage than asked
  const chains = {};            // circuit source → the holders it became, when more than one

  /**
   * A supply as the kit builds it: one holder, or several in series. The
   * first pack's + is `posRaw`, the last pack's − is `negRaw`, and each join
   * between packs is a net of its own. The first pack keeps `baseId`.
   */
  const emitSupply = (baseId, kind, label, plan, posRaw, negRaw, extra = {}) => {
    const ids = plan.packs.map((_, i) => (i === 0 ? baseId : `${baseId}_${i + 1}`));
    let prev = posRaw;
    plan.packs.forEach((pk, i) => {
      const next = i === plan.packs.length - 1 ? negRaw : fresh();
      modules.push({
        part: ids[i], kind, label: i === 0 ? label : `${label} (${i + 1})`, mod: moduleById(pk.module),
        params: { ...extra, volts: pk.volts, requested: plan.requested, supplyName: pk.name, chainVolts: plan.volts,
          ...(pk.cell && { cell: pk.cell }) },
        raw: { pos: prev, neg: next }, terminals: { pos: null, neg: null },
      });
      prev = next;
    });
    return plan.packs.map((pk, i) => ({ part: ids[i], volts: pk.volts, name: pk.name }));
  };

  // Islands: raw nets joined through every part's own terminals (not
  // through the posts, which are global rails, nor breadboards or earth).
  const islandParent = new Map();
  const ifind = (a) => { if (!islandParent.has(a)) islandParent.set(a, a); while (islandParent.get(a) !== a) { islandParent.set(a, islandParent.get(islandParent.get(a))); a = islandParent.get(a); } return a; };
  const iunion = (a, b) => { a = ifind(a); b = ifind(b); if (a !== b) islandParent.set(Math.max(a, b), Math.min(a, b)); };
  for (const p of parts) {
    if (IGNORED_KINDS.has(p.kind) || VIRTUAL_KINDS.has(p.kind) || p.kind === 'gnd' || p.kind === 'vcc') continue;
    // Only connected terminals: an open pin joins nothing (and must not get
    // a net here, or it would count as a plate-side lead).
    const ts = (p.terminals ?? []).map(t => termNet.get(key(p.id, t))).filter(n => n != null);
    for (let i = 1; i < ts.length; i++) iunion(ts[0], ts[i]);
  }
  const islandOrder = new Map(); // island root → 1, 2, … in part order
  const islandNo = (raw) => {
    const r = ifind(raw);
    if (!islandOrder.has(r)) islandOrder.set(r, islandOrder.size + 1);
    return islandOrder.get(r);
  };
  for (const p of parts) {
    if (p.kind === 'gnd' || p.kind === 'vcc') continue;
    for (const t of p.terminals ?? []) { const n = termNet.get(key(p.id, t)); if (n != null) islandNo(n); }
  }
  const gndNets = new Map();     // island → ground net
  const islandSupply = new Map(); // island → Map(volts → net)
  const postsOf = new Map();      // `${island}:${volts}` | `${island}:gnd` → post ids

  for (const p of parts) {
    if (IGNORED_KINDS.has(p.kind)) { ignored.push(p.id); continue; }
    const terms = p.terminals ?? [];
    if (p.kind === 'gnd') {
      const n = netOf(p.id, terms[0] ?? 'gnd');
      const isl = islandNo(n);
      gndNets.has(isl) ? union(gndNets.get(isl), n) : gndNets.set(isl, n);
      const k = `${isl}:gnd`; postsOf.set(k, [...(postsOf.get(k) ?? []), p.id]);
      continue;
    }
    if (p.kind === 'vcc') {
      const volts = Number(p.params?.volts ?? vcc);
      const n = netOf(p.id, terms[0] ?? 'vcc');
      const isl = islandNo(n);
      if (!islandSupply.has(isl)) islandSupply.set(isl, new Map());
      const byV = islandSupply.get(isl);
      byV.has(volts) ? union(byV.get(volts), n) : byV.set(volts, n);
      const k = `${isl}:${volts}`; postsOf.set(k, [...(postsOf.get(k) ?? []), p.id]);
      continue;
    }
    if (VIRTUAL_KINDS.has(p.kind)) continue; // earth: a node, no piece
    const signalSource = p.kind === 'vsource' && p.params?.wave && p.params.wave !== 'dc';
    if (EXTERNAL_KINDS.has(p.kind) || signalSource) {
      for (const t of terms) externals.push({ part: p.id, kind: p.kind, terminal: t, role: 'instrument' });
      continue;
    }
    const params = p.params ?? {};
    // A single cell has no kit holder (the smallest is 2×AA, 3 V), and in
    // the circuits that use one it is usually the thing studied: a cell under
    // test, a reference, a weak source next to a strong one. Swapping it for
    // a 3 V holder would change what the circuit shows, so it stays off the
    // plate and clips on with a lead, like a bench instrument.
    if (SUPPLY_KINDS.has(p.kind) && Number(params.volts) < SINGLE_CELL_MAX_VOLTS) {
      for (const t of terms) externals.push({ part: p.id, kind: p.kind, terminal: t, role: 'cell' });
      continue;
    }
    // The circuit's own DC battery or source becomes the kit's holders too.
    if (SUPPLY_KINDS.has(p.kind) && Number.isFinite(Number(params.volts))) {
      const plan = supplyPlan(params.volts, { wallPlug });
      const packs = emitSupply(p.id, p.kind, p.label || p.declName || p.id, plan,
        netOf(p.id, 'pos'), netOf(p.id, 'neg'), params);
      if (packs.length > 1) chains[p.id] = packs;
      if (!plan.exact) voltageChanges.push({ part: p.id, requested: plan.requested, volts: plan.volts, name: plan.name });
      continue;
    }
    const mod = moduleForKind(p.kind);
    if (mod.reason) { rejected.push({ part: p.id, kind: p.kind, reason: mod.reason, terminals: terms }); continue; }
    modules.push({
      part: p.id, kind: p.kind, label: p.label || p.declName || p.id, params,
      mod, terminals: Object.fromEntries(mod.snaps.map(([, , t]) => [t, null])),
    });
  }

  // Supply posts need a source: one battery per post voltage, to ground,
  // in every island that has posts. A post with nothing on it (an island of
  // posts alone) gets no holder.
  const supplies = [];
  const own = modules.length;
  const islandsWithParts = new Set();
  for (const p of parts) {
    if (p.kind === 'gnd' || p.kind === 'vcc' || IGNORED_KINDS.has(p.kind) || VIRTUAL_KINDS.has(p.kind)) continue;
    for (const t of p.terminals ?? []) { const n = termNet.get(key(p.id, t)); if (n != null) islandsWithParts.add(islandNo(n)); }
  }
  const postIslands = [...new Set([...islandSupply.keys()])].filter(i => islandsWithParts.has(i)).sort((a, b) => a - b);
  postIslands.forEach((isl, nth) => {
    if (!gndNets.has(isl)) gndNets.set(isl, fresh());
    for (const [volts, net] of [...islandSupply.get(isl)].sort((a, b) => a[0] - b[0])) {
      const id = `supply_${String(volts).replace('.', 'v')}${nth === 0 ? '' : `_i${nth + 1}`}`;
      const plan = supplyPlan(volts, { wallPlug });
      const packs = emitSupply(id, 'battery', `${plan.volts} V`, plan, net, gndNets.get(isl));
      supplies.push({ part: id, volts: plan.volts, requested: volts, name: plan.name, exact: plan.exact, packs,
        island: nth + 1, posts: postsOf.get(`${isl}:${volts}`) ?? [], grounds: postsOf.get(`${isl}:gnd`) ?? [] });
      if (!plan.exact) voltageChanges.push({ part: id, requested: volts, volts: plan.volts, name: plan.name });
    }
  });
  const supplyNets = new Map(); // net → volts, for names and the plate side
  for (const isl of postIslands) for (const [v, n] of islandSupply.get(isl)) supplyNets.set(n, v);
  // the posts' supplies first: placement starts from a supply
  modules.unshift(...modules.splice(own));

  // Off-plate parts become breadboard bridges when the bridge stays simple.
  const reasons = [];
  const resolve = (part, terminal) => find(netOf(part, terminal));
  // One snap-to-pin lead per NET of an off-plate part that reaches the plate.
  // Its pins on one net are joined on the breadboard; a net only between
  // off-plate parts never touches the plate at all.
  const offPlate = new Set([...rejected.map(r => r.part), ...ignored]);
  const plateSide = new Set();
  for (const [k, raw] of termNet) if (!offPlate.has(termPart.get(k))) plateSide.add(find(raw));
  for (const n of supplyNets.keys()) plateSide.add(find(n));
  for (const n of gndNets.values()) plateSide.add(find(n));
  // All off-plate parts share one breadboard, so a net needs ONE lead however
  // many of their pins it has: the others join it there with jumpers.
  const leadNets = new Map(); // net → [{part, kind, terminal}]
  for (const r of rejected) {
    for (const t of r.terminals) {
      const n = resolve(r.part, t);
      if (!plateSide.has(n)) continue;
      if (!leadNets.has(n)) leadNets.set(n, []);
      leadNets.get(n).push({ part: r.part, kind: r.kind, terminal: t });
    }
  }
  const bridgeLeads = leadNets.size;
  const bridged = rejected.length > 0 && rejected.length <= maxBridgeParts && bridgeLeads <= maxBridgeLeads;
  if (rejected.length > 0 && !bridged) {
    for (const r of rejected) reasons.push(`${r.part} (${r.kind}): ${r.reason}`);
    if (rejected.length <= maxBridgeParts) {
      reasons.push(`${bridgeLeads} bridge leads to the breadboard; at most ${maxBridgeLeads} keep it easy to build`);
    }
  }
  if (bridged) {
    for (const taps of leadNets.values()) {
      const [first] = taps;
      externals.push({ part: first.part, kind: first.kind, terminal: first.terminal, role: 'bridge',
        taps: taps.map(({ part, kind, terminal }) => ({ part, kind, terminal })) });
    }
  }

  // Final net numbering: dense 1..N over the union-find roots in use.
  const dense = new Map();
  const denseOf = (raw) => {
    const r = find(raw);
    if (!dense.has(r)) dense.set(r, dense.size + 1);
    return dense.get(r);
  };
  for (const m of modules) {
    for (const t of Object.keys(m.terminals)) {
      m.terminals[t] = denseOf(m.raw ? m.raw[t] : netOf(m.part, t));
    }
  }
  for (const e of externals) e.net = denseOf(netOf(e.part, e.terminal));

  const names = new Map();
  for (const [raw, d] of dense) {
    let name = netName.get(raw) ?? null;
    for (const n of gndNets.values()) if (raw === find(n)) name = 'GND';
    for (const [n, v] of supplyNets) if (raw === find(n)) name = `+${v}V`;
    names.set(d, name ?? `N${d}`);
  }

  return {
    modules, externals, supplies, voltageChanges, chains, rejected, ignored,
    netNames: names,
    convertible: reasons.length === 0 && modules.length > 0,
    reasons: modules.length === 0 ? ['nothing to put on a plate'] : reasons,
    bridged,
  };
}
