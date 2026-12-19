#!/usr/bin/env node
/**
 * Schematic READABILITY scorer — the axis no existing gate measures.
 *
 * docs/SCHEMATIC-AUDIT.md gates electrical TRUTH (no invented, dropped or
 * merged connection) and all its classes read 0. The drawings are still poor,
 * because a truthful drawing can be a bad explanation: a motor, its flyback
 * diode and its driver transistor drawn as three islands joined by the label
 * "N04" is correct and unreadable. This script counts what a reviewer
 * complains about, so a layout change becomes a number that moves.
 *
 * Every metric is a COUNT of a nameable defect, not a weighted aesthetic
 * score, so a regression points at drawings and a reviewer can check it:
 *
 *   islands        non-power symbol whose every connection is a label (no copper);
 *                  pins on power-port nets do not count, a port is a connection
 *   lonePower      vcc/gnd symbol whose only pin carries a label (VCC—[VCC])
 *   brokenPairs    net of exactly two pins drawn as labels, not one wire
 *   railLabels     text labels on a supply/ground net (power PORTS do not count:
 *                  they are the convention this metric asks for)
 *   autoNames      labels like N04 — a name the reader cannot interpret
 *   crossings      proper X crossings between different nets' copper
 *   bends          corners in drawn copper
 *   textOnCopper   text box overlapping copper that is not its own leader
 *   leaderEndNear  foreign copper within 6px of a label leader's free end,
 *                  which reads as the leader continuing into that wire
 *   textOnText     two text boxes overlapping
 *   textOnBody     text box overlapping another symbol's body
 *   truncated      generic box whose kind name was cut to 9 characters
 *   gndHigh        ground symbol drawn in the upper half of the sheet
 *   vccLow         supply symbol drawn in the lower half of the sheet
 *
 * Usage:
 *   node scripts/schematic-readability.mjs [--dir EXAMPLES] [--out FILE.jsonl] [--top N]
 *
 * The geometry conventions below (font sizes, label offsets, body boxes)
 * mirror src/model/schematic-svg.js. If that renderer changes its text
 * placement, change them here in the same commit.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kindCaption } from '../src/model/schematic-symbols.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');

const POWER_KINDS = new Set(['vcc', 'gnd', 'vsource']);
const GND_KINDS = new Set(['gnd']);
const VCC_KINDS = new Set(['vcc']);
const CHAR_W = 0.6; // monospace advance, in font-size units

const key = (x, y) => Math.round(x) + ',' + Math.round(y);

/** All drawn copper of one projection as [{net, a, b}] axis-aligned segments. */
function copperOf(proj) {
  const segs = [];
  for (const w of proj.wires) {
    const polys = w.segments
      ? w.segments
      : [[{ x: w.trunk.x, y: w.trunk.y1 }, { x: w.trunk.x, y: w.trunk.y2 }], ...(w.stubs || [])];
    for (const s of polys) {
      for (let i = 0; i + 1 < s.length; i++) segs.push({ net: w.netId, a: s[i], b: s[i + 1] });
    }
  }
  return segs;
}

function onSeg(p, s, tol = 0.5) {
  const minX = Math.min(s.a.x, s.b.x) - tol, maxX = Math.max(s.a.x, s.b.x) + tol;
  const minY = Math.min(s.a.y, s.b.y) - tol, maxY = Math.max(s.a.y, s.b.y) + tol;
  if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) return false;
  const horiz = Math.abs(s.a.y - s.b.y) < tol, vert = Math.abs(s.a.x - s.b.x) < tol;
  return horiz || vert;
}

function properCross(s, t) {
  const sh = s.a.y === s.b.y, th = t.a.y === t.b.y;
  if (sh === th) return false;
  const h = sh ? s : t, v = sh ? t : s;
  const x = v.a.x, y = h.a.y;
  const inH = x > Math.min(h.a.x, h.b.x) && x < Math.max(h.a.x, h.b.x);
  const inV = y > Math.min(v.a.y, v.b.y) && y < Math.max(v.a.y, v.b.y);
  return inH && inV;
}

