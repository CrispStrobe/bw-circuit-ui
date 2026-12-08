/**
 * Stud Grid preview — a deterministic top-down SVG of a plate layout.
 *
 * Every piece is drawn as a PLATE: a rounded board in its category colour
 * with a light rim, metal snaps exactly over the plate's holes, and the
 * part's standard schematic symbol printed on it in white, with printed
 * traces from the symbol's leads out to the snaps that carry them. The symbol
 * artwork is the Schematic view's own (`schematic-symbols.js` shapeFor), so a
 * plate and a schematic of the same circuit show the same symbol.
 *
 * Geometry rule: a snap is drawn at its grid point, whatever its level. An
 * earlier version lifted each level up-left by a few pixels to suggest
 * height, and the result was that stacked pieces no longer met the holes or
 * each other. Height now shows only as a deeper shadow and a "▴n" tag.
 *
 * Our own art throughout: own colours, own part codes, no other kit's
 * markings.
 *
 * @module
 */

import { moduleById, placedGeometry, packFor } from './catalogue.js';
import { fmtOhms, fmtFarads } from '../format.js';
import { shapeFor } from '../schematic-symbols.js';

export const PITCH = 56;
export const PAD = 36;
const SNAP_R = 7.5;

const CAT_FILL = {
  power: '#2b3038', passive: '#d9c79c', semi: '#3d6fb6', light: '#e0a526',
  sensor: '#4f9a5b', control: '#5960c4', sound: '#8a4fb8', motion: '#d0662a',
  meter: '#1f8f8f', ic: '#262b33', wire: '#7d8ea3', bridge: '#4d5d73', spacer: '#c9d0d7',
};
const RIM = '#f3f1ec';
const DARK_INK = new Set(['passive', 'spacer']);

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => Number(n.toFixed(2));
const px = (v) => PAD + v * PITCH;

/**
 * What a plate prints as its name. A short human label ("r1", "btn1", "TUNE")
 * is kept. Whole phrases ("Multiplier 5 V (49k)") and generated ids
 * ("resistor_10", truncated to "resisto") are not names a builder can read,
 * so those get a designator from OUR part code, numbered per plate: R1, R2,
 * QN1, LED1.
 */
export function designators(pieces) {
  const out = new Map();
  const counts = new Map();
  const generated = /^[a-z]+(?:_[a-z]+)*_\d+$/i;
  const keep = (pc) => {
    const l = String(pc.label ?? '').trim();
    return l && l.length <= 7 && !generated.test(l) ? l : null;
  };
  const used = new Set();
  for (const pc of pieces) if (pc.type === 'part' && keep(pc)) used.add(keep(pc).toUpperCase());
  for (const pc of pieces) {
    if (pc.type !== 'part') continue;
    if (keep(pc)) { out.set(pc.part, keep(pc)); continue; }
    const code = moduleById(pc.module)?.code ?? 'X';
    let n = counts.get(code) ?? 0, name;
    do { n++; name = `${code}${n}`; } while (used.has(name.toUpperCase()));
    counts.set(code, n);
    used.add(name.toUpperCase());
    out.set(pc.part, name);
  }
  return out;
}
let NAMES = new Map();
const shortLabel = (pc) => NAMES.get(pc.part) ?? String(pc.part).slice(0, 7);

function valueText(pc) {
  const p = pc.params ?? {};
  try {
    if (p.ohms != null) return fmtOhms(p.ohms);
    if (p.farads != null) return fmtFarads(p.farads);
  } catch { /* formatting is decoration */ }
  return '';
}

