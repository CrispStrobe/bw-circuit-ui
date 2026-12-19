#!/usr/bin/env node
/**
 * Golden schematic checker: is a hand-drawn reference ELECTRICALLY the same
 * circuit as the corpus file it claims to draw?
 *
 * A golden (docs/schematic-goldens/*.golden.json, format in that folder's
 * README) is what a person would draw for one circuit. It is only useful as a
 * reference if it is TRUE, so this recovers connectivity from the drawing's
 * GEOMETRY alone (wire vertices, T-junctions, junction dots, power ports by
 * kind+name, net labels by text) and compares the resulting partition of
 * drawn pins with the engine's `resolvedNets`. The golden's own `netId` tags
 * are never used to connect anything; they are checked against the geometry.
 *
 * Checks, every one fatal:
 *   (sha)   source file sha256 matches the golden's `source.sha256`
 *   (sym)   every symbol the projection draws is in the golden, except vcc/gnd
 *           parts, which may be omitted in favour of power ports
 *   (pin)   every stored pin lies where the symbol's placement + rotation +
 *           mirror puts it, and the golden draws exactly the pins the app
 *           draws (pin-local offsets are taken from projectSchematic, so the
 *           golden and the app agree on which terminals are visible and where
 *           they sit on the unrotated symbol)
 *   (geo)   wires orthogonal; no zero-length or collinear-overlapping
 *           segments; no wire end left dangling; no wire through a pin; no
 *           wire through a symbol body; a dot at every T / 3-way meeting;
 *           no dot where nothing branches; ports and labels touch copper
 *   (net)   the geometric groups partition the live drawn pins exactly as
 *           resolvedNets does: no split net, no merged nets, no live pin
 *           left unconnected, no dead pin connected
 *   (pwr)   gnd ports only on the ground net (a gnd part's net, or the
 *           implicit-ground net the projection derives), vcc ports only on a
 *           net holding a vcc part; an omitted vcc/gnd part's net carries a
 *           port of its kind
 *   (tag)   every wire / junction / port / label netId equals the net its
 *           geometry actually lands on
 *
 * Usage:
 *   node scripts/golden-check.mjs [--dir EXAMPLES] [golden.json ...]
 *   node scripts/golden-check.mjs --mutate move-wire-end|drop-junction|rotate-symbol|relabel|short
 *     applies ONE in-memory mutation to each golden; every golden must then
 *     FAIL (exit 0 only if all mutants are caught). This is the proof that
 *     the checker can see the defects it claims to.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(here, '..');
export const GOLDEN_DIR = path.join(ROOT, 'docs', 'schematic-goldens');
const DEFAULT_EXAMPLES = path.join(ROOT, '..', 'lite-work', 'overlay', 'scratch-gui', 'examples');

await import(path.join(ROOT, 'test', '_setup.js'));
const { Circuit, resetIds } = await import(path.join(ROOT, 'src', 'model', 'circuit.js'));
const { projectSchematic } = await import(path.join(ROOT, 'src', 'model', 'schematic-projection.js'));
const { shapeFor, artCopper } = await import(path.join(ROOT, 'src', 'model', 'schematic-symbols.js'));

const EPS = 0.01;
const PIN_HALF = 30;   // schematic-projection.js
const PIN_PITCH = 18;  // schematic-projection.js
const POWER_PART_KINDS = new Set(['vcc', 'gnd']);

export function examplesDir(cli) {
  return cli || process.env.EXAMPLES_DIR || DEFAULT_EXAMPLES;
}

export function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

/** Load a circuit exactly as scripts/schematic-readability.mjs does. */
export function loadCircuit(file) {
  resetIds();
  const c = Circuit.fromJSON(JSON.parse(readFileSync(file, 'utf8')));
  const proj = projectSchematic(c.parts, c.resolvedNets);
  const electrical = c.parts.filter(p => p.kind !== 'breadboard' && p.kind !== 'meter');
  const ids = new Set(electrical.map(p => p.id));
  const netSize = new Map();
  const netParts = new Map();
  for (const n of c.resolvedNets) {
    const ts = n.terminals.filter(t => ids.has(t.part));
    netSize.set(n.id, ts.length);
    netParts.set(n.id, ts);
  }
  const kindOf = new Map(electrical.map(p => [p.id, p.kind]));
  // The projection's implicit-ground rule, restated here rather than read
  // back from its output: older projections emit a `__implicit_gnd__`
  // symbol, newer ones a port, and the golden must not care which.
  let implicitGroundNet = null;
  if (!electrical.some(p => p.kind === 'gnd')) {
    const n = c.resolvedNets.find(n => n.terminals.some(t => t.terminal === 'neg' && kindOf.get(t.part) === 'vsource'));
    implicitGroundNet = n ? n.id : null;
  }
  // vcc/gnd posts, whether or not this projection still draws them.
  const powerParts = electrical.filter(p => POWER_PART_KINDS.has(p.kind)).map(p => ({
    id: p.id, kind: p.kind,
    nets: c.resolvedNets.filter(n => n.terminals.some(t => t.part === p.id)).map(n => n.id),
  }));
  return { c, proj, netSize, netParts, kindOf, implicitGroundNet, powerParts };
}