const boxHit = (a, b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

function segBox(s, pad = 0.6) {
  return {
    x1: Math.min(s.a.x, s.b.x) - pad, x2: Math.max(s.a.x, s.b.x) + pad,
    y1: Math.min(s.a.y, s.b.y) - pad, y2: Math.max(s.a.y, s.b.y) + pad,
  };
}

function textBox(x, y, s, size, anchor) {
  const w = String(s).length * size * CHAR_W;
  const x1 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
  return { x1, x2: x1 + w, y1: y - size * 0.75, y2: y + size * 0.2 };
}

/** Symbol body box and every text it draws, in sheet coordinates. */
function symbolGeometry(s) {
  const generic = !!s.generic;
  let halfH = 14, labelY = -24;
  if (generic) {
    const perSide = Math.max(1, s.pinsPerSide || Math.ceil((s.pins || []).length / 2));
    halfH = Math.max(20, ((perSide - 1) * 18) / 2 + 16);
    labelY = Math.min(labelY, -halfH - 6);
  }
  const body = generic
    ? { x1: s.x - 26, x2: s.x + 26, y1: s.y - halfH, y2: s.y + halfH }
    : { x1: s.x - 18, x2: s.x + 18, y1: s.y - 14, y2: s.y + 14 };
  const texts = [];
  const nx = s.x + (s.labelAt ? s.labelAt.dx : 0), ny = s.y + (s.labelAt ? s.labelAt.dy : labelY);
  if (s.label) texts.push({ own: s.id, kind: 'name', box: textBox(nx, ny, s.label, 9, 'middle') });
  if (generic) {
    for (const line of kindCaption(s.kind)) {
      texts.push({ own: s.id, kind: 'kind', inBody: true, box: textBox(s.x, s.y - halfH + line.dy, line.text, line.size, 'middle') });
    }
  }
  // Truncated: the caption lines, joined, are not the whole kind name -- or
  // a line is wider than the 52px box it is drawn in (checked from the text,
  // not trusted from the helper that sized it).
  const lines = generic ? kindCaption(s.kind) : [];
  const cut = generic && lines.map(l => l.text).join('') !== String(s.kind);
  const overflow = lines.some(l => l.text.length * l.size * CHAR_W > 52);
  return { body, texts, truncated: generic && (cut || overflow) };
}

export function scoreSchematic(proj) {
  const segs = copperOf(proj);
  const syms = proj.symbols;
  const m = {
    symbols: syms.length, nets: 0, labels: proj.netLabels.length,
    islands: 0, lonePower: 0, brokenPairs: 0, railLabels: 0, autoNames: 0,
    crossings: 0, bends: 0, textOnCopper: 0, leaderEndNear: 0, textOnText: 0, textOnBody: 0,
    truncated: 0, gndHigh: 0, vccLow: 0,
    area: proj.width * proj.height,
  };

  // Which pins touch copper, which nets are labelled.
  const pinsByNet = new Map();
  for (const s of syms) for (const p of s.pins || []) {
    if (!p.netId) continue;
    if (!pinsByNet.has(p.netId)) pinsByNet.set(p.netId, []);
    pinsByNet.get(p.netId).push({ sym: s, pin: p });
  }
  m.nets = [...pinsByNet.values()].filter(v => v.length >= 2).length;
  const segsByNet = new Map();
  for (const s of segs) {
    if (!segsByNet.has(s.net)) segsByNet.set(s.net, []);
    segsByNet.get(s.net).push(s);
  }
  const pinHasCopper = (p) => (segsByNet.get(p.netId) || []).some(s => onSeg(p, s));
  const labelledNets = new Set(proj.netLabels.map(l => l.netId));

  // Supply nets: those holding a power-kind part's pin.
  const powerNets = new Set();
  for (const s of syms) if (POWER_KINDS.has(s.kind)) for (const p of s.pins || []) if (p.netId) powerNets.add(p.netId);
  for (const l of proj.netLabels) if (l.port) powerNets.add(l.netId);

  // A pin on a net drawn as power ports IS connected, by convention: a lone
  // MCU whose only joined pins are gnd and gnd2 is not an island.
  const portNets = new Set(proj.netLabels.filter(l => l.port).map(l => l.netId));
  for (const s of syms) {
    const live = (s.pins || []).filter(p => p.netId && !portNets.has(p.netId) &&
      (pinsByNet.get(p.netId) || []).length >= 2);
    if (live.length === 0) continue;
    const anyCopper = live.some(pinHasCopper);
    if (anyCopper) continue;
    if (POWER_KINDS.has(s.kind)) m.lonePower++;
    else m.islands++;
  }
  for (const [net, pins] of pinsByNet) {
    if (powerNets.has(net)) continue; // supply nets are ports by convention, not broken pairs
    if (pins.length === 2 && labelledNets.has(net) && !(segsByNet.get(net) || []).length) m.brokenPairs++;
  }
  for (const l of proj.netLabels) {
    if (powerNets.has(l.netId) && !l.port) m.railLabels++;
    if (/^N\d+$/.test(l.text)) m.autoNames++;
  }

  // Crossings between nets; bends as shared endpoints within one net.
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      if (segs[i].net !== segs[j].net && properCross(segs[i], segs[j])) m.crossings++;
    }
  }
  for (const [, list] of segsByNet) {
    const ends = new Map();
    for (const s of list) for (const p of [s.a, s.b]) {
      const k = key(p.x, p.y);
      if (!ends.has(k)) ends.set(k, { h: 0, v: 0 });
      const e = ends.get(k);
      if (s.a.y === s.b.y) e.h++; else e.v++;
    }
    for (const e of ends.values()) if (e.h > 0 && e.v > 0) m.bends++;
  }

  // Text: symbol names, kind captions, net labels.
  const geo = syms.map(s => ({ s, ...symbolGeometry(s) }));
  const texts = [];
  for (const g of geo) {
    if (g.truncated) m.truncated++;
    texts.push(...g.texts);
  }
  for (const l of proj.netLabels) {
    if (l.port === 'gnd' && l.text === 'GND') continue; // glyph only, no text drawn
    texts.push({
      own: null, net: l.netId, kind: 'net', leader: { a: { x: l.x1, y: l.y1 }, b: { x: l.x2, y: l.y2 } },
      box: textBox(l.x, l.y, l.text, 6.5, l.anchor),
    });
  }
  for (const l of proj.netLabels) {
    const near = (s) => l.x2 >= Math.min(s.a.x, s.b.x) - 6 && l.x2 <= Math.max(s.a.x, s.b.x) + 6 &&
      l.y2 >= Math.min(s.a.y, s.b.y) - 6 && l.y2 <= Math.max(s.a.y, s.b.y) + 6;
    if (segs.some(s => s.net !== l.netId && near(s))) m.leaderEndNear++;
  }
  for (const t of texts) {
    if (t.inBody) continue;
    if (segs.some(s => boxHit(t.box, segBox(s)))) m.textOnCopper++;
    if (geo.some(g => g.s.id !== t.own && boxHit(t.box, g.body))) m.textOnBody++;
  }
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      if (texts[i].own && texts[i].own === texts[j].own) continue;
      if (boxHit(texts[i].box, texts[j].box)) m.textOnText++;
    }
  }

  // Power orientation: ground belongs low, supply high.
  const ys = syms.map(s => s.y).sort((a, b) => a - b);
  const midY = ys.length ? (ys[0] + ys[ys.length - 1]) / 2 : 0;
  if (ys.length > 2) {
    for (const s of syms) {
      if (GND_KINDS.has(s.kind) && s.y < midY) m.gndHigh++;
      if (VCC_KINDS.has(s.kind) && s.y > midY) m.vccLow++;
    }
  }
  return m;
}

