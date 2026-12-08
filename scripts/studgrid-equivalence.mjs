#!/usr/bin/env node
/**
 * Does the plate BEHAVE like the circuit? End-to-end check through the engine.
 *
 * For each circuit: convert to a plate, rebuild a circuit.json from the plate
 * GEOMETRY (src/model/studgrid/roundtrip.js), then run the original and the
 * rebuilt circuit side by side in the same bw-board engine and compare:
 *
 *   - transient: at t = 1, 10, 100 ms, every part terminal's node voltage
 *     and every part current the engine can determine;
 *   - DC operating point (strict MNA solve, `junctions: 'engine'` so vf-only
 *     diodes/LEDs are solved with the transient's own calibrated card), where
 *     the engine supports every part model in the circuit, plus the static
 *     KCL conservation audit (src/model/operating-point-kcl.js) on the plate;
 *   - with --ngspice: the plate circuit judged by ngspice through the
 *     shipping SPICE exporter (scripts/spice-oracle.mjs judgeCase, pins driven,
 *     every junction on the Shockley route on both sides). Plate == original
 *     in the engine, and plate == ngspice, closes the loop.
 *
 * Tolerance: |a − b| ≤ 1e-6 · max(|a|, |b|) + 1 µV (voltages) or + 1 nA
 * (currents). The absolute floor is solver noise, not physics: a node that
 * floats at DC (behind an open switch) settles through the solver's gmin
 * leakage, and an ideal supply post and a battery module leak differently by
 * tens of nanovolts.
 *
 *   node scripts/studgrid-equivalence.mjs --circuit <circuit.json> [--verbose] [--ngspice]
 *   node scripts/studgrid-equivalence.mjs --examples <dir> [--limit N] [--ngspice]
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
await import(path.join(ROOT, 'test', '_setup.js'));
const { Circuit } = await import(path.join(ROOT, 'src', 'model', 'circuit.js'));
const { convertToStudGrid } = await import(path.join(ROOT, 'src', 'model', 'studgrid', 'index.js'));
const { plateToCircuitJson } = await import(path.join(ROOT, 'src', 'model', 'studgrid', 'roundtrip.js'));
const { auditOperatingPointKcl } = await import(path.join(ROOT, 'src', 'model', 'operating-point-kcl.js'));
const oracle = await import(path.join(ROOT, 'scripts', 'spice-oracle.mjs'));
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const verbose = args.includes('--verbose');
const withNgspice = args.includes('--ngspice') && oracle.haveNgspice();
const SAMPLES_MS = [1, 10, 100];
const close = (k, a, b) => Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b)) + (k.startsWith('V') ? 1e-6 : 1e-9);

function quiet(fn) {
  const { log, warn, error } = console;
  console.log = console.warn = console.error = () => {};
  try { return fn(); } finally { console.log = log; console.warn = warn; console.error = error; }
}

/** part.terminal → net id, for the parts both circuits share. */
function termNets(c) {
  const m = new Map();
  for (const n of c.resolvedNets) for (const t of n.terminals) m.set(`${t.part}.${String(t.terminal).toLowerCase()}`, n.id);
  return m;
}

function readings(c, shared) {
  const nets = termNets(c);
  const out = new Map();
  for (const key of shared) {
    const net = nets.get(key);
    if (net != null) {
      try { const v = c.board.nodeVoltage(net); if (Number.isFinite(v)) out.set(`V ${key}`, v); } catch { /* indeterminate */ }
    }
    const [part, terminal] = key.split('.');
    try { const i = c.board.branchCurrent(part, terminal); if (Number.isFinite(i)) out.set(`I ${key}`, i); } catch { /* indeterminate */ }
  }
  return out;
}

function compare(a, b, label, diffs) {
  let n = 0;
  for (const [k, va] of a) {
    if (!b.has(k)) continue;
    n++;
    const vb = b.get(k);
    if (!close(k, va, vb)) diffs.push(`${label} ${k}: original ${va.toPrecision(6)} plate ${vb.toPrecision(6)}`);
  }
  return n;
}

/**
 * The original with its supply POSTS replaced by the very battery the plate
 * uses, wired in the original's own way. Comparing the plate against THIS
 * isolates the layout: a post (an ideal rail) and a battery module take
 * different solver paths, so post→battery alone shifts a transient by a few
 * parts in 1e5. That shift is reported separately as `supplySwap`.
 */
