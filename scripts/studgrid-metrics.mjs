#!/usr/bin/env node
/**
 * Layout quality over a corpus sample: how buildable and readable the plates
 * are, as numbers, so a change to the layout costs can be judged by more than
 * one screenshot.
 *
 *   node scripts/studgrid-metrics.mjs --examples ../lite-work [--step 12] [--json]
 *
 * Per converted circuit: jumpers, pieces, wires, spacers, highest level,
 * studs above level 2, parts not on level 1, parts whose face is covered by
 * a piece above (any piece over a point between or on its snaps), plate area,
 * and time.
 */
import '../test/_setup.js';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { Circuit } from '../src/model/circuit.js';
import { convertToStudGrid } from '../src/model/studgrid/index.js';
import { metricsOf } from '../src/model/studgrid/metrics.js';

export { metricsOf };

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const root = opt('examples', '../lite-work');
const step = Number(opt('step', 12));
const only = opt('only', null); // comma-separated substrings
const quiet = (f) => { const o = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return f(); } finally { console.log = o; console.warn = w; console.error = e; } };

function walk(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e.startsWith('.')) continue;
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (e === 'circuit.json') acc.push(p);
  }
  return acc;
}

const files = only ? walk(root).filter(f => only.split(',').some(o => f.includes(o))) : walk(root).filter((_, i) => i % step === 0);
const rows = [];
let failed = 0, tooLarge = 0;
for (const f of files) {
  let data; try { data = JSON.parse(readFileSync(f, 'utf8')); } catch { continue; }
  const t0 = Date.now();
  let r;
  try {
    const c = quiet(() => Circuit.fromJSON(data));
    r = quiet(() => convertToStudGrid(c.parts, c.resolvedNets, { vcc: data.vcc }));
  } catch { continue; }
  if (r.stage === 'parts') continue;
  if (r.stage === 'size') { tooLarge++; continue; } // stays on the breadboard (STUDGRID_LIMITS)
  if (!r.ok) { failed++; console.log(`FAIL ${path.relative(root, f)}: ${r.stage} ${r.reasons?.[0] ?? ''} (${Date.now() - t0} ms)`); continue; }
  rows.push({ file: path.relative(root, f), ms: Date.now() - t0, ...metricsOf(r.layout) });
}
const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
const avg = (k) => (sum(k) / Math.max(1, rows.length)).toFixed(2);
if (args.includes('--json')) console.log(JSON.stringify(rows, null, 1));
console.log(`circuits ${rows.length} converted, ${failed} layout failures, ${tooLarge} over the size limit (sample step ${step})`);
console.log(`avg jumpers ${avg('jumpers')}  pieces ${avg('pieces')}  wires ${avg('wires')}  spacers ${avg('spacers')}`);
console.log(`avg maxLevel ${avg('maxLevel')}  studs above L2 ${avg('high')}  raised parts ${avg('raisedParts')}  buried parts ${avg('buriedParts')}`);
console.log(`circuits with a jumper ${rows.filter(r => r.jumpers).length}, with level 4 ${rows.filter(r => r.maxLevel >= 4).length}, with a buried part ${rows.filter(r => r.buriedParts).length}`);
console.log(`avg area ${avg('area')}  avg ms ${avg('ms')}  max ms ${Math.max(...rows.map(r => r.ms))}`);
