#!/usr/bin/env node
/**
 * Precompute Stud Grid plates for a set of circuits (the gallery examples), so
 * the Plate view shows them without converting (src/model/studgrid/precomputed.js,
 * docs/STUDGRID.md "Precomputed plates").
 *
 *   node scripts/studgrid-precompute.mjs --examples <dir> --out <dir> [--workers 3]
 *   node scripts/studgrid-precompute.mjs --manifest <file.json> --out <dir>
 *       [--timeout 900] [--only name,name] [--limit N]
 *
 *   --examples  every <dir>/**\/circuit.json; its name is the path of its folder
 *   --manifest  JSON: [{name, file}] or {circuits: [{name, file}]}; files
 *               relative to the manifest
 *   --workers   worker processes (default 3)
 *   --timeout   seconds one circuit may take before its worker is killed and
 *               the circuit recorded as failed (default 900)
 *
 * Writes, under --out:
 *   plates/<key>.json  one compact entry per distinct circuit:
 *                      {key, converterVersion, ok, stage, reasons, layout?, bom?, metrics}
 *                      refusals (over the size limit, no module, no layout) too
 *   index.json         {converterVersion, limits, source, circuits: {name: {key, status, stage, reasons?, ms}}, summary}
 *
 * Resumable: a circuit whose plates/<key>.json already exists for the current
 * converter version is not converted again (status "cached"). Failures
 * (errors, timeouts) are not stored as plates, so a rerun retries them.
 *
 * Every stored plate is also served back through adoptPrecomputed (the
 * designer's hit path) before it counts, so a plate the designer would refuse
 * is a failure here, not a silent miss there.
 */
import { fork } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');

const quiet = (f) => {
  const o = console.log, w = console.warn, e = console.error;
  console.log = console.warn = console.error = () => {};
  try { return f(); } finally { console.log = o; console.warn = w; console.error = e; }
};

const writeAtomic = (file, text) => {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
};

// ───────────────────────────── child: one worker process ─────────────────────
if (process.argv.includes('--child')) {
  await import(path.join(ROOT, 'test', '_setup.js'));
  const { Circuit } = await import(path.join(ROOT, 'src', 'model', 'circuit.js'));
  const { convertToStudGrid } = await import(path.join(ROOT, 'src', 'model', 'studgrid', 'index.js'));
  const { plateInput, plateCacheKey, packPlate, adoptPrecomputed, STUDGRID_CONVERTER_VERSION } =
    await import(path.join(ROOT, 'src', 'model', 'studgrid', 'precomputed.js'));
  const { metricsOf } = await import(path.join(ROOT, 'src', 'model', 'studgrid', 'metrics.js'));
  const platesDir = process.argv[process.argv.indexOf('--child') + 1];

  const run = ({ name, file }) => {
    let input, key;
    try {
      const data = JSON.parse(readFileSync(file, 'utf8'));
      const circuit = quiet(() => Circuit.fromJSON(data));
      input = plateInput(circuit);
      key = plateCacheKey(input.parts, input.nets, input.opts);
    } catch (e) {
      return { name, status: 'error', stage: 'load', reasons: [String(e?.message ?? e)] };
    }
    const out = path.join(platesDir, `${key}.json`);
    if (existsSync(out)) {
      try {
        const entry = JSON.parse(readFileSync(out, 'utf8'));
        if (entry.converterVersion === STUDGRID_CONVERTER_VERSION && entry.key === key) {
          return { name, key, status: 'cached', ok: entry.ok, stage: entry.stage, reasons: entry.reasons, ms: entry.metrics?.ms ?? null };
        }
      } catch { /* unreadable: convert again */ }
    }
    const t0 = performance.now();
    let r;
    try {
      r = quiet(() => convertToStudGrid(input.parts, input.nets, input.opts));
    } catch (e) {
      return { name, key, status: 'error', stage: 'convert', reasons: [String(e?.message ?? e)], ms: Math.round(performance.now() - t0) };
    }
    const ms = Math.round(performance.now() - t0);
    const metrics = { ms, modules: r.netlist?.modules?.length ?? null, ...(r.ok ? metricsOf(r.layout) : {}) };
    const entry = packPlate(key, r, metrics);
    const text = JSON.stringify(entry);
    // The designer's hit path, on exactly the bytes it will be served.
    const t1 = performance.now();
    const back = quiet(() => adoptPrecomputed(JSON.parse(text), key, input));
    entry.metrics.adoptMs = Math.round(performance.now() - t1);
    if (!back || back.ok !== entry.ok) {
      return { name, key, status: 'error', stage: 'adopt', reasons: ['the stored plate is not accepted by adoptPrecomputed'], ms };
    }
    writeAtomic(out, JSON.stringify(entry));
    return { name, key, status: r.ok ? 'converted' : 'refused', ok: r.ok, stage: r.stage, reasons: r.ok ? undefined : r.reasons, ms, adoptMs: entry.metrics.adoptMs };
  };

  process.on('message', (task) => {
    let res;
    try { res = run(task); } catch (e) { res = { name: task.name, status: 'error', stage: 'worker', reasons: [String(e?.message ?? e)] }; }
    process.send(res);
  });
  process.send({ ready: true });
} else {
  await main();
}