/** Convex hull (monotone chain) of pixel points; collinear sets collapse to their two ends. */
function hull(points) {
  const pts = [...new Map(points.map(p => [`${p[0]},${p[1]}`, p])).values()]
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop();
    lower.push(p);
  }
  for (const p of [...pts].reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

const pathOf = (pts, close = true) => 'M' + pts.map(p => `${fmt(p[0])} ${fmt(p[1])}`).join(' L') + (close && pts.length > 1 ? ' Z' : '');

/**
 * A rounded plate: the outline path stroked with round joins at twice the
 * corner radius is exactly the hull grown by that radius. Shadow, rim, face.
 */
function plate(d, R, fill, level, out) {
  const off = 1.5 + 1.5 * level;
  // An OPEN outline (the IC carrier's U) must not be filled: SVG fills an open
  // path as if closed, which paved over the carrier's channel.
  const area = d.endsWith('Z') ? null : 'none';
  out.push(`<path d="${d}" transform="translate(${off} ${off})" fill="${area ?? 'rgba(20,24,30,0.22)'}" stroke="rgba(20,24,30,0.22)" stroke-width="${2 * R}" stroke-linejoin="round" stroke-linecap="round"/>`);
  out.push(`<path class="rim" d="${d}" fill="${area ?? RIM}" stroke="${RIM}" stroke-width="${2 * R}" stroke-linejoin="round" stroke-linecap="round"/>`);
  out.push(`<path class="face" d="${d}" fill="${area ?? fill}" stroke="${fill}" stroke-width="${2 * R - 5}" stroke-linejoin="round" stroke-linecap="round"/>`);
}

/**
 * Plate-only symbols for kinds the schematic set leaves to its generic box
 * but which have a symbol everyone knows. (Candidates to move into
 * schematic-symbols.js; kept here so this change does not alter schematics.)
 */
const METER = (letter) => ({ paths: ['M -30 0 L -12 0 M 12 0 L 30 0'], circles: [{ cx: 0, cy: 0, r: 12 }],
  texts: [{ x: 0, y: 4, s: letter, size: 11 }] });
const PLATE_SYMBOLS = {
  voltmeter: METER('V'), ammeter: METER('A'), analog_meter: METER('A'),
  light_bulb: { paths: ['M -30 0 L -11 0 M 11 0 L 30 0', 'M -8 -8 L 8 8 M -8 8 L 8 -8'], circles: [{ cx: 0, cy: 0, r: 11 }] },
  earphone: { paths: ['M -30 0 L -8 0 M 8 0 L 30 0', 'M -8 -6 L -2 -6 L -2 6 L -8 6 Z', 'M -2 -6 L 8 -12 L 8 12 L -2 6'] },
  photodiode: { paths: ['M -30 0 L -8 0 M 8 0 L 30 0', 'M -8 -8 L -8 8 L 8 0 Z', 'M 8 -8 L 8 8',
    { d: 'M 14 -16 L 6 -10 M 6 -10 L 9 -10.5 M 6 -10 L 7 -12.8 M 20 -12 L 12 -6 M 12 -6 L 15 -6.5 M 12 -6 L 13 -8.8', w: 1.1 }] },
  solar_cell: { paths: ['M -30 0 L -12 0 M 12 0 L 30 0', { d: 'M -4 -12 L -4 12 M 4 -6 L 4 6', w: 2 }],
    circles: [{ cx: 0, cy: 0, r: 15 }] },
};

/** Text that must fit a length: shrink the font, never overflow the plate. */
function fitFont(s, avail, max = 7.5) {
  return fmt(Math.max(5, Math.min(max, avail / (String(s).length * 0.6))));
}

/** A press-stud: metal cap exactly over its hole. */
const snap = (x, y) =>
  `<g class="snap" data-x="${x}" data-y="${y}"><circle cx="${px(x)}" cy="${px(y)}" r="${SNAP_R}" fill="url(#sg-metal)" stroke="#5f6770" stroke-width="1.2"/>`
  + `<circle cx="${px(x)}" cy="${px(y)}" r="${SNAP_R - 3.2}" fill="none" stroke="#8a929b" stroke-width="0.8"/></g>`;

/**
 * Best similarity transform (rotation, uniform scale, optional mirror) that
 * carries the symbol's lead ends onto the plate's snaps — least squares over
 * complex numbers. The scale is then held to a readable band, so a long
 * plate does not get a giant symbol; the printed traces close any gap.
 */
function fitSymbol(local, target) {
  const n = local.length;
  const ca = local.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
  const cb = target.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
  const fits = [false, true].map(mirror => {
    let re = 0, im = 0, aa = 0;
    for (let i = 0; i < n; i++) {
      const ax = local[i][0] - ca[0], ay = (local[i][1] - ca[1]) * (mirror ? -1 : 1);
      const bx = target[i][0] - cb[0], by = target[i][1] - cb[1];
      // c = Σ conj(a)·b / Σ|a|²
      re += ax * bx + ay * by; im += ax * by - ay * bx; aa += ax * ax + ay * ay;
    }
    let p = aa ? re / aa : 1, q = aa ? im / aa : 0;
    let err = 0;
    for (let i = 0; i < n; i++) {
      const ax = local[i][0] - ca[0], ay = (local[i][1] - ca[1]) * (mirror ? -1 : 1);
      err += (p * ax - q * ay + cb[0] - target[i][0]) ** 2 + (q * ax + p * ay + cb[1] - target[i][1]) ** 2;
    }
    const s = Math.hypot(p, q) || 1;
    const k = Math.min(1.05, Math.max(0.7, s)) / s;
    p *= k; q *= k;
    return { mirror, p, q, err };
  });
  const f = fits[0].err <= fits[1].err + 1e-6 ? fits[0] : fits[1];
  const { p, q, mirror } = f;
  const map = ([x, y]) => {
    const ax = x - ca[0], ay = (y - ca[1]) * (mirror ? -1 : 1);
    return [p * ax - q * ay + cb[0], q * ax + p * ay + cb[1]];
  };
  const [tx, ty] = map([0, 0]);
  // the same map as an SVG matrix: columns are the images of the unit vectors
  const ex = map([1, 0]), ey = map([0, 1]);
  const matrix = `matrix(${fmt(ex[0] - tx)} ${fmt(ex[1] - ty)} ${fmt(ey[0] - tx)} ${fmt(ey[1] - ty)} ${fmt(tx)} ${fmt(ty)})`;
  return { map, matrix, scale: Math.hypot(p, q) };
}

/** Where each of a piece's terminals sits in its symbol's local frame. */
function symbolAnchors(art, snaps) {
  const order = [...new Set(snaps.map(s => s.terminal))];
  const out = [];
  for (const term of order) {
    const a = art.anchors?.[term]
      ?? (order.length === 2 ? { x: order.indexOf(term) === 0 ? -30 : 30, y: 0 } : null);
    if (a) out.push({ terminal: term, local: [a.x, a.y], snap: snaps.find(s => s.terminal === term) });
  }
  return out;
}

function printSymbol(art, snaps, ink, out) {
  const anchors = symbolAnchors(art, snaps);
  if (anchors.length < 2) return null;
  const fit = fitSymbol(anchors.map(a => a.local), anchors.map(a => [px(a.snap.x), px(a.snap.y)]));
  // Printed traces first, from each lead end out to every snap of that terminal.
  for (const a of anchors) {
    const [x, y] = fit.map(a.local);
    for (const s of snaps.filter(t => t.terminal === a.terminal)) {
      if (Math.hypot(px(s.x) - x, px(s.y) - y) < 1) continue;
      out.push(`<path class="trace" d="M${fmt(x)} ${fmt(y)} L${px(s.x)} ${px(s.y)}" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>`);
    }
  }
  out.push(`<g class="symbol" transform="${fit.matrix}" fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">`);
  for (const p of art.paths ?? []) {
    const d = typeof p === 'string' ? p : p.d;
    const w = typeof p === 'string' ? 2.2 : (p.w ?? 1.6) * 1.3;
    const fill = typeof p !== 'string' && p.fill ? ink : 'none';
    out.push(`<path d="${d}" fill="${fill}" stroke-width="${fmt(w)}" vector-effect="non-scaling-stroke"/>`);
  }
  for (const c of art.circles ?? []) {
    out.push(`<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="${c.fill ? ink : 'none'}" stroke-width="2" vector-effect="non-scaling-stroke"/>`);
  }
  out.push('</g>');
  // Glyphs stay upright and unmirrored: only their position is mapped.
  for (const t of art.texts ?? []) {
    const [x, y] = fit.map([t.x, t.y - (t.size ?? 8) / 3]);
    out.push(`<text x="${fmt(x)}" y="${fmt(y)}" font-size="${fmt((t.size ?? 8) * fit.scale)}" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="${ink}">${esc(t.s)}</text>`);
  }
  return fit;
}

/** Text along a plate's long axis, kept readable (never upside down). */
function axisText(x, y, angle, size, ink, s, weight = 700) {
  let a = angle;
  while (a > 90) a -= 180;
  while (a <= -90) a += 180;
  const rot = a ? ` transform="rotate(${fmt(a)} ${fmt(x)} ${fmt(y)})"` : '';
  return `<text x="${fmt(x)}" y="${fmt(y)}" font-size="${size}" font-weight="${weight}" text-anchor="middle" dominant-baseline="middle" fill="${ink}"${rot}>${esc(s)}</text>`;
}

function batteryFace(pc, g, out) {
  const pos = g.snaps.find(s => s.terminal === 'pos'), neg = g.snaps.find(s => s.terminal === 'neg');
  const [ax, ay, bx, by] = [px(pos.x), px(pos.y), px(neg.x), px(neg.y)];
  const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
  const angle = Math.atan2(uy, ux) * 180 / Math.PI;
  const cx = (ax + bx) / 2, cy = (ay + by) / 2;
  const volts = Number(pc.params?.volts ?? 0);
  const usb = pc.module === 'usb_supply';
  const pack = usb ? null : packFor(volts);
  const local = (u, v) => [cx + ux * u - uy * v, cy + uy * u + ux * v];
  const inner = len - 2 * SNAP_R - 14;
  const requested = pc.params?.requested;
  out.push(`<g class="pack" data-pack="${usb ? 'USB 5 V' : pack ? esc(pack.name) : 'none'}"${requested != null && requested !== volts ? ` data-requested="${requested}"` : ''}>`);
  if (usb) {
    // A USB supply module: a receptacle on the plate, 5 V out.
    const rot = angle ? ` transform="rotate(${fmt(angle)} ${fmt(cx)} ${fmt(cy)})"` : '';
    out.push(`<g${rot}><rect x="${fmt(cx - 17)}" y="${fmt(cy - 9)}" width="34" height="13" rx="2" fill="#c7cdd3" stroke="#6b737c"/>`
      + `<rect x="${fmt(cx - 12)}" y="${fmt(cy - 5)}" width="24" height="5" rx="1" fill="#1a1d22"/></g>`);
    const [lx, ly] = local(0, 15);
    out.push(axisText(lx, ly, angle, 8, '#ffffff', 'USB 5 V'));
  } else if (!pack) {
    // No pack exists for this voltage: an empty dashed holder that says so.
    out.push(`<rect x="${fmt(cx - inner / 2)}" y="${fmt(cy - 14)}" width="${fmt(inner)}" height="28" rx="4" fill="none" stroke="#ff6b6b" stroke-width="1.6" stroke-dasharray="4 3"${angle ? ` transform="rotate(${fmt(angle)} ${fmt(cx)} ${fmt(cy)})"` : ''}/>`);
    const [x1, y1] = local(0, -5), [x2, y2] = local(0, 7);
    out.push(axisText(x1, y1, angle, 9.5, '#ffffff', `${volts} V`));
    out.push(axisText(x2, y2, angle, 7, '#ffb4b4', 'no such pack', 600));
  } else if (pack.cell === '9V') {
    out.push(`<g${angle ? ` transform="rotate(${fmt(angle)} ${fmt(cx)} ${fmt(cy)})"` : ''}><rect x="${fmt(cx - inner / 2)}" y="${fmt(cy - 16)}" width="${fmt(inner)}" height="32" rx="3" fill="#1d4f8c" stroke="#0f2f57"/>`
      + `<rect x="${fmt(cx - inner / 2 - 6)}" y="${fmt(cy - 9)}" width="7" height="7" rx="1" fill="#b9c0c8"/><rect x="${fmt(cx - inner / 2 - 6)}" y="${fmt(cy + 2)}" width="7" height="7" rx="3.5" fill="#b9c0c8"/></g>`);
    out.push(axisText(cx, cy, angle, 10, '#ffffff', '9 V'));
  } else {
    // AA cells side by side across the holder, + nub toward the + snap.
    const w = Math.min(16, (inner + 2) / pack.cells - 2);
    const total = pack.cells * (w + 2) - 2;
    for (let i = 0; i < pack.cells; i++) {
      const [x, y] = local(-total / 2 + i * (w + 2) + w / 2, 0);
      // a cell lies across the holder: its own long axis is the holder's normal
      out.push(`<g transform="rotate(${fmt(angle + 90)} ${fmt(x)} ${fmt(y)})">`
        + `<rect x="${fmt(x - 17)}" y="${fmt(y - w / 2)}" width="34" height="${fmt(w)}" rx="${fmt(w / 2.6)}" fill="#d4ad2c" stroke="#7a5f10" stroke-width="0.8"/>`
        + `<rect x="${fmt(x + 7)}" y="${fmt(y - w / 2)}" width="10" height="${fmt(w)}" rx="${fmt(w / 2.6)}" fill="#3b3f46"/>`
        + `<rect x="${fmt(x - 19.5)}" y="${fmt(y - 2)}" width="2.5" height="4" fill="#b9c0c8"/></g>`);
    }
    const [lx, ly] = local(0, 22);
    out.push(axisText(lx, ly, angle, 7.5, '#ffffff', `${pack.volts} V · ${pack.name}`));
  }
  // The circuit asked for a voltage no real supply gives: say so on the pack.
  if (requested != null && requested !== volts) {
    const [wx, wy] = local(0, -22);
    out.push(`<g class="voltage-change"><title>the circuit asks for ${requested} V; no real supply gives that, so it runs on ${volts} V here</title>`
      + axisText(wx, wy, angle, 7, '#ffb547', `circuit: ${requested} V`) + '</g>');
  }
  // polarity marks beside the snaps
  const [x1, y1] = local(-len / 2, -SNAP_R - 8), [x2, y2] = local(len / 2, -SNAP_R - 8);
  out.push(`<text x="${fmt(x1)}" y="${fmt(y1)}" font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#ff8a80">+</text>`);
  out.push(`<text x="${fmt(x2)}" y="${fmt(y2)}" font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#9ec5ff">−</text>`);
  out.push('</g>');
}

export function renderStudGridSvg(layout) {
  NAMES = designators(layout.pieces);
  const W = PAD * 2 + (layout.w - 1) * PITCH;
  const H = PAD * 2 + (layout.h - 1) * PITCH;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Helvetica, Arial, sans-serif">`);
  out.push('<defs><radialGradient id="sg-metal" cx="0.38" cy="0.35" r="0.75"><stop offset="0" stop-color="#ffffff"/><stop offset="0.45" stop-color="#cfd5db"/><stop offset="1" stop-color="#7b838c"/></radialGradient></defs>');
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="14" fill="#e6eaee" stroke="#b8c0c8"/>`);
  for (let y = 0; y < layout.h; y++) {
    for (let x = 0; x < layout.w; x++) {
      out.push(`<circle class="hole" cx="${px(x)}" cy="${px(y)}" r="4.5" fill="#c3cad1" stroke="#a7b0b9"/>`);
    }
  }
  // One draw list, bottom level first, so an upper piece always covers a lower one.
  const items = [
    ...(layout.spacers ?? []).map(s => ({ level: s.level, spacer: s, i: -1 })),
    ...layout.pieces.map((pc, i) => ({ level: pc.level ?? 1, pc, i }))
      .filter(it => it.pc.type !== 'jumper' && it.pc.type !== 'clip'),
  ].sort((a, b) => a.level - b.level || a.i - b.i);

  for (const it of items) {
    if (it.spacer) {
      const s = it.spacer;
      out.push(`<g class="spacer" data-level="${s.level}">`);
      plate(pathOf([[px(s.x), px(s.y)]]), 13, CAT_FILL.spacer, s.level, out);
      out.push(snap(s.x, s.y), '</g>');
      continue;
    }
    const { pc } = it;
    const mod = moduleById(pc.module);
    const g = placedGeometry(mod, pc.x, pc.y, pc.rot);
    const l = pc.level ?? 1;
    const fill = mod.bridge ? CAT_FILL.bridge : (CAT_FILL[mod.cat] ?? '#888');
    const ink = DARK_INK.has(mod.cat) ? '#2a2f36' : '#ffffff';
    const pts = [...g.snaps, ...g.body].map(p => [px(p.x), px(p.y)]);
    const isBattery = pc.type === 'part' && ['battery', 'vsource', 'usb_supply'].includes(mod.kind);
    const R = isBattery ? 24 : pc.type === 'wire' ? 14 : 19;
    out.push(`<g class="piece ${pc.type}" data-part="${esc(pc.part ?? '')}" data-level="${l}">`);
    if (mod.cat === 'ic') {
      // The carrier is a U: down one pin column, across the notch, up the
      // other; the channel between the columns stays open.
      const half = Math.ceil(g.snaps.length / 2);
      const u = [g.snaps[half - 1], g.snaps[0], g.snaps[g.snaps.length - 1], g.snaps[half]].map(s => [px(s.x), px(s.y)]);
      plate(pathOf(u, false), R, fill, l, out);
    } else {
      plate(pathOf(hull(pts)), R, fill, l, out);
    }

    if (pc.type === 'wire') {
      const ends = [...g.snaps].sort((a, b) => a.x - b.x || a.y - b.y);
      out.push(`<path class="trace" d="M${px(ends[0].x)} ${px(ends[0].y)} L${px(ends.at(-1).x)} ${px(ends.at(-1).y)}" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.85"/>`);
      if (mod.bridge) {
        // A bridge passes over the points between its ends: mark each with
        // a small arch, so it is plain that nothing below connects there.
        const [a, b] = [ends[0], ends.at(-1)];
        const ux = Math.sign(b.x - a.x), uy = Math.sign(b.y - a.y);
        for (const m of g.body) {
          const cx = px(m.x), cy = px(m.y);
          const d = ux ? `M${cx - 8} ${cy + 3} Q${cx} ${cy - 9} ${cx + 8} ${cy + 3}` : `M${cx + 3} ${cy - 8} Q${cx - 9} ${cy} ${cx + 3} ${cy + 8}`;
          out.push(`<path class="bridge-mark" d="${d}" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>`);
        }
      }
    } else if (isBattery) {
      batteryFace(pc, g, out);
    } else if (mod.cat === 'ic') {
      const b = g.body[0] ?? g.snaps[0];
      out.push(`<rect x="${px(b.x) - 17}" y="${px(b.y) - 12}" width="34" height="24" rx="2" fill="#15181d" stroke="#000"/>`);
      out.push(axisText(px(b.x), px(b.y), 0, 7, '#e6e6e6', String(pc.kind ?? mod.kind ?? 'IC').slice(0, 6)));
      for (const s of g.snaps) {
        out.push(`<text x="${px(s.x)}" y="${px(s.y) - SNAP_R - 3}" font-size="6" text-anchor="middle" fill="#cfd5db">${esc(String(s.terminal).slice(0, 4))}</text>`);
      }
    } else {
      const art = shapeFor(pc.kind ?? mod.kind, pc.params ?? {}) ?? PLATE_SYMBOLS[pc.kind ?? mod.kind] ?? null;
      const fit = art ? printSymbol(art, g.snaps, ink, out) : null;
      // Designator and value, printed beside the symbol on the plate.
      const name = shortLabel(pc), val = valueText(pc);
      // A label that is just the value ("47 nF") is not printed twice.
      const squash = (t) => t.replace(/\s/g, '').toLowerCase();
      const label = !val || squash(name).includes(squash(val)) ? name : `${name} ${val}`;
      const ends = g.snaps.map(s => [px(s.x), px(s.y)]);
      const span = Math.max(...ends.flatMap(a => ends.map(b => Math.hypot(a[0] - b[0], a[1] - b[1]))));
      if (fit) {
        // The symbol's "below" side, as a direction on the page.
        const [sx, sy] = fit.map([0, 0]), [lx, ly] = fit.map([0, 1]);
        let dx = lx - sx, dy = ly - sy;
        let cx = sx, cy = sy;
        if (!mod.squares.length) {
          // A straight plate: centre on the plate's own axis and print on the
          // side of it the symbol's underside faces. (The symbol's centre is
          // off-axis when a lead like a pot wiper pulls the fit sideways, and
          // the label then landed off the plate.)
          const [a, b] = [ends[0], ends.reduce((m, e) => Math.hypot(e[0] - ends[0][0], e[1] - ends[0][1]) > Math.hypot(m[0] - ends[0][0], m[1] - ends[0][1]) ? e : m, ends[0])];
          cx = (a[0] + b[0]) / 2; cy = (a[1] + b[1]) / 2;
          const al = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          let nx = -(b[1] - a[1]) / al, ny = (b[0] - a[0]) / al;
          if (nx * dx + ny * dy < 0) { nx = -nx; ny = -ny; }
          dx = nx; dy = ny;
        }
        const dl = Math.hypot(dx, dy) || 1;
        const off = mod.squares.length ? 24 : R - 6.5;
        const x = cx + dx / dl * off, y = cy + dy / dl * off;
        const axis = Math.atan2(dy, dx) * 180 / Math.PI - 90;
        out.push(axisText(x, y, mod.squares.length ? 0 : axis, fitFont(label, mod.squares.length ? 2 * R : span + R), ink, label));
      } else {
        const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        out.push(axisText(cx, cy, 0, fitFont(label, span + R, 8), ink, label));
      }
    }
    for (const s of g.snaps) out.push(snap(s.x, s.y));
    if (pc.type === 'wire' && g.snaps.length === 2) {
      // The wire's span in points: 2 for a short bus wire, the full length
      // for a bridge (its middle points have no studs to count). On a bridge
      // the label goes beside the first arch, not on it.
      const [a, b] = g.snaps;
      const span = g.snaps.length + g.body.length;
      const at = mod.bridge ? { x: (px(a.x) + px(g.body[0].x)) / 2, y: (px(a.y) + px(g.body[0].y)) / 2 } : { x: (px(a.x) + px(b.x)) / 2, y: (px(a.y) + px(b.y)) / 2 };
      out.push(`<text x="${fmt(at.x)}" y="${fmt(at.y)}" font-size="8" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#ffffff">${span}</text>`);
    }
    // Stacking level, not a part: a small dark tag "▴2" by the first snap.
    if (l > 1) {
      const s = g.snaps[0];
      const tx = px(s.x) + SNAP_R - 2, ty = px(s.y) - SNAP_R - 9;
      out.push(`<g class="level-tag" data-level-tag="${l}"><title>stacked: sits on level ${l} of the plate</title>`
        + `<rect x="${fmt(tx)}" y="${fmt(ty)}" width="15" height="10" rx="3" fill="#1f2429" opacity="0.85"/>`
        + `<text x="${fmt(tx + 7.5)}" y="${fmt(ty + 7.5)}" font-size="7.5" font-weight="700" text-anchor="middle" fill="#ffffff">▴${l}</text></g>`);
    }
    out.push('</g>');
  }
  for (const pc of layout.pieces) {
    if (pc.type === 'jumper') {
      const [a, b] = pc.ends;
      const mx = (px(a.x) + px(b.x)) / 2, my = (px(a.y) + px(b.y)) / 2 - 34;
      out.push(`<g class="jumper"><path d="M${px(a.x)} ${px(a.y)} Q${fmt(mx)} ${fmt(my)} ${px(b.x)} ${px(b.y)}" fill="none" stroke="#b3261e" stroke-width="4.5" stroke-linecap="round"/>${snap(a.x, a.y)}${snap(b.x, b.y)}</g>`);
    } else if (pc.type === 'clip') {
      const colour = pc.role === 'bridge' ? '#7a3fb0' : '#127a5b';
      out.push(`<g class="clip">${snap(pc.x, pc.y)}<circle cx="${px(pc.x)}" cy="${px(pc.y)}" r="4" fill="${colour}"/><text x="${px(pc.x) + 10}" y="${px(pc.y) - 9}" font-size="8" fill="${colour}">${esc(`${pc.part}.${pc.terminal}`)}</text></g>`);
    }
  }
  out.push('</svg>');
  return out.join('\n');
}
