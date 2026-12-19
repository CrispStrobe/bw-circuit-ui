#!/usr/bin/env node
/**
 * Render golden schematics (docs/schematic-goldens/*.golden.json) to SVG/PNG
 * with the SAME symbol artwork the app draws (schematic-symbols.js shapeFor,
 * generic labelled box as schematic-svg.js draws it), rotated by SVG
 * transform, and render the CURRENT auto-layout of the same circuit beside
 * it through scripts/render-schematic.mjs, so a reviewer compares like with
 * like.
 *
 * Usage:
 *   node scripts/golden-render.mjs [--dir EXAMPLES] [--out DIR] [--no-auto] [golden.json ...]
 *
 * Writes <out>/<name>.golden.svg/.png and <out>/<name>.auto.svg/.png.
 * PNGs via `rsvg-convert -b white -w 1400` when rsvg-convert is on PATH.
 *
 * Deliberate differences from the app renderer, all in text, none in art:
 *   - the generic box's kind caption is printed in full (the app cuts it to
 *     9 characters; the readability plan calls that a defect);
 *   - every text is drawn upright in sheet space at its transformed anchor,
 *     so a rotated resistor's value does not read sideways;
 *   - power ports are a stem + bar (vcc) or stem + three bars (gnd) at the
 *     pin, i.e. the app's vcc/gnd artwork without its 30px horizontal lead.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ROOT, examplesDir, goldenFiles, loadCircuit, xform, xformSide, localPins, genericHalfH,
} from './golden-check.mjs';

const { shapeFor } = await import(path.join(ROOT, 'src', 'model', 'schematic-symbols.js'));

const STROKE = '#1e293b', LABEL = '#64748b', NETLABEL = '#0f5132';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtOhms = (v) => (v >= 1e6 ? (v / 1e6) + 'M' : v >= 1e3 ? (v / 1e3) + 'k' : String(v)) + 'Ω';
const fmtFarads = (v) => (v >= 1e-6 ? (v * 1e6) + 'µF' : v >= 1e-9 ? (v * 1e9) + 'nF' : (v * 1e12) + 'pF');
const text = (x, y, s, { size = 8, anchor = 'middle', fill = LABEL, weight = '' } = {}) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-family="monospace" fill="${fill}" stroke="none"${weight ? ` font-weight="${weight}"` : ''}>${esc(s)}</text>`;

function valueOf(art, params) {
  if (!art) return '';
  if (art.value === 'ohms' && params.ohms != null) return fmtOhms(params.ohms);
  if (art.value === 'farads' && params.farads != null) return fmtFarads(params.farads);
  if (art.value === 'volts') return (params.volts != null ? params.volts : 5) + 'V';
  return '';
}

function transformAttr(g) {
  return `translate(${g.x} ${g.y})${g.rot ? ` rotate(${g.rot})` : ''}${g.mirror ? ' scale(-1 1)' : ''}`;
}

/**
 * Name + value text of a symbol, placed off its copper. `textSide` on the
 * golden symbol picks the side; the default is above for a horizontal part
 * (value below, where the app puts it) and right for a vertical one.
 */
function symbolTexts(g, ps, art, halfH) {
  const out = [];
  const name = ps.label || ps.id;
  const val = valueOf(art, ps.params || {});
  const vertical = (g.rot || 0) % 180 !== 0;
  const side = g.textSide || (ps.generic || !vertical ? 'above' : 'right');
  const reachY = ps.generic ? halfH : vertical ? 30 : 16;
  const reachX = ps.generic ? 26 : vertical ? 20 : 30;
  if (typeof side === 'object') {
    // explicit placement: name at (x+dx, y+dy), value one line below
    const anchor = side.anchor || 'middle';
    out.push(text(g.x + side.dx, g.y + side.dy, name, { size: 9, anchor }));
    if (val) out.push(text(g.x + side.dx, g.y + side.dy + 10, val, { anchor }));
  } else if (side === 'compact') {
    // one line "name value" above: for banks of parts on a tight pitch
    out.push(text(g.x, g.y - (vertical ? reachY + 4 : 11), val ? `${name} ${val}` : name, { size: 7.5 }));
  } else if (side === 'above') {
    out.push(text(g.x, g.y - reachY - 8, name, { size: 9 }));
    if (val) out.push(text(g.x, g.y + (vertical ? reachY + 12 : 22), val));
  } else if (side === 'below') {
    out.push(text(g.x, g.y + reachY + 12, name, { size: 9 }));
    if (val) out.push(text(g.x, g.y + reachY + 22, val));
  } else {
    const dx = side === 'right' ? reachX : -reachX;
    const anchor = side === 'right' ? 'start' : 'end';
    out.push(text(g.x + dx, g.y + (val ? -2 : 3), name, { size: 9, anchor }));
    if (val) out.push(text(g.x + dx, g.y + 9, val, { anchor }));
  }
  return out;
}