// ───────────────────────────── parent ────────────────────────────────────────
function walk(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e.startsWith('.')) continue;
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (e === 'circuit.json') acc.push(p);
  }
  return acc;
}

function sourceInfo() {
  const git = (...a) => { try { return execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8' }).trim(); } catch { return null; } };
  let bwBoard = null;
  try {
    const lock = JSON.parse(readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
    bwBoard = lock.packages?.['node_modules/bw-board']?.resolved ?? null;
  } catch { /* no lock */ }
  return { bwCircuitUi: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), bwBoard, node: process.version };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
  const outDir = opt('out');
  if (!outDir || (!opt('examples') && !opt('manifest'))) {
    console.error('usage: studgrid-precompute.mjs (--examples DIR | --manifest FILE) --out DIR [--workers N] [--timeout S]');
    process.exit(2);
  }
  const workers = Math.max(1, Number(opt('workers', 3)));
  const timeoutMs = Number(opt('timeout', 900)) * 1000;
  const only = opt('only', null)?.split(',');
  const limit = Number(opt('limit', Infinity));

  let tasks;
  if (opt('examples')) {
    const root = path.resolve(opt('examples'));
    tasks = walk(root).map(file => ({ name: path.relative(root, path.dirname(file)) || path.basename(root), file }));
  } else {
    const mf = path.resolve(opt('manifest'));
    const m = JSON.parse(readFileSync(mf, 'utf8'));
    tasks = (Array.isArray(m) ? m : m.circuits).map(t => ({ name: t.name, file: path.resolve(path.dirname(mf), t.file) }));
  }
  if (only) tasks = tasks.filter(t => only.some(o => t.name.includes(o)));
  tasks = tasks.sort((a, b) => a.name.localeCompare(b.name)).slice(0, limit);
  // Biggest first: the slow ones start early and the tail is short.
  const queue = [...tasks].sort((a, b) => statSync(b.file).size - statSync(a.file).size);

  const platesDir = path.join(outDir, 'plates');
  mkdirSync(platesDir, { recursive: true });
  const indexFile = path.join(outDir, 'index.json');
  const { STUDGRID_CONVERTER_VERSION } = await import(path.join(ROOT, 'src', 'model', 'studgrid', 'precomputed.js'));
  const { STUDGRID_LIMITS } = await import(path.join(ROOT, 'src', 'model', 'studgrid', 'index.js'));
  const source = sourceInfo();
  const results = {};
  const started = Date.now();
  let done = 0;

  const writeIndex = (final) => {
    const circuits = Object.fromEntries(Object.entries(results).sort(([a], [b]) => a.localeCompare(b)));
    writeAtomic(indexFile, JSON.stringify({
      converterVersion: STUDGRID_CONVERTER_VERSION, limits: STUDGRID_LIMITS, source,
      generatedAt: new Date().toISOString(), complete: final && done === tasks.length,
      total: tasks.length, done, circuits, summary: summarize(results),
    }, null, 1));
  };

  console.log(`studgrid-precompute: ${tasks.length} circuits, ${workers} workers, converter v${STUDGRID_CONVERTER_VERSION}, out ${outDir}`);
  const record = (res) => {
    const { name, ...rest } = res;
    results[name] = rest;
    done++;
    const why = res.reasons?.length && res.status !== 'converted' ? ` — ${res.reasons[0]}` : '';
    console.log(`[${done}/${tasks.length}] ${res.status.padEnd(9)} ${String(res.ms ?? '-').padStart(6)} ms  ${name}${res.stage && res.status !== 'converted' ? ` (${res.stage})` : ''}${why}`);
    if (done % 10 === 0) writeIndex(false);
  };

  await new Promise((resolve) => {
    let live = 0;
    const spawn = () => {
      const child = fork(fileURLToPath(import.meta.url), ['--child', platesDir], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      live++;
      let task = null, timer = null;
      const next = () => {
        task = queue.shift() ?? null;
        if (!task) { child.kill(); return; }
        timer = setTimeout(() => {
          record({ name: task.name, status: 'timeout', stage: 'timeout', reasons: [`over ${timeoutMs / 1000} s`], ms: timeoutMs });
          task = null;
          child.kill('SIGKILL');
        }, timeoutMs);
        child.send(task);
      };
      child.on('message', (m) => {
        if (m.ready) { next(); return; }
        clearTimeout(timer);
        if (task) record(m);
        next();
      });
      child.on('exit', (code, signal) => {
        clearTimeout(timer);
        live--;
        if (task) record({ name: task.name, status: 'error', stage: 'worker', reasons: [`worker exited (${signal ?? code})`] });
        if (queue.length) spawn();
        else if (live === 0) resolve();
      });
    };
    for (let i = 0; i < Math.min(workers, queue.length); i++) spawn();
    if (!queue.length) resolve();
  });

  writeIndex(true);
  const s = summarize(results);
  console.log(`\ndone in ${((Date.now() - started) / 1000).toFixed(0)} s`);
  console.log(JSON.stringify(s, null, 1));
}

function summarize(results) {
  const rows = Object.values(results);
  const by = (st) => rows.filter(r => r.status === st);
  const okRows = rows.filter(r => r.ok === true);
  const refusedRows = rows.filter(r => r.ok === false && (r.status === 'refused' || r.status === 'cached'));
  const reasons = {};
  for (const r of refusedRows) {
    // "12 plate modules; …" → "N plate modules; …": count kinds, not circuits.
    const k = `${r.stage}: ${String(r.reasons?.[0] ?? '').replace(/\d+(\.\d+)?/g, 'N')}`;
    reasons[k] = (reasons[k] ?? 0) + 1;
  }
  const timed = rows.filter(r => Number.isFinite(r.ms) && r.status !== 'timeout');
  const max = timed.reduce((m, r) => (r.ms > (m?.ms ?? -1) ? r : m), null);
  return {
    circuits: rows.length,
    converted: okRows.length,
    refused: refusedRows.length,
    refusedByStage: Object.fromEntries(['parts', 'size', 'layout', 'verify'].map(st => [st, refusedRows.filter(r => r.stage === st).length])),
    refusalReasons: Object.fromEntries(Object.entries(reasons).sort((a, b) => b[1] - a[1])),
    failed: by('error').length + by('timeout').length,
    timeouts: by('timeout').length,
    cachedThisRun: by('cached').length,
    distinctKeys: new Set(rows.map(r => r.key).filter(Boolean)).size,
    totalConvertMs: timed.reduce((s, r) => s + r.ms, 0),
    maxConvertMs: max?.ms ?? null,
    maxConvertCircuit: max ? Object.entries(results).find(([, v]) => v === max)?.[0] ?? null : null,
  };
}
