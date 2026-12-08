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
 * @module
 */

import {
  moduleForKind, realSupplyFor, VIRTUAL_KINDS, EXTERNAL_KINDS, IGNORED_KINDS,
} from './catalogue.js';

const key = (part, terminal) => `${part}.${String(terminal).toLowerCase()}`;

/**
 * @param {Array<object>} parts  circuit parts
 * @param {Array<{id: string, terminals: Array<{part: string, terminal: string}>}>} nets
 * @param {object} [opts]
 * @param {number} [opts.vcc]            circuit-level supply voltage
 * @param {number} [opts.maxBridgeParts] off-plate parts allowed via breadboard bridge leads
 * @param {number} [opts.maxBridgeLeads] connected leads allowed across those bridges
 */
export function extractStudNetlist(parts, nets, opts = {}) {
  const { vcc = 5, maxBridgeParts = 1, maxBridgeLeads = 6 } = opts;

  // ── net ids: union-find over resolved nets, so posts can merge them ──────
  const parent = [];
  const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  const fresh = () => { parent.push(parent.length); return parent.length - 1; };
  fresh(); // id 0 is "no net"

  const termNet = new Map();   // part.terminal → raw net id
  const netName = new Map();   // raw id → engine name
  for (const net of nets) {
    const id = fresh();
    netName.set(id, net.id);
    for (const t of net.terminals) termNet.set(key(t.part, t.terminal), id);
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
  let gndNet = 0;
  const supplyNets = new Map(); // volts → net
  const voltageChanges = [];    // supplies that run at a different voltage than asked
  for (const p of parts) {
    if (IGNORED_KINDS.has(p.kind)) { ignored.push(p.id); continue; }
    const terms = p.terminals ?? [];
    if (p.kind === 'gnd') {
      const n = netOf(p.id, terms[0] ?? 'gnd');
      gndNet ? union(gndNet, n) : (gndNet = n);
      continue;
    }
    if (p.kind === 'vcc') {
      const volts = Number(p.params?.volts ?? vcc);
      const n = netOf(p.id, terms[0] ?? 'vcc');
      supplyNets.has(volts) ? union(supplyNets.get(volts), n) : supplyNets.set(volts, n);
      continue;
    }
    if (VIRTUAL_KINDS.has(p.kind)) continue; // earth: a node, no piece
    const signalSource = p.kind === 'vsource' && p.params?.wave && p.params.wave !== 'dc';
    if (EXTERNAL_KINDS.has(p.kind) || signalSource) {
      for (const t of terms) externals.push({ part: p.id, kind: p.kind, terminal: t, role: 'instrument' });
      continue;
    }
    let mod = moduleForKind(p.kind);
    if (mod.reason) { rejected.push({ part: p.id, kind: p.kind, reason: mod.reason, terminals: terms }); continue; }
    let params = p.params ?? {};
    // The circuit's own DC battery or source becomes a real supply too.
    if ((p.kind === 'battery' || p.kind === 'vsource') && Number.isFinite(Number(params.volts))) {
      const s = realSupplyFor(params.volts);
      if (s.kind === 'usb_supply') mod = moduleForKind('usb_supply');
      if (!s.exact) {
        voltageChanges.push({ part: p.id, requested: s.requested, volts: s.volts, name: s.name });
        params = { ...params, volts: s.volts, requested: s.requested };
      }
      params = { ...params, supplyName: s.name };
    }
    modules.push({
      part: p.id, kind: p.kind, label: p.label || p.declName || p.id, params,
      mod, terminals: Object.fromEntries(mod.snaps.map(([, , t]) => [t, null])),
    });
  }

  // Supply posts need a source: one battery per post voltage, to ground.
  if (supplyNets.size > 0 && !gndNet) gndNet = fresh();
  const supplies = [];
  for (const [volts] of [...supplyNets].sort((a, b) => a[0] - b[0])) {
    const id = `supply_${String(volts).replace('.', 'v')}`;
    const s = realSupplyFor(volts);
    const mod = moduleForKind(s.kind);
    modules.unshift({
      part: id, kind: s.kind, label: `${s.volts} V`, mod, synthetic: true,
      params: { volts: s.volts, requested: volts, supplyName: s.name },
      terminals: { pos: null, neg: null },
    });
    supplies.push({ part: id, volts: s.volts, requested: volts, name: s.name, exact: s.exact });
    if (!s.exact) voltageChanges.push({ part: id, requested: volts, volts: s.volts, name: s.name });
  }

  // Off-plate parts become breadboard bridges when the bridge stays simple.
  const reasons = [];
  const resolve = (part, terminal) => find(netOf(part, terminal));
  const syntheticNet = (m, t) => (t === 'pos' ? supplyNets.get(m.params.requested) : gndNet);
  // Count connected leads (on a net shared with something else) per rejected part.
  const fanout = new Map();
  for (const t of termNet.keys()) {
    const n = find(termNet.get(t));
    fanout.set(n, (fanout.get(n) ?? 0) + 1);
  }
  let bridgeLeads = 0;
  for (const r of rejected) {
    r.leads = r.terminals.filter(t => (fanout.get(resolve(r.part, t)) ?? 0) >= 2);
    bridgeLeads += r.leads.length;
  }
  const bridged = rejected.length > 0 && rejected.length <= maxBridgeParts && bridgeLeads <= maxBridgeLeads;
  if (rejected.length > 0 && !bridged) {
    for (const r of rejected) reasons.push(`${r.part} (${r.kind}): ${r.reason}`);
    if (rejected.length <= maxBridgeParts) {
      reasons.push(`${bridgeLeads} bridge leads to the breadboard; at most ${maxBridgeLeads} keep it easy to build`);
    }
  }
  if (bridged) {
    for (const r of rejected) {
      for (const t of r.leads) externals.push({ part: r.part, kind: r.kind, terminal: t, role: 'bridge' });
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
      m.terminals[t] = denseOf(m.synthetic ? syntheticNet(m, t) : netOf(m.part, t));
    }
  }
  for (const e of externals) e.net = denseOf(netOf(e.part, e.terminal));

  const names = new Map();
  for (const [raw, d] of dense) {
    let name = netName.get(raw) ?? null;
    if (raw === find(gndNet)) name = 'GND';
    for (const [v, n] of supplyNets) if (raw === find(n)) name = `+${v}V`;
    names.set(d, name ?? `N${d}`);
  }

  return {
    modules, externals, supplies, voltageChanges, rejected, ignored,
    netNames: names,
    convertible: reasons.length === 0 && modules.length > 0,
    reasons: modules.length === 0 ? ['nothing to put on a plate'] : reasons,
    bridged,
  };
}