// ── symbol geometry ────────────────────────────────────────────────────────

/** Apply mirror (x → −x) then clockwise rotation (SVG, y down), then translate. */
export function xform(g, lx, ly) {
  let x = g.mirror ? -lx : lx;
  let y = ly;
  const r = ((g.rot || 0) % 360 + 360) % 360;
  const [cx, cy] = r === 0 ? [x, y] : r === 90 ? [-y, x] : r === 180 ? [-x, -y] : [y, -x];
  return { x: g.x + cx, y: g.y + cy };
}

/** Rotate a side name the same way xform rotates a point. */
export function xformSide(g, side) {
  const v = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }[side] || [0, 0];
  const p = xform({ ...g, x: 0, y: 0 }, v[0], v[1]);
  const rx = Math.round(p.x), ry = Math.round(p.y);
  return rx < 0 ? 'left' : rx > 0 ? 'right' : ry < 0 ? 'top' : 'bottom';
}

/**
 * Symbol-local pins for a golden symbol: the projection's own offsets, or,
 * for a generic box only, the golden's `pinLayout` (a reordering of the SAME
 * pins onto the box's two sides, on the projection's 18px pitch).
 */
export function localPins(projSym, gSym) {
  if (gSym.pinLayout) {
    const L = gSym.pinLayout.left || [], R = gSym.pinLayout.right || [];
    const slots = Math.max(L.length, R.length, 1);
    const out = [];
    const place = (names, side) => names.forEach((name, i) => {
      if (name == null) return;
      out.push({ name, side, x: side === 'left' ? -PIN_HALF : PIN_HALF, y: (i - (slots - 1) / 2) * PIN_PITCH });
    });
    place(L, 'left');
    place(R, 'right');
    return out;
  }
  // A placement-flipped two-terminal part (stage 4) is the same part turned
  // 180 degrees; the golden's model is the unflipped pinout.
  const m = projSym.flipped ? -1 : 1;
  const unflip = { left: 'right', right: 'left' };
  return projSym.pins.map(p => ({ name: p.name, side: projSym.flipped ? (unflip[p.side] ?? p.side) : p.side,
    x: m * (p.x - projSym.x), y: p.y - projSym.y }));
}

/** Half height of a generic box, as schematic-svg.js computes it. */
export function genericHalfH(projSym, gSym) {
  const perSide = gSym.pinLayout
    ? Math.max((gSym.pinLayout.left || []).length, (gSym.pinLayout.right || []).length, 1)
    : Math.max(1, projSym.pinsPerSide || Math.ceil(projSym.pins.length / 2));
  return Math.max(20, ((perSide - 1) * PIN_PITCH) / 2 + 16);
}

/** Local body box (excluding lead stubs), for the wire-through-body check. */
export function localBody(projSym, gSym) {
  if (projSym.generic) {
    const h = genericHalfH(projSym, gSym);
    return { x1: -26, x2: 26, y1: -h, y2: h };
  }
  const art = shapeFor(projSym.kind, projSym.params || {});
  const pts = artCopper(art).flat().filter(p => Math.abs(p.x) <= 20 && Math.abs(p.y) <= 20);
  if (!pts.length) return { x1: -10, x2: 10, y1: -10, y2: 10 };
  return {
    x1: Math.min(...pts.map(p => p.x)) + 1, x2: Math.max(...pts.map(p => p.x)) - 1,
    y1: Math.min(...pts.map(p => p.y)) + 1, y2: Math.max(...pts.map(p => p.y)) - 1,
  };
}