function renderSymbol(g, ps) {
  const art = ps.generic ? null : shapeFor(ps.kind, ps.params || {});
  const bits = [];
  const texts = [];
  let halfH = 0;
  if (art) {
    for (const p of art.paths) {
      const d = typeof p === 'string' ? p : p.d;
      const w = typeof p === 'string' ? '' : (p.w ? ` stroke-width="${p.w}"` : '');
      const f = typeof p === 'string' || !p.fill ? '' : ` fill="${p.fill === 'currentColor' ? STROKE : esc(p.fill)}"`;
      bits.push(`<path d="${esc(d)}"${w}${f}/>`);
    }
    for (const c of art.circles || []) bits.push(`<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}"${c.fill ? ` fill="${esc(c.fill)}"` : ''}/>`);
    for (const t of art.texts || []) {
      const p = xform(g, t.x, t.y);
      texts.push(text(p.x, p.y, t.s, { size: t.size || 8, fill: STROKE }));
    }
  } else {
    halfH = genericHalfH(ps, g);
    bits.push(`<rect x="-26" y="${-halfH}" width="52" height="${halfH * 2}" rx="2"/>`);
    const size = ps.pinNameSize ?? 6.5;
    for (const pin of localPins(ps, g)) {
      const edgeX = pin.side === 'left' ? -26 : 26;
      bits.push(`<path d="M ${edgeX} ${pin.y} L ${pin.x} ${pin.y}" stroke-width="1.2"/>`);
      const p = xform(g, pin.side === 'left' ? -22 : 22, pin.y + 2.5);
      const side = xformSide(g, pin.side);
      const anchor = side === 'left' ? 'start' : side === 'right' ? 'end' : 'middle';
      texts.push(text(p.x, p.y, pin.name, { size, anchor }));
    }
    const cap = xform(g, 0, -halfH + 9);
    texts.push(text(cap.x, cap.y, ps.kind, { size: Math.min(7, 48 / (0.6 * String(ps.kind).length)), fill: STROKE }));
  }
  texts.push(...symbolTexts(g, ps, art, halfH));
  return `<g transform="${transformAttr(g)}" stroke="${STROKE}" stroke-width="1.6" fill="none" stroke-linecap="round">${bits.join('')}</g>${texts.join('')}`;
}

function renderPort(p) {
  const r = p.rot || 0;
  const body = p.kind === 'gnd'
    ? 'M 0 0 L 0 8 M -9 8 L 9 8 M -6 12 L 6 12 M -3 16 L 3 16'
    : 'M 0 0 L 0 -10 M -6 -10 L 6 -10';
  const g = `<g transform="translate(${p.x} ${p.y})${r ? ` rotate(${r})` : ''}" stroke="${STROKE}" stroke-width="1.6" fill="none" stroke-linecap="round"><path d="${body}"/></g>`;
  if (p.kind === 'gnd') return g; // the ground glyph is its own label
  const tip = xform({ x: p.x, y: p.y, rot: r }, 0, -14);
  const side = xformSide({ rot: r }, 'top');
  const anchor = side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle';
  const dy = side === 'bottom' ? 7 : side === 'top' ? 0 : 3;
  return g + text(tip.x, tip.y + dy, p.name, { size: 8, anchor, fill: STROKE });
}

function renderLabel(l) {
  const side = l.side || 'right';
  const off = 3;
  const [dx, dy, anchor] = side === 'left' ? [-off, 2.5, 'end'] : side === 'right' ? [off, 2.5, 'start']
    : side === 'up' ? [0, -4, 'middle'] : [0, 9, 'middle'];
  return text(l.x + dx, l.y + dy, l.text, { size: 7, anchor, fill: NETLABEL });
}

export function renderGolden(golden, examples) {
  const { proj } = loadCircuit(path.join(examples, golden.source.path));
  const projById = new Map(proj.symbols.map(s => [s.id, s]));
  const out = [];
  for (const w of golden.wires || []) {
    out.push(`<polyline points="${w.points.map(p => p.join(',')).join(' ')}" fill="none" stroke="${STROKE}" stroke-width="1.2" stroke-linejoin="round"/>`);
  }
  for (const j of golden.junctions || []) out.push(`<circle cx="${j.x}" cy="${j.y}" r="2.4" fill="${STROKE}"/>`);
  for (const g of golden.symbols) { const ps = projById.get(g.id); if (ps) out.push(renderSymbol(g, ps)); }
  for (const p of golden.powerPorts || []) out.push(renderPort(p));
  for (const l of golden.netLabels || []) out.push(renderLabel(l));
  const X = golden.sheet?.x || 0, Y = golden.sheet?.y || 0;
  const W = golden.sheet?.width || 800, H = golden.sheet?.height || 600;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${X} ${Y} ${W} ${H}"><rect x="${X}" y="${Y}" width="${W}" height="${H}" fill="#ffffff"/>${out.join('')}</svg>\n`;
}

function toPng(svgFile) {
  const png = svgFile.replace(/\.svg$/, '.png');
  try {
    execFileSync('nice', ['-n', '10', 'rsvg-convert', '-b', 'white', '-w', '1400', '-o', png, svgFile]);
    return png;
  } catch (e) { console.error(`rsvg-convert failed for ${svgFile}: ${e.message}`); return null; }
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const examples = examplesDir(opt('--dir'));
  const outDir = opt('--out', '/private/tmp/claude-501/s/835003734428/scratchpad/goldens');
  mkdirSync(outDir, { recursive: true });
  const files = goldenFiles(args.filter((a, i) => !['--dir', '--out'].includes(args[i - 1])));
  for (const f of files) {
    const golden = JSON.parse(readFileSync(f, 'utf8'));
    const name = path.basename(f).replace(/\.golden\.json$/, '');
    const gsvg = path.join(outDir, `${name}.golden.svg`);
    writeFileSync(gsvg, renderGolden(golden, examples));
    const gpng = toPng(gsvg);
    let apng = null;
    if (!args.includes('--no-auto')) {
      execFileSync('node', [path.join(ROOT, 'scripts', 'render-schematic.mjs'), '--circuit',
        path.join(examples, golden.source.path), '--out', outDir, '--name', `${name}.auto.svg`], { stdio: 'ignore' });
      apng = toPng(path.join(outDir, `${name}.auto.svg`));
    }
    console.log(`${name}: ${gpng || gsvg}${apng ? `  |  ${apng}` : ''}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