// The reference: the original with its vcc posts replaced by the plate's
// batteries. A post reaches its circuit either by wires or by being seated
// on a breadboard rail; dropping it and rewriting only the wires left every
// rail-fed bench unpowered (lab-555-vco read 0 V everywhere). So each
// battery is also tied, by wire, to a real part terminal on the post's
// resolved net, and likewise to ground.
const PASSIVE = new Set(['vcc', 'gnd', 'earth', 'breadboard', 'meter', 'light_path']);
function withBatteryForPosts(data, supplies, resolvedNets = [], voltageChanges = []) {
  // The circuit's own sources that the plate runs at a pack voltage.
  const changed = new Map(voltageChanges.map(c => [c.part, c.volts]));
  if (changed.size) {
    data = { ...data, parts: (data.parts ?? []).map(p => changed.has(p.id) ? { ...p, params: { ...p.params, volts: changed.get(p.id) } } : p) };
  }
  if (supplies.length === 0) return data;
  const kindOf = new Map((data.parts ?? []).map(p => [p.id, p.kind]));
  const anchorOn = id => {
    const net = resolvedNets.find(n => n.terminals.some(t => t.part === id));
    return net?.terminals.find(t => !PASSIVE.has(kindOf.get(t.part)));
  };
  const vccs = new Map((data.parts ?? []).filter(p => p.kind === 'vcc')
    .map(p => [p.id, `supply_${String(Number(p.params?.volts ?? data.vcc ?? 5)).replace('.', 'v')}`]));
  const gnd = (data.parts ?? []).find(p => p.kind === 'gnd');
  const parts = (data.parts ?? []).filter(p => p.kind !== 'vcc');
  const wires = (data.wires ?? []).map(w => {
    const out = { ...w };
    if (vccs.has(w.from)) { out.from = vccs.get(w.from); out.fromTerminal = 'pos'; }
    if (typeof w.to === 'string' && vccs.has(w.to)) { out.to = vccs.get(w.to); out.toTerminal = 'pos'; }
    return out;
  });
  for (const [post, battery] of vccs) {
    const a = anchorOn(post);
    if (a) wires.push({ from: battery, fromTerminal: 'pos', to: a.part, toTerminal: a.terminal });
  }
  for (const s of supplies) {
    parts.push({ id: s.part, kind: 'vsource', params: { volts: s.volts, rInternal: 0 }, x: 0, y: 0, rotation: 0 });
    if (gnd) {
      wires.push({ from: s.part, fromTerminal: 'neg', to: gnd.id, toTerminal: 'gnd' });
      const g = anchorOn(gnd.id);
      if (g) wires.push({ from: s.part, fromTerminal: 'neg', to: g.part, toTerminal: g.terminal });
    }
  }
  // Chips read the circuit's vcc as their rail: give them the plate's.
  const rail = supplies.find(s => s.requested === Number(data.vcc ?? 5));
  return { ...data, parts, wires, ...(rail ? { vcc: rail.volts } : {}) };
}

function transientDiffs(dataA, dataB, shared, label, diffs) {
  let n = 0;
  for (const ms of SAMPLES_MS) {
    const a = quiet(() => Circuit.fromJSON(dataA));
    const b = quiet(() => Circuit.fromJSON(dataB));
    quiet(() => { a.board.advanceTo(BigInt(ms) * 1_000_000n); b.board.advanceTo(BigInt(ms) * 1_000_000n); });
    n += compare(readings(a, shared), readings(b, shared), `${label}t=${ms}ms`, diffs);
  }
  return n;
}