function sheetBox(g, b) {
  const c = [xform(g, b.x1, b.y1), xform(g, b.x2, b.y2)];
  return { x1: Math.min(c[0].x, c[1].x), x2: Math.max(c[0].x, c[1].x), y1: Math.min(c[0].y, c[1].y), y2: Math.max(c[0].y, c[1].y) };
}

// ── the check ──────────────────────────────────────────────────────────────

const K = (x, y) => `${Math.round(x * 100) / 100},${Math.round(y * 100) / 100}`;
const fmt = (k) => `(${k})`;
const near = (a, b) => Math.abs(a - b) <= EPS;

function interior(p, s) {
  // strictly inside an axis-aligned segment, not at an end
  if (near(s.a.y, s.b.y) && near(p.y, s.a.y)) {
    return p.x > Math.min(s.a.x, s.b.x) + EPS && p.x < Math.max(s.a.x, s.b.x) - EPS;
  }
  if (near(s.a.x, s.b.x) && near(p.x, s.a.x)) {
    return p.y > Math.min(s.a.y, s.b.y) + EPS && p.y < Math.max(s.a.y, s.b.y) - EPS;
  }
  return false;
}

function segCrossesBox(s, b) {
  if (near(s.a.y, s.b.y)) {
    const y = s.a.y;
    return y > b.y1 && y < b.y2 && Math.max(s.a.x, s.b.x) > b.x1 && Math.min(s.a.x, s.b.x) < b.x2;
  }
  const x = s.a.x;
  return x > b.x1 && x < b.x2 && Math.max(s.a.y, s.b.y) > b.y1 && Math.min(s.a.y, s.b.y) < b.y2;
}

/**
 * Check one golden. Returns {errors: string[], stats}.
 * @param {object} golden parsed golden JSON
 * @param {string} examples corpus root
 */