/** The defect total a ranking uses; area and raw counts are context, not defects. */
export const DEFECT_KEYS = ['islands', 'lonePower', 'brokenPairs', 'railLabels', 'autoNames',
  'crossings', 'textOnCopper', 'leaderEndNear', 'textOnText', 'textOnBody', 'truncated', 'gndHigh', 'vccLow'];

function* circuitFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) yield* circuitFiles(p);
    else if (/^circuit(?:[.-][^/]*)?\.json$/i.test(name)) yield p;
  }
}

/**
 * Score every circuit under `dir`. The caller must already have imported
 * test/_setup.js (the engine), exactly as the corpus gates do.
 */
export async function scoreCorpus(dir) {
  const { Circuit } = await import(path.join(ROOT, 'src', 'model', 'circuit.js'));
  const { projectSchematic } = await import(path.join(ROOT, 'src', 'model', 'schematic-projection.js'));
  const rows = [];
  const failed = [];
  for (const file of circuitFiles(dir)) {
    try {
      const c = Circuit.fromJSON(JSON.parse(readFileSync(file, 'utf8')));
      const proj = projectSchematic(c.parts, c.resolvedNets);
      if (!proj.symbols.length) continue;
      const m = scoreSchematic(proj);
      m.defects = DEFECT_KEYS.reduce((a, k) => a + m[k], 0);
      rows.push({ file: path.relative(dir, file), ...m });
    } catch (e) {
      failed.push({ file: path.relative(dir, file), error: String(e && e.message || e) });
    }
  }
  return { rows, failed };
}

