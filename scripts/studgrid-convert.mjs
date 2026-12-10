#!/usr/bin/env node
/**
 * Convert circuit.json files to Stud Grid plate layouts.
 *
 *   node scripts/studgrid-convert.mjs --circuit <circuit.json> [--out DIR]
 *       → <name>.studgrid.json + .studgrid.svg + .plate-circuit.json (the plate
 *         rebuilt as a circuit, for bwc), and a summary line
 *   node scripts/studgrid-convert.mjs --examples <dir> [--out DIR] [--limit N]
 *       → converts every <dir>/**\/circuit.json and prints corpus statistics
 *
 * Every successful layout has passed verifyLayout; a layout that does not is
 * counted as a failure, never written as a success.
 */
import { mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
await import(path.join(ROOT, 'test', '_setup.js'));
const { Circuit } = await import(path.join(ROOT, 'src', 'model', 'circuit.js'));
const { convertToStudGrid, renderStudGridSvg } = await import(path.join(ROOT, 'src', 'model', 'studgrid', 'index.js'));
const { plateToCircuitJson } = await import(path.join(ROOT, 'src', 'model', 'studgrid', 'roundtrip.js'));

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const outDir = opt('--out');
const limit = Number(opt('--limit') ?? Infinity);

function quiet(fn) {
  const { log, warn } = console;
  console.log = () => {}; console.warn = () => {};
  try { return fn(); } finally { console.log = log; console.warn = warn; }
}

function convertFile(file) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const circuit = quiet(() => Circuit.fromJSON(data));
  const t0 = performance.now();
  const r = convertToStudGrid(circuit.parts, circuit.resolvedNets, { vcc: data.vcc ?? circuit.vcc });
  r.ms = performance.now() - t0;
  // The plate rebuilt as an ordinary circuit, from plate geometry alone, so
  // every bwc instrument (op --kcl, measure, convert --to spice) can run on it.
  if (r.ok) r.plateCircuit = plateToCircuitJson(data, circuit.resolvedNets, r).circuit;
  return r;
}

function write(r, name) {
  if (!outDir || !r.layout) return;
  mkdirSync(outDir, { recursive: true });
  const { netlist, ...rest } = r;
  writeFileSync(path.join(outDir, `${name}.studgrid.json`), JSON.stringify({
    ok: r.ok, stage: r.stage, reasons: r.reasons, bom: r.bom, layout: r.layout,
    nets: Object.fromEntries(netlist.netNames),
  }, null, 1));
  writeFileSync(path.join(outDir, `${name}.studgrid.svg`), renderStudGridSvg(r.layout));
  if (r.plateCircuit) writeFileSync(path.join(outDir, `${name}.plate-circuit.json`), JSON.stringify(r.plateCircuit, null, 1));
  void rest;
}

function walk(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e.startsWith('.')) continue;
    const p = path.join(dir, e);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else if (e === 'circuit.json') acc.push(p);
  }
  return acc;
}

if (opt('--circuit')) {
  const file = opt('--circuit');
  const r = convertFile(file);
  const name = path.basename(path.dirname(file));
  write(r, name);
  console.log(JSON.stringify({ ok: r.ok, stage: r.stage, reasons: r.reasons, plate: r.layout && `${r.layout.w}x${r.layout.h}`, bom: r.bom, ms: Math.round(r.ms) }, null, 1));
  process.exit(r.ok ? 0 : 1);
}

if (opt('--examples')) {
  const files = walk(opt('--examples')).sort().slice(0, limit);
  const stats = { total: 0, done: 0, parts: 0, size: 0, layout: 0, verify: 0, crashed: 0 };
  const why = new Map();
  const plates = new Map();
  let wires = 0, jumpers = 0, spacers = 0, ms = 0, slowest = [0, ''];
  for (const f of files) {
    stats.total++;
    const name = path.relative(opt('--examples'), path.dirname(f)).replaceAll('/', '__');
    let r;
    try { r = convertFile(f); } catch (e) { stats.crashed++; console.error('CRASH', f, e.stack); continue; }
    stats[r.stage]++;
    ms += r.ms;
    if (r.ms > slowest[0]) slowest = [r.ms, name];
    if (r.stage === 'parts') for (const x of r.netlist.rejected) why.set(x.kind, (why.get(x.kind) ?? 0) + 1);
    if (r.stage === 'verify') console.error('VERIFY FAIL', f, r.reasons.slice(0, 3));
    if (r.stage === 'layout') console.error('LAYOUT FAIL', f, r.reasons);
    if (r.ok) {
      const k = `${r.layout.w}x${r.layout.h}`;
      plates.set(k, (plates.get(k) ?? 0) + 1);
      for (const pc of r.layout.pieces) { if (pc.type === 'wire') wires++; if (pc.type === 'jumper') jumpers++; }
      spacers += r.layout.spacers.length;
      write(r, name);
    }
  }
  console.log(JSON.stringify({
    ...stats, plates: Object.fromEntries(plates),
    perLayout: stats.done ? { wires: +(wires / stats.done).toFixed(2), jumpers: +(jumpers / stats.done).toFixed(3), spacers: +(spacers / stats.done).toFixed(2) } : null,
    msTotal: Math.round(ms), slowest: [Math.round(slowest[0]), slowest[1]],
    rejectedKinds: Object.fromEntries([...why].sort((a, b) => b[1] - a[1]).slice(0, 40)),
  }, null, 1));
}