export function checkGolden(golden, examples) {
  const errors = [];
  const err = (cls, msg) => errors.push(`[${cls}] ${msg}`);
  const file = path.join(examples, golden.source.path);
  if (!existsSync(file)) { err('sha', `source missing: ${file}`); return { errors, stats: {} }; }
  const sha = sha256(file);
  if (sha !== golden.source.sha256) err('sha', `source sha256 ${sha.slice(0, 16)}… != golden ${String(golden.source.sha256).slice(0, 16)}…`);

  const { proj, netSize, netParts, kindOf, implicitGroundNet, powerParts } = loadCircuit(file);
  const projById = new Map(proj.symbols.map(s => [s.id, s]));
  const gById = new Map();
  for (const g of golden.symbols) {
    if (gById.has(g.id)) err('sym', `symbol ${g.id} drawn twice`);
    gById.set(g.id, g);
  }
  const omitted = new Set((golden.omitted || []).map(o => o.id));

  // (sym) coverage
  for (const s of proj.symbols) {
    if (s.id === '__implicit_gnd__') continue;
    if (gById.has(s.id)) continue;
    if (omitted.has(s.id) && POWER_PART_KINDS.has(s.kind)) continue;
    err('sym', `projection draws ${s.id} (${s.kind}) but the golden neither draws nor may omit it`);
  }
  for (const id of omitted) {
    if (!POWER_PART_KINDS.has(kindOf.get(id))) err('sym', `omitted ${id} is not a vcc/gnd part`);
    if (gById.has(id)) err('sym', `${id} is both drawn and omitted`);
  }

  // (pin) placement
  const pins = []; // {ref, key, x, y, netId, live, sym}
  for (const g of golden.symbols) {
    const ps = projById.get(g.id);
    if (!ps || g.id === '__implicit_gnd__') { err('sym', `golden symbol ${g.id} is not a projected part`); continue; }
    if (g.kind && g.kind !== ps.kind) err('sym', `${g.id}: golden says kind ${g.kind}, circuit says ${ps.kind}`);
    if (![0, 90, 180, 270].includes(g.rot || 0)) err('pin', `${g.id}: rot ${g.rot} not in 0/90/180/270`);
    if (g.pinLayout && !ps.generic) err('pin', `${g.id}: pinLayout only allowed on a generic box`);
    const local = localPins(ps, g);
    const want = new Map(local.map(p => [p.name.toLowerCase(), p]));
    const appNames = new Set(ps.pins.map(p => p.name.toLowerCase()));
    if (want.size !== appNames.size || [...appNames].some(n => !want.has(n))) {
      err('pin', `${g.id}: pinLayout names {${[...want.keys()]}} != app pins {${[...appNames]}}`);
    }
    const got = new Map((g.pins || []).map(p => [String(p.name).toLowerCase(), p]));
    for (const [n, lp] of want) {
      const at = xform(g, lp.x, lp.y);
      const gp = got.get(n);
      if (!gp) { err('pin', `${g.id}.${lp.name}: not drawn (expected at ${at.x},${at.y})`); continue; }
      if (!near(gp.x, at.x) || !near(gp.y, at.y)) {
        err('pin', `${g.id}.${lp.name}: stored at (${gp.x},${gp.y}) but placement+rot implies (${at.x},${at.y})`);
      }
      const pp = ps.pins.find(p => p.name.toLowerCase() === n);
      const netId = pp ? pp.netId : null;
      pins.push({ ref: `${g.id}.${lp.name}`, key: K(at.x, at.y), x: at.x, y: at.y, netId,
        live: !!netId && (netSize.get(netId) || 0) >= 2 });
    }
    for (const n of got.keys()) if (!want.has(n)) err('pin', `${g.id}.${n}: drawn but the app draws no such pin`);
  }

  // (geo) segments
  const segs = [];
  (golden.wires || []).forEach((w, wi) => {
    const pts = w.points || [];
    if (pts.length < 2) err('geo', `wire #${wi} (${w.netId}) has <2 points`);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = { x: pts[i][0], y: pts[i][1] }, b = { x: pts[i + 1][0], y: pts[i + 1][1] };
      if (near(a.x, b.x) && near(a.y, b.y)) { err('geo', `wire #${wi} (${w.netId}) zero-length segment at ${K(a.x, a.y)}`); continue; }
      if (!near(a.x, b.x) && !near(a.y, b.y)) err('geo', `wire #${wi} (${w.netId}) diagonal ${K(a.x, a.y)}→${K(b.x, b.y)}`);
      segs.push({ a, b, wi, net: w.netId, ka: K(a.x, a.y), kb: K(b.x, b.y), first: i === 0, last: i + 2 === pts.length });
    }
  });
  // collinear overlap
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const s = segs[i], t = segs[j];
    const sh = near(s.a.y, s.b.y), th = near(t.a.y, t.b.y);
    if (sh !== th) continue;
    if (sh && near(s.a.y, t.a.y)) {
      const lo = Math.max(Math.min(s.a.x, s.b.x), Math.min(t.a.x, t.b.x));
      const hi = Math.min(Math.max(s.a.x, s.b.x), Math.max(t.a.x, t.b.x));
      if (hi - lo > EPS) err('geo', `wires #${s.wi} (${s.net}) and #${t.wi} (${t.net}) overlap on y=${s.a.y} x=${lo}..${hi}`);
    } else if (!sh && near(s.a.x, t.a.x)) {
      const lo = Math.max(Math.min(s.a.y, s.b.y), Math.min(t.a.y, t.b.y));
      const hi = Math.min(Math.max(s.a.y, s.b.y), Math.max(t.a.y, t.b.y));
      if (hi - lo > EPS) err('geo', `wires #${s.wi} (${s.net}) and #${t.wi} (${t.net}) overlap on x=${s.a.x} y=${lo}..${hi}`);
    }
  }

  // union-find over point keys
  const parent = new Map();
  const find = (k) => { if (!parent.has(k)) parent.set(k, k); while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
  for (const s of segs) union(s.ka, s.kb);

  // point features
  const at = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  const pinAt = new Map(); for (const p of pins) { at(pinAt, p.key, p); find(p.key); }
  const ports = golden.powerPorts || [];
  const portAt = new Map(); for (const p of ports) { at(portAt, K(p.x, p.y), p); find(K(p.x, p.y)); }
  const labels = golden.netLabels || [];
  const labelAt = new Map(); for (const l of labels) { at(labelAt, K(l.x, l.y), l); find(K(l.x, l.y)); }
  const dots = new Map(); for (const j of golden.junctions || []) { dots.set(K(j.x, j.y), j); find(K(j.x, j.y)); }
  const ends = new Map(); for (const s of segs) { ends.set(s.ka, (ends.get(s.ka) || 0) + 1); ends.set(s.kb, (ends.get(s.kb) || 0) + 1); }

  const keys = new Set([...ends.keys(), ...pinAt.keys(), ...portAt.keys(), ...labelAt.keys(), ...dots.keys()]);
  const pt = (k) => { const [x, y] = k.split(',').map(Number); return { x, y }; };
  for (const k of keys) {
    const p = pt(k);
    const through = segs.filter(s => interior(p, s));
    const nEnds = ends.get(k) || 0, nPins = (pinAt.get(k) || []).length, nPorts = (portAt.get(k) || []).length;
    const hasDot = dots.has(k), hasLabel = labelAt.has(k);
    const deg = nEnds + 2 * through.length + nPins + nPorts;
    const terminates = nEnds + nPins + nPorts > 0;
    for (const s of through) {
      if (nPins) { err('geo', `wire #${s.wi} (${s.net}) runs THROUGH pin ${pinAt.get(k).map(q => q.ref).join('/')} at ${fmt(k)}`); continue; }
      if (nEnds || nPorts) {
        if (hasDot) union(k, s.ka);
        else err('geo', `T-junction without dot at ${fmt(k)}: an end meets wire #${s.wi} (${s.net}) mid-segment`);
      } else if (hasDot) {
        union(k, s.ka); // dot on a crossing: a four-way join, deliberately drawn
      } else if (hasLabel) {
        union(k, s.ka); // label sitting on a wire
      }
    }
    if (hasDot && deg < 3) err('geo', `stray junction dot at ${fmt(k)} (only ${deg} conductor(s) meet)`);
    if (!hasDot && terminates && deg >= 3) err('geo', `missing junction dot at ${fmt(k)} (${deg} conductors meet)`);
    if (nEnds > 0 && deg === 1 && !hasLabel) err('geo', `dangling wire end at ${fmt(k)}`);
    if (nPorts && deg - nPorts < 1) err('geo', `power port ${portAt.get(k).map(q => q.name).join('/')} at ${fmt(k)} touches nothing`);
    if (hasLabel && deg < 1) err('geo', `net label ${labelAt.get(k).map(q => q.text).join('/')} at ${fmt(k)} touches nothing`);
  }
  // body crossings
  for (const g of golden.symbols) {
    const ps = projById.get(g.id); if (!ps) continue;
    const box = sheetBox(g, localBody(ps, g));
    for (const s of segs) if (segCrossesBox(s, box)) err('geo', `wire #${s.wi} (${s.net}) crosses the body of ${g.id}`);
  }

  // name-based joins
  const byName = new Map();
  for (const p of ports) {
    if (!['gnd', 'vcc'].includes(p.kind)) err('pwr', `power port kind ${p.kind} not gnd|vcc`);
    at(byName, `port:${p.kind}:${p.name}`, K(p.x, p.y));
  }
  for (const l of labels) at(byName, `label:${l.text}`, K(l.x, l.y));
  for (const ks of byName.values()) for (const k of ks.slice(1)) union(ks[0], k);

  // (net) partition
  const groupNets = new Map(); // root -> Set(netId) from live pins
  const groupPins = new Map();
  for (const p of pins) {
    const r = find(p.key);
    at(groupPins, r, p);
    if (p.live) { if (!groupNets.has(r)) groupNets.set(r, new Set()); groupNets.get(r).add(p.netId); }
  }
  const netGroups = new Map();
  for (const p of pins) if (p.live) { if (!netGroups.has(p.netId)) netGroups.set(p.netId, new Map()); const m = netGroups.get(p.netId); at(m, find(p.key), p.ref); }
  for (const [net, m] of netGroups) {
    if (m.size > 1) err('net', `net ${net} drawn as ${m.size} disconnected pieces: ${[...m.values()].map(v => '{' + v.join(' ') + '}').join(' ')}`);
  }
  for (const [r, nets] of groupNets) {
    if (nets.size > 1) err('net', `false connection: one drawn conductor joins nets ${[...nets].join(' + ')} (pins ${(groupPins.get(r) || []).map(q => q.ref).join(' ')})`);
  }
  const groupHasOther = (r, self) => (groupPins.get(r) || []).some(q => q !== self)
    || ports.some(p => find(K(p.x, p.y)) === r) || labels.some(l => find(K(l.x, l.y)) === r)
    || segs.some(s => find(s.ka) === r);
  for (const p of pins) {
    const r = find(p.key);
    if (p.live && !groupHasOther(r, p)) err('net', `live pin ${p.ref} (net ${p.netId}) is drawn connected to nothing`);
    if (!p.live && groupHasOther(r, p)) err('net', `pin ${p.ref} has no connection in the circuit but the drawing connects it`);
  }
  const netOfRoot = (r) => { const s = groupNets.get(r); return s && s.size === 1 ? [...s][0] : null; };

  // (pwr) + (tag)
  const netKinds = (net) => new Set((netParts.get(net) || []).map(t => kindOf.get(t.part)));
  for (const p of ports) {
    const net = netOfRoot(find(K(p.x, p.y)));
    if (!net) { err('pwr', `power port ${p.kind}:${p.name} at (${p.x},${p.y}) reaches no drawn pin`); continue; }
    if (p.kind === 'gnd' && !netKinds(net).has('gnd') && net !== implicitGroundNet) err('pwr', `gnd port on ${net}, which is not the ground net`);
    if (p.kind === 'vcc' && !netKinds(net).has('vcc')) err('pwr', `vcc port on ${net}, which holds no vcc part`);
    if (p.netId !== net) err('tag', `power port ${p.name} at (${p.x},${p.y}) tagged ${p.netId}, lands on ${net}`);
  }
  for (const pp of powerParts) {
    if (gById.has(pp.id)) continue;   // drawn as a symbol: the partition covers it
    for (const net of pp.nets) {
      if ((netSize.get(net) || 0) < 2) continue;
      const ok = ports.some(p => p.kind === pp.kind && netOfRoot(find(K(p.x, p.y))) === net);
      if (!ok) err('pwr', `${pp.id} (${pp.kind}) is not drawn and its net ${net} carries no ${pp.kind} port`);
    }
  }
  if (implicitGroundNet && pins.some(p => p.netId === implicitGroundNet && p.live)) {
    if (!ports.some(p => p.kind === 'gnd' && netOfRoot(find(K(p.x, p.y))) === implicitGroundNet)) {
      err('pwr', `implicit ground net ${implicitGroundNet} is drawn without a gnd port`);
    }
  }
  (golden.wires || []).forEach((w, wi) => {
    if (!w.points || !w.points.length) return;
    const root = find(K(w.points[0][0], w.points[0][1]));
    const net = netOfRoot(root);
    if (!net) {
      const n = groupNets.get(root);
      err('tag', n && n.size > 1 ? `wire #${wi} (${w.netId}) is part of a conductor joining ${n.size} nets`
        : `wire #${wi} (${w.netId}) reaches no drawn live pin`);
    }
    else if (net !== w.netId) err('tag', `wire #${wi} tagged ${w.netId}, lands on ${net}`);
  });
  for (const j of golden.junctions || []) {
    const net = netOfRoot(find(K(j.x, j.y)));
    if (net !== j.netId) err('tag', `junction (${j.x},${j.y}) tagged ${j.netId}, lands on ${net}`);
  }
  for (const l of labels) {
    const net = netOfRoot(find(K(l.x, l.y)));
    if (net !== l.netId) err('tag', `label ${l.text} at (${l.x},${l.y}) tagged ${l.netId}, lands on ${net}`);
  }

  const liveNets = new Set(pins.filter(p => p.live).map(p => p.netId));
  return {
    errors,
    stats: {
      symbols: golden.symbols.length, pins: pins.length, liveNets: liveNets.size,
      wires: (golden.wires || []).length, segments: segs.length, junctions: dots.size,
      ports: ports.length, labels: labels.length,
    },
  };
}