/** Per-metric corpus totals, the quantity the ratchet holds. */
export function totalsOf(rows) {
  const out = {};
  for (const k of DEFECT_KEYS) out[k] = rows.reduce((a, r) => a + r[k], 0);
  out.defectFree = rows.filter(r => r.defects === 0).length;
  out.circuits = rows.length;
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const dir = opt('--dir', process.env.EXAMPLES_DIR);
  if (!dir) throw new Error('--dir <examples> or EXAMPLES_DIR is required');
  const out = opt('--out', null);
  const top = Number(opt('--top', 15));
  const ratchetOut = opt('--write-ratchet', null);

  await import(path.join(ROOT, 'test', '_setup.js'));
  const { rows, failed } = await scoreCorpus(dir);
  if (out) writeFileSync(out, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  if (ratchetOut) {
    const corpusSha = JSON.parse(readFileSync(path.join(ROOT, 'docs', 'schematic-baselines', 'CORPUS.json'), 'utf8')).corpusSha;
    writeFileSync(ratchetOut, JSON.stringify({ corpusSha, totals: totalsOf(rows) }, null, 2) + '\n');
  }

  const sum = k => rows.reduce((a, r) => a + r[k], 0);
  const hit = k => rows.filter(r => r[k] > 0).length;
  console.log(`circuits scored ${rows.length}, failed to load ${failed.length}`);
  console.log('metric'.padEnd(14), 'circuits'.padStart(9), 'total'.padStart(8));
  for (const k of [...DEFECT_KEYS, 'bends']) {
    console.log(k.padEnd(14), String(hit(k)).padStart(9), String(sum(k)).padStart(8));
  }
  const clean = rows.filter(r => r.defects === 0).length;
  console.log(`defect-free drawings: ${clean} / ${rows.length}`);
  console.log(`\nworst ${top} per symbol (defects / symbols):`);
  for (const r of [...rows].sort((a, b) => b.defects / b.symbols - a.defects / a.symbols).slice(0, top)) {
    console.log(`  ${(r.defects / r.symbols).toFixed(1).padStart(5)}  ${r.file}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