export function checkFile(file) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const orig = quiet(() => Circuit.fromJSON(data));
  const conv = convertToStudGrid(orig.parts, orig.resolvedNets, { vcc: data.vcc });
  if (!conv.ok) return { status: 'not-converted', reason: conv.reasons[0] };
  const { circuit: rebuiltJson, conventionJoins } = plateToCircuitJson(data, orig.resolvedNets, conv);
  const plate = quiet(() => Circuit.fromJSON(rebuiltJson));

  // A source built as holders in series keeps its id on the FIRST holder,
  // whose − is the join to the next one: not the original's − node.
  const chained = new Set(Object.keys(conv.netlist.chains ?? {}));
  const shared = [...termNets(orig).keys()].filter(k => {
    const [part, terminal] = k.split('.');
    if (chained.has(part) && terminal === 'neg') return false;
    return plate.parts.some(p => p.id === part) && orig.parts.find(p => p.id === part)?.kind !== 'gnd';
  });
  const diffs = [];
  let compared = 0;

  // Strict DC operating point, where both solve, and KCL on the plate's.
  let op = 'unsupported', kcl = 'not-run';
  try {
    const ra = quiet(() => orig.board.operatingPoint({ junctions: 'engine' }));
    const rb = quiet(() => plate.board.operatingPoint({ junctions: 'engine' }));
    if (ra?.converged && rb?.converged) {
      op = 'compared';
      compared += compare(readings(orig, shared), readings(plate, shared), 'op', diffs);
      kcl = auditOperatingPointKcl(plate, rb).status;
      if (kcl === 'fail') diffs.push('op KCL audit fails on the plate circuit');
    } else op = 'no-convergence';
  } catch (e) { op = `unsupported: ${String(e.message).replace(/^operatingPoint: /, '').slice(0, 90)}`; }

  // ngspice judges the plate circuit through the shipping exporter.
  let ngspice = 'not-run';
  if (withNgspice) {
    const dir = mkdtempSync(path.join(tmpdir(), 'studgrid-oracle-'));
    try {
      const j = quiet(() => oracle.judgeCase(path.basename(path.dirname(file)), rebuiltJson, dir, { drivePins: true }));
      ngspice = j.ok ? `agrees (${j.compared} values)` : 'DISAGREES';
      if (!j.ok) diffs.push(...j.lines.filter(l => /FAIL|differ|disagree/i.test(l)).slice(0, 3).map(l => `ngspice: ${l.trim()}`));
    } catch (e) { ngspice = `error: ${String(e.message).slice(0, 90)}`; }
    finally { rmSync(dir, { recursive: true, force: true }); }
  }

  // Transient at the sample times. Each sample advances FRESH circuits
  // straight to its time: in bw-board at da447ee8, reading branchCurrent and
  // then advancing a vcc-post circuit returns the stale earlier current on
  // later reads (node voltages do update). Fresh boards keep that engine
  // cache out of the comparison.
  let transient = 'compared';
  const supplySwap = [];
  try {
    const reference = withBatteryForPosts(data, conv.netlist.supplies, orig.resolvedNets, conv.netlist.voltageChanges);
    compared += transientDiffs(reference, rebuiltJson, shared, '', diffs);
    if (reference !== data) transientDiffs(data, reference, shared, 'posts→battery ', supplySwap);
  } catch (e) { transient = `engine: ${e.message.slice(0, 120)}`; }

  return {
    status: diffs.length ? 'DIFFERS' : (compared ? 'equivalent' : 'nothing-compared'),
    compared, op, kcl, ngspice, transient, diffs, conventionJoins, supplySwap,
  };
}

function walk(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e.startsWith('.')) continue;
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (e === 'circuit.json') acc.push(p);
  }
  return acc;
}

if (opt('--circuit')) {
  const r = checkFile(opt('--circuit'));
  console.log(JSON.stringify(verbose ? r : { ...r, diffs: r.diffs?.slice(0, 10), conventionJoins: r.conventionJoins?.length }, null, 1));
  process.exit(r.status === 'DIFFERS' ? 1 : 0);
}
if (opt('--examples')) {
  const files = walk(opt('--examples')).sort().slice(0, Number(opt('--limit') ?? Infinity));
  const tally = {};
  let values = 0, ops = 0, kclPass = 0, spiceAgree = 0;
  for (const f of files) {
    let r;
    try { r = checkFile(f); } catch (e) { r = { status: 'crash', reason: e.message }; }
    tally[r.status] = (tally[r.status] ?? 0) + 1;
    values += r.compared ?? 0;
    if (r.op === 'compared') ops++;
    if (r.kcl === 'pass') kclPass++;
    if (String(r.ngspice).startsWith('agrees')) spiceAgree++;
    if (r.status === 'DIFFERS' || r.status === 'crash' || (r.transient && r.transient !== 'compared')) {
      console.error(r.status, path.relative(opt('--examples'), f), r.transient ?? '', (r.diffs ?? [r.reason]).slice(0, 3));
    }
  }
  console.log(JSON.stringify({ files: files.length, ...tally, valuesCompared: values, dcOperatingPointsCompared: ops, plateKclPass: kclPass, ngspiceAgrees: spiceAgree }, null, 1));
}