// ── mutations (for proving the checker) ───────────────────────────────────

export const MUTATIONS = {
  /** Pull the last point of the first wire 6px back along its segment. */
  'move-wire-end': (g) => {
    const w = (g.wires || []).find(w => w.points.length >= 2);
    if (!w) return null;
    const n = w.points.length, a = w.points[n - 2], b = w.points[n - 1];
    const dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1]);
    const len = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    const d = Math.min(6, len / 2);
    w.points[n - 1] = [b[0] - dx * d, b[1] - dy * d];
    return `wire ${w.netId}: end (${b}) -> (${w.points[n - 1]})`;
  },
  /** Delete the first junction dot. */
  'drop-junction': (g) => {
    if (!(g.junctions || []).length) return null;
    const j = g.junctions.shift();
    return `dropped junction (${j.x},${j.y}) ${j.netId}`;
  },
  /** Turn the first rotatable non-generic symbol by 180 degrees. */
  'rotate-symbol': (g) => {
    const s = g.symbols.find(s => !s.pinLayout) || g.symbols[0];
    s.rot = ((s.rot || 0) + 180) % 360;
    return `rotated ${s.id} to ${s.rot}`;
  },
  /** Add an L-shaped wire joining two pins of DIFFERENT nets: a false connection. */
  'short': (g) => {
    const pins = g.symbols.flatMap(s => (s.pins || []).map(p => ({ ...p, ref: `${s.id}.${p.name}` })));
    const tag = (p) => (g.wires || []).find(w => w.points.some(q => q[0] === p.x && q[1] === p.y))?.netId
      || (g.powerPorts || []).find(q => q.x === p.x && q.y === p.y)?.netId
      || (g.netLabels || []).find(q => q.x === p.x && q.y === p.y)?.netId;
    const a = pins.find(p => tag(p));
    const b = a && pins.find(p => tag(p) && tag(p) !== tag(a));
    if (!b) return null;
    g.wires.push({ netId: tag(a), points: [[a.x, a.y], [b.x, a.y], [b.x, b.y]].filter((q, i, arr) => i === 0 || q[0] !== arr[i - 1][0] || q[1] !== arr[i - 1][1]) });
    return `wire ${a.ref} -> ${b.ref}`;
  },
  /** Rename one net label to another net's label text. */
  'relabel': (g) => {
    const ls = g.netLabels || [];
    const a = ls[0];
    const b = a && ls.find(l => l.netId !== a.netId);
    if (!b) return null;
    const old = a.text; a.text = b.text;
    return `label ${old} -> ${b.text}`;
  },
};

// ── CLI ────────────────────────────────────────────────────────────────────

export function goldenFiles(args) {
  const named = args.filter(a => a.endsWith('.json'));
  if (named.length) return named.map(f => path.resolve(f));
  return readdirSync(GOLDEN_DIR).filter(f => f.endsWith('.golden.json')).sort().map(f => path.join(GOLDEN_DIR, f));
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const examples = examplesDir(opt('--dir'));
  const mutate = opt('--mutate');
  if (mutate && !MUTATIONS[mutate]) { console.error(`unknown mutation ${mutate}; have ${Object.keys(MUTATIONS)}`); process.exit(2); }
  const files = goldenFiles(args.filter((a, i) => !['--dir', '--mutate'].includes(args[i - 1])));
  let bad = 0, caught = 0, applicable = 0;
  for (const f of files) {
    const golden = JSON.parse(readFileSync(f, 'utf8'));
    const name = path.basename(f).replace(/\.golden\.json$/, '');
    if (mutate) {
      const what = MUTATIONS[mutate](golden);
      if (!what) { console.log(`n/a   ${name}: mutation ${mutate} not applicable`); continue; }
      applicable++;
      const { errors } = checkGolden(golden, examples);
      if (errors.length) {
        caught++;
        console.log(`CAUGHT ${name}: ${what}  (${errors.length} error(s))`);
        for (const e of args.includes('--verbose') ? errors : errors.slice(0, 1)) console.log(`        ${e}`);
      }
      else console.log(`MISSED ${name}: ${what} -- checker still passes`);
      continue;
    }
    const { errors, stats } = checkGolden(golden, examples);
    const st = Object.entries(stats).map(([k, v]) => `${k} ${v}`).join(', ');
    if (errors.length) { bad++; console.log(`FAIL ${name} (${errors.length})  ${st}`); for (const e of errors) console.log(`     ${e}`); }
    else console.log(`ok   ${name}  ${st}`);
  }
  if (mutate) {
    console.log(`\nmutation ${mutate}: caught ${caught} / ${applicable} applicable`);
    process.exit(caught === applicable && applicable > 0 ? 0 : 1);
  }
  console.log(`\n${files.length - bad} / ${files.length} goldens electrically equivalent`);
  process.exit(bad ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
