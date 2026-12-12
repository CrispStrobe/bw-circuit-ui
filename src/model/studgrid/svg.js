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

import { moduleById, placedGeometry, HOLDERS, icPins } from './catalogue.js';
import { BB_PITCH, bbFootprint, bbHoleOrigin, bbRows } from '../../interaction/breadboard-snap.js';
import { fmtOhms, fmtFarads } from '../format.js';
import { shapeFor } from '../schematic-symbols.js';

export const PITCH = 56;
export const PAD = 36;
const SNAP_R = 7.5;

const CAT_FILL = {
  power: '#2b3038', passive: '#d9c79c', semi: '#3d6fb6', light: '#e0a526',
  sensor: '#4f9a5b', control: '#5960c4', sound: '#8a4fb8', motion: '#d0662a',
  meter: '#1f8f8f', ic: '#262b33', wire: '#7d8ea3', spacer: '#c9d0d7',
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
/**
 * Symbols drawn differently ON A PLATE than in the schematic. A pot's three
 * studs are in a line, so its schematic shape (wiper at right angles) would
 * be squeezed off the axis over its own label: here it is the resistor run
 * along the plate through the wiper stud, with the tap arrow pointing at it.
 */
// Transistors on the chevron piece: collector/drain and emitter/source studs
// in one column, the control stud one column over. Their leads run straight
// into those studs (a short diagonal from the bar, then along the column), so
// no printed trace has to bend to reach a stud.
const BJT = (arrow) => ({
  paths: [
    'M 56 0 L 14 0', { d: 'M 14 -12 L 14 12', w: 2.4 },
    'M 14 -5 L 0 -16 L 0 -56', 'M 14 5 L 0 16 L 0 56',
    { d: arrow, fill: true, w: 1 },
  ],
  circles: [{ cx: 7, cy: 0, r: 20 }],
  label: { x: 40, y: -13 }, // inside the triangle, beside the base lead
});
const FET = (arrow) => ({
  paths: [
    'M 56 0 L 19 0', { d: 'M 19 -12 L 19 12', w: 2 }, { d: 'M 13 -13 L 13 13', w: 2 },
    'M 13 -8 L 0 -8 L 0 -56', 'M 13 8 L 0 8 L 0 56',
    { d: arrow, fill: true, w: 1 },
  ],
  circles: [{ cx: 8, cy: 0, r: 20 }],
  label: { x: 40, y: -13 },
});
const PLATE_OVERRIDES = {
  // emitter at the bottom, arrow pointing out of the bar
  npn: { ...BJT('M 3 13.6 L 9.55 12.26 L 5.85 7.54 Z'), anchors: { collector: { x: 0, y: -56 }, base: { x: 56, y: 0 }, emitter: { x: 0, y: 56 } } },
  // emitter at the top, arrow pointing into the bar
  pnp: { ...BJT('M 11 -7.35 L 4.43 -8.7 L 8.13 -13.42 Z'), anchors: { emitter: { x: 0, y: -56 }, base: { x: 56, y: 0 }, collector: { x: 0, y: 56 } } },
  nmos: { ...FET('M 12 8 L 5 5 L 5 11 Z'), anchors: { drain: { x: 0, y: -56 }, gate: { x: 56, y: 0 }, source: { x: 0, y: 56 } } },
  pmos: { ...FET('M 1 -8 L 8 -11 L 8 -5 Z'), anchors: { source: { x: 0, y: -56 }, gate: { x: 56, y: 0 }, drain: { x: 0, y: 56 } } },
  // Coil between the left studs; on the right the blade from the common
  // rests on the nc contact, with the no contact open below it. A dotted
  // link shows the coil works the blade.
  relay: {
    paths: [
      'M -56 -56 L -56 -20 M -56 20 L -56 56',
      'M -66 -20 L -46 -20 L -46 20 L -66 20 Z M -66 20 L -46 -20',
      'M 56 -56 L 30 -56 L 30 -30 L 46 -4',
      'M 56 0 L 46 0 M 56 56 L 30 56 L 30 26 M 24 26 L 36 26',
      'M -44 0 L -38 -1 M -32 -2 L -26 -3 M -20 -4 L -14 -5 M -8 -6 L -2 -7 M 4 -8 L 10 -9 M 16 -10 L 22 -11 M 28 -12 L 34 -13',
    ],
    circles: [{ cx: 30, cy: -30, r: 2.5, fill: true }],
    anchors: { coil_a: { x: -56, y: -56 }, coil_b: { x: -56, y: 56 }, com: { x: 56, y: -56 }, nc: { x: 56, y: 0 }, no: { x: 56, y: 56 } },
    label: { x: 0, y: 40 },
  },
  // Sound modules, our own faces: a module box, the supply leads into its
  // side, OUT from its top edge; a note on the melody module, a wail (a
  // rising and falling wave) on the sound-effect module.
  um66t: {
    paths: [
      'M -16 -12 L 18 -12 L 18 18 L -16 18 Z',
      'M -28 -28 L -28 -4 L -16 -4', 'M -28 28 L -28 10 L -16 10', 'M 28 -28 L 28 -20 L 6 -20 L 6 -12',
      { d: 'M -4 10 L -4 -4 L 8 -7 L 8 7', w: 1.4 },
    ],
    circles: [{ cx: -6.5, cy: 10, r: 2.6, fill: true }, { cx: 5.5, cy: 7, r: 2.6, fill: true }],
    texts: [{ x: -38, y: -14, s: '+', size: 9 }, { x: -38, y: 24, s: '−', size: 9 }],
    anchors: { vdd: { x: -28, y: -28 }, gnd: { x: -28, y: 28 }, out: { x: 28, y: -28 } },
    label: { x: 24, y: 30 },
  },
  kd9561: {
    paths: [
      'M -34 -14 L 34 -14 L 34 12 L -34 12 Z',
      'M -56 -28 L -56 -6 L -34 -6', 'M 56 -28 L 56 -6 L 34 -6', 'M 0 -28 L 0 -14',
      'M -56 28 L -56 6 L -34 6', 'M 56 28 L 56 6 L 34 6',
      { d: 'M -24 0 Q -18 -9 -12 0 Q -6 9 0 0 Q 6 -9 12 0 Q 18 9 24 0', w: 1.4 },
    ],
    texts: [{ x: -44, y: -16, s: '+', size: 9 }, { x: 44, y: -16, s: '−', size: 9 },
      { x: -44, y: 24, s: 'S1', size: 7 }, { x: 44, y: 24, s: 'S2', size: 7 }],
    anchors: { vdd: { x: -56, y: -28 }, out: { x: 0, y: -28 }, gnd: { x: 56, y: -28 }, sel1: { x: -56, y: 28 }, sel2: { x: 56, y: 28 } },
    label: { x: 0, y: 30 },
  },
  // The triangle plate: ONE resistor track along the long edge, end stud to
  // end stud, and the wiper's arrow from the square corner onto its middle.
  potentiometer: {
    paths: [
      'M 28 -28 L 20.2 -20.2 L 10.9 -19.4 L 14.4 -5.9 L 0.8 -9.3 L 4.2 4.2 L -9.3 0.8 L -5.9 14.4 L -19.4 10.9 L -20.2 20.2 L -28 28',
      'M -28 -28 L -10 -10',
      { d: 'M -5 -5 L -12 -7.5 L -7.5 -12 Z', fill: true, w: 1 },
    ],
    anchors: { wiper: { x: -28, y: -28 }, a: { x: 28, y: -28 }, b: { x: -28, y: 28 } },
    label: { x: 4, y: -18 },
  },
};

/** Points of a symbol, for its extent (absolute path coordinates and circles). */
function symbolPoints(art) {
  const pts = [];
  for (const p of art.paths ?? []) {
    const d = typeof p === 'string' ? p : p.d;
    let cmd = 'M', nums = [];
    const flush = () => {
      if ('MLQCTS'.includes(cmd)) for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
      nums = [];
    };
    for (const tok of d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? []) {
      if (/[A-Za-z]/.test(tok)) { flush(); cmd = tok; } else nums.push(Number(tok));
    }
    flush();
  }
  for (const c of art.circles ?? []) pts.push([c.cx - c.r, c.cy], [c.cx + c.r, c.cy], [c.cx, c.cy - c.r], [c.cx, c.cy + c.r]);
  for (const t of art.texts ?? []) pts.push([t.x, t.y - (t.size ?? 8)], [t.x, t.y]);
  return pts;
}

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

/**
 * A battery holder seen from above: a clear smoky plate, the studs on its
 * front edge with the battery symbol printed between them, and the cells
 * lying behind that edge, parallel to it, alternating in direction (they are
 * in series). Our own colours; the form is the holder's, not any kit's art.
 */
function holderFace(pc, g, holder, out) {
  const pos = g.snaps.find(s => s.terminal === 'pos'), neg = g.snaps.find(s => s.terminal === 'neg');
  const [ax, ay, bx, by] = [px(pos.x), px(pos.y), px(neg.x), px(neg.y)];
  const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
  // v points from the stud edge into the holder, where its body lies
  const bodyC = g.body.reduce((a, b) => [a[0] + px(b.x) / g.body.length, a[1] + px(b.y) / g.body.length], [0, 0]);
  const cx = (ax + bx) / 2, cy = (ay + by) / 2;
  let vx = -uy, vy = ux;
  if ((bodyC[0] - cx) * vx + (bodyC[1] - cy) * vy < 0) { vx = -vx; vy = -vy; }
  const depth = Math.max(...g.body.map(b => (px(b.x) - cx) * vx + (px(b.y) - cy) * vy));
  const at = (u, v) => [cx + ux * u + vx * v, cy + uy * u + vy * v];
  const angle = Math.atan2(uy, ux) * 180 / Math.PI;
  const ink = '#24303d';
  const volts = Number(pc.params?.volts ?? holder.volts);
  const requested = pc.params?.requested;
  const runs = Number(pc.params?.chainVolts ?? volts);
  const name = pc.params?.supplyName ?? holder.name;
  const nimh = pc.params?.cell === 'nimh';
  out.push(`<g class="pack" data-pack="${esc(name)}"${requested != null && requested !== runs ? ` data-requested="${requested}"` : ''}>`);
  // cells, behind the stud edge
  const v0 = 30, v1 = depth + 4;
  const step = holder.cells > 1 ? (v1 - v0) / (holder.cells - 1) : 0;
  const cellL = len - 4, cellD = Math.min(17, step ? step - 3 : 17);
  for (let i = 0; i < holder.cells; i++) {
    const [x, y] = at(0, holder.cells > 1 ? v0 + i * step : (v0 + v1) / 2);
    const flip = i % 2 ? -1 : 1;
    out.push(`<g transform="rotate(${fmt(angle + (flip < 0 ? 180 : 0))} ${fmt(x)} ${fmt(y)})">`
      + `<rect x="${fmt(x - cellL / 2)}" y="${fmt(y - cellD / 2)}" width="${fmt(cellL)}" height="${fmt(cellD)}" rx="${fmt(cellD / 2.4)}" fill="${nimh ? '#5aa469' : '#d9b33a'}" stroke="${nimh ? '#2f6b3c' : '#8a6c12'}" stroke-width="0.8" opacity="0.9"/>`
      + `<rect x="${fmt(x + cellL / 2 - cellL * 0.28)}" y="${fmt(y - cellD / 2)}" width="${fmt(cellL * 0.28)}" height="${fmt(cellD)}" rx="${fmt(cellD / 2.4)}" fill="#3b3f46" opacity="0.85"/>`
      + `<rect x="${fmt(x - cellL / 2 - 2.5)}" y="${fmt(y - 2.2)}" width="2.5" height="4.4" fill="#9aa3ad"/></g>`);
  }
  // battery symbol between the studs: one long/short plate pair per cell
  const pairs = holder.cells, pitch = 7, half = (pairs * pitch) / 2;
  const segs = [];
  segs.push([-len / 2 + SNAP_R + 2, 0, -half, 0], [half - pitch + 3, 0, len / 2 - SNAP_R - 2, 0]);
  for (let i = 0; i < pairs; i++) {
    const u = -half + i * pitch;
    segs.push([u, -8, u, 8], [u + 3, -4.5, u + 3, 4.5]);
  }
  out.push(`<path class="symbol" d="${segs.map(([u1, w1, u2, w2]) => { const [p1, q1] = at(u1, w1), [p2, q2] = at(u2, w2); return `M${fmt(p1)} ${fmt(q1)} L${fmt(p2)} ${fmt(q2)}`; }).join(' ')}" stroke="${ink}" stroke-width="2" stroke-linecap="round" fill="none"/>`);
  const [tx, ty] = at(0, 15);
  out.push(axisText(tx, ty, angle, 8, ink, `${volts} V`));
  const [nx, ny] = at(0, v1 + 13);
  out.push(axisText(nx, ny, angle, 6.5, ink, `${name}${runs !== volts ? ` · ${runs} V in series` : ''}`, 600));
  if (requested != null && requested !== runs) {
    const [wx, wy] = at(-len / 2 + 6, 15);
    out.push(`<g class="voltage-change"><title>the circuit asks for ${requested} V; the kit's holders give ${runs} V, so it runs on that here</title>`
      + axisText(wx, wy, angle, 6, '#b5520b', `circuit ${requested} V`) + '</g>');
  }
  // polarity marks just outside the studs, on the front edge
  const [x1, y1] = at(-len / 2 + SNAP_R + 7, -9), [x2, y2] = at(len / 2 - SNAP_R - 7, -9);
  out.push(`<text x="${fmt(x1)}" y="${fmt(y1)}" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#c0392b">+</text>`);
  out.push(`<text x="${fmt(x2)}" y="${fmt(y2)}" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#2f5fa8">−</text>`);
  out.push('</g>');
}

function batteryFace(pc, g, out) {
  const holderOf = HOLDERS.find(h => h.module === pc.module);
  if (holderOf) { holderFace(pc, g, holderOf, out); return; }
  const pos = g.snaps.find(s => s.terminal === 'pos'), neg = g.snaps.find(s => s.terminal === 'neg');
  const [ax, ay, bx, by] = [px(pos.x), px(pos.y), px(neg.x), px(neg.y)];
  const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
  const angle = Math.atan2(uy, ux) * 180 / Math.PI;
  const cx = (ax + bx) / 2, cy = (ay + by) / 2;
  const volts = Number(pc.params?.volts ?? 0);
  const plug = pc.module === 'wall_plug';
  const holder = HOLDERS.find(h => h.module === pc.module);
  const local = (u, v) => [cx + ux * u - uy * v, cy + uy * u + ux * v];
  const inner = len - 2 * SNAP_R - 14;
  const requested = pc.params?.requested;
  const runs = Number(pc.params?.chainVolts ?? volts);
  const rot = (x, y) => (angle ? ` transform="rotate(${fmt(angle)} ${fmt(x)} ${fmt(y)})"` : '');
  out.push(`<g class="pack" data-pack="${plug ? 'wall plug 5 V' : holder ? holder.name : 'none'}"${requested != null && requested !== runs ? ` data-requested="${requested}"` : ''}>`);
  if (plug) {
    // The wall plug's box fills its second column: a socket with two pins
    // and the cord leaving it; the stud column carries + and −.
    const side = g.body.filter(b => (ux ? b.y !== pos.y : b.x !== pos.x));
    const bx0 = side.reduce((a, b) => a + px(b.x), 0) / side.length, by0 = side.reduce((a, b) => a + px(b.y), 0) / side.length;
    out.push(`<g${rot(bx0, by0)}><rect x="${fmt(bx0 - 44)}" y="${fmt(by0 - 18)}" width="88" height="36" rx="7" fill="#e9ecef" stroke="#8a929b" stroke-width="1.2"/>`
      + `<rect x="${fmt(bx0 - 14)}" y="${fmt(by0 - 9)}" width="5" height="18" rx="1.5" fill="#3b3f46"/>`
      + `<rect x="${fmt(bx0 + 9)}" y="${fmt(by0 - 9)}" width="5" height="18" rx="1.5" fill="#3b3f46"/>`
      + `<path d="M${fmt(bx0 + 44)} ${fmt(by0)} q 14 0 18 12" fill="none" stroke="#3b3f46" stroke-width="4" stroke-linecap="round"/></g>`);
    out.push(axisText(cx, cy, angle, 9, '#ffffff', '5 V'));
  } else if (!holder) {
    // Not a kit supply (a fruit battery, a part with no voltage): say so.
    out.push(`<rect x="${fmt(cx - inner / 2)}" y="${fmt(cy - 14)}" width="${fmt(inner)}" height="28" rx="4" fill="none" stroke="#ff6b6b" stroke-width="1.6" stroke-dasharray="4 3"${rot(cx, cy)}/>`);
    const [x1, y1] = local(0, -5), [x2, y2] = local(0, 7);
    out.push(axisText(x1, y1, angle, 9.5, '#ffffff', volts ? `${volts} V` : '? V'));
    out.push(axisText(x2, y2, angle, 7, '#ffb4b4', 'not a kit supply', 600));
  } else {
    // AA cells side by side across the holder, + nub toward the + snap.
    const w = Math.min(16, (inner + 2) / holder.cells - 2);
    const total = holder.cells * (w + 2) - 2;
    for (let i = 0; i < holder.cells; i++) {
      const [x, y] = local(-total / 2 + i * (w + 2) + w / 2, 0);
      // a cell lies across the holder: its own long axis is the holder's normal
      out.push(`<g transform="rotate(${fmt(angle + 90)} ${fmt(x)} ${fmt(y)})">`
        + `<rect x="${fmt(x - 17)}" y="${fmt(y - w / 2)}" width="34" height="${fmt(w)}" rx="${fmt(w / 2.6)}" fill="#d4ad2c" stroke="#7a5f10" stroke-width="0.8"/>`
        + `<rect x="${fmt(x + 7)}" y="${fmt(y - w / 2)}" width="10" height="${fmt(w)}" rx="${fmt(w / 2.6)}" fill="#3b3f46"/>`
        + `<rect x="${fmt(x - 19.5)}" y="${fmt(y - 2)}" width="2.5" height="4" fill="#b9c0c8"/></g>`);
    }
    // Text goes in the free run between the cells and the studs, inside the
    // holder: the voltage toward +, the holder's name toward −.
    const gap = (len / 2 - SNAP_R - total / 2);
    const mid = total / 2 + gap / 2;
    const changed = requested != null && requested !== runs;
    const [vx, vy] = local(-mid, changed ? -5 : 0), [nx, ny] = local(mid, 0);
    out.push(axisText(vx, vy, 0, fitFont(`${holder.volts} V`, gap, 8.5), '#ffffff', `${holder.volts} V`));
    out.push(axisText(nx, ny, 0, fitFont(holder.name, gap, 7.5), '#ffffff', holder.name));
    if (changed) {
      // The circuit asked for a voltage the kit cannot give: say so on the holder.
      const [wx, wy] = local(-mid, 6);
      out.push(`<g class="voltage-change"><title>the circuit asks for ${requested} V; the kit's holders give ${runs} V, so it runs on that here</title>`
        + axisText(wx, wy, 0, fitFont(`circuit ${requested} V`, gap, 6.5), '#ffb547', `circuit ${requested} V`) + '</g>');
    }
  }
  // polarity marks beside the snaps
  const [x1, y1] = local(-len / 2, -SNAP_R - 8), [x2, y2] = local(len / 2, -SNAP_R - 8);
  out.push(`<text x="${fmt(x1)}" y="${fmt(y1)}" font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#ff8a80">+</text>`);
  out.push(`<text x="${fmt(x2)}" y="${fmt(y2)}" font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#9ec5ff">−</text>`);
  out.push('</g>');
}

// ── breadboard for the chips ────────────────────────────────────────────────
// The kit has no IC pieces. A chip sits on a breadboard beside the plate,
// straddling its centre gutter, and each of its nets that the plate needs
// runs over a snap-to-pin lead: snap on a stud, pin in the chip's column.
// Pins of one net are joined on the breadboard with jumpers. The board is
// the circuit editor's own (same sizes, lattice, colours and chip face, from
// breadboard-snap.js and BreadboardView/BoardCanvas), so a plate and a
// breadboard circuit look like one product.

// the editor's wire colours (ContextMenu WIRE_COLORS), white left out
const LEAD_COLOURS = ['#e74c3c', '#3498db', '#2ecc71', '#e67e22', '#f1c40f', '#1a1a1a', '#9b59b6', '#16a085'];

function breadboardPlan(layout, W, plateH) {
  const clips = layout.pieces.filter(pc => pc.type === 'clip' && pc.role === 'bridge');
  if (clips.length === 0) return null;
  const tapsOf = (c) => c.taps ?? [{ part: c.part, kind: c.kind, terminal: c.terminal }];
  const chips = [];
  for (const c of clips) {
    for (const t of tapsOf(c)) {
      if (chips.some(k => k.part === t.part)) continue;
      const pins = icPins(t.kind) ?? [...new Set(clips.flatMap(tapsOf).filter(u => u.part === t.part).map(u => u.terminal))];
      chips.push({ part: t.part, kind: t.kind ?? c.kind, pins, half: Math.ceil(pins.length / 2) });
    }
  }
  // columns: one free column before, between and after the chips
  const need = chips.reduce((a, k) => a + k.half + 2, 1);
  const size = need <= 17 ? 'mini' : need <= 30 ? 'half' : 'full';
  const fp = bbFootprint({ params: { size } });
  const board = { x: W + 28 + fp.w / 2, y: Math.max(fp.h / 2 + 10, plateH / 2), params: { size } };
  const origin = bbHoleOrigin(board);
  const rows = new Map(bbRows(board).map(r => [r.name, r.y]));
  let col = 1 + Math.floor((origin.cols - need) / 2) + 1; // 1-based breadboard column of the first pin
  for (const chip of chips) { chip.col0 = col; col += chip.half + 2; }
  return { chips, leads: clips.map(c => ({ clip: c, taps: tapsOf(c) })), board, fp, origin, rows };
}

/** World position of hole `row`+`col` (row 'a'..'j', col 1-based). */
function bbAt(bb, row, col) {
  return [bb.origin.x + (col - 1) * BB_PITCH, bb.rows.get(row)];
}

/** Pin i of a chip: pins 1..N/2 on row f left to right, the rest back along row e. */
function pinSpot(chip, i) {
  return i < chip.half ? { col: chip.col0 + i, bottom: true } : { col: chip.col0 + (chip.pins.length - 1 - i), bottom: false };
}

function drawBreadboard(bb, out) {
  const { board, fp, origin } = bb;
  const used = new Set();
  for (const { taps } of bb.leads) {
    taps.forEach((t) => {
      const chip = bb.chips.find(c => c.part === t.part);
      const i = chip?.pins.indexOf(t.terminal) ?? -1;
      if (i < 0) return;
      const sp = pinSpot(chip, i);
      used.add(`${sp.bottom ? 'j' : 'a'}${sp.col}`);
      if (taps.length > 1) used.add(`${sp.bottom ? 'i' : 'b'}${sp.col}`);
    });
  }
  for (const chip of bb.chips) chip.pins.forEach((_, i) => { const sp = pinSpot(chip, i); used.add(`${sp.bottom ? 'f' : 'e'}${sp.col}`); });
  const lastX = origin.x + (origin.cols - 1) * BB_PITCH;
  out.push(`<g class="breadboard" data-size="${board.params.size}">`);
  out.push(`<rect x="${fmt(board.x - fp.w / 2)}" y="${fmt(board.y - fp.h / 2)}" width="${fmt(fp.w)}" height="${fmt(fp.h)}" rx="10" fill="#e8e4d8" stroke="#b8b4a8" stroke-width="2"/>`);
  if (origin.hasRails) {
    const tp = bb.rows.get('t+'), bm = bb.rows.get('b-');
    for (const [y, c] of [[tp - 8, '#e74c3c'], [tp + BB_PITCH + 8, '#3498db'], [bm - BB_PITCH - 8, '#e74c3c'], [bm + 8, '#3498db']]) {
      out.push(`<line x1="${fmt(origin.x - 8)}" y1="${fmt(y)}" x2="${fmt(lastX + 8)}" y2="${fmt(y)}" stroke="${c}" stroke-width="2" opacity="0.6"/>`);
    }
  }
  const ey = bb.rows.get('e'), fy = bb.rows.get('f');
  out.push(`<circle cx="${fmt((origin.x + lastX) / 2)}" cy="${fmt((ey + fy) / 2)}" r="8" fill="#c5b99b"/>`);
  for (const name of 'abcdefghij') {
    const y = bb.rows.get(name);
    out.push(`<text x="${fmt(origin.x - 14)}" y="${fmt(y + 4)}" font-size="8" fill="#7f8c8d" font-family="monospace">${name}</text>`);
    out.push(`<text x="${fmt(lastX + 10)}" y="${fmt(y + 4)}" font-size="8" fill="#7f8c8d" font-family="monospace">${name}</text>`);
  }
  const rowsAll = bbRows(board);
  for (let c = 1; c <= origin.cols; c++) {
    if (c !== 1 && c % 5 !== 0) continue;
    const x = origin.x + (c - 1) * BB_PITCH;
    out.push(`<text x="${fmt(x)}" y="${fmt(rowsAll[0].y - 10)}" text-anchor="middle" font-size="7" fill="#7f8c8d" font-family="monospace">${c}</text>`);
    out.push(`<text x="${fmt(x)}" y="${fmt(rowsAll.at(-1).y + 14)}" text-anchor="middle" font-size="7" fill="#7f8c8d" font-family="monospace">${c}</text>`);
  }
  for (const r of rowsAll) {
    for (let c = 1; c <= origin.cols; c++) {
      const x = origin.x + (c - 1) * BB_PITCH;
      const occ = used.has(`${r.name}${c}`);
      out.push(`<circle cx="${fmt(x)}" cy="${fmt(r.y)}" r="2.5" fill="${occ ? '#b0b8c0' : '#2c3e50'}"${occ ? ' stroke="#8090a0" stroke-width="1"' : ''} opacity="0.75"/>`);
    }
  }
  // chips: the editor's chip face across the gutter
  for (const chip of bb.chips) {
    const [x0] = bbAt(bb, 'e', chip.col0), [x1] = bbAt(bb, 'e', chip.col0 + chip.half - 1);
    const bx = x0 - 10, bw = x1 - x0 + 20, by = ey + 5, bh = fy - ey - 10;
    const title = String(chip.kind).replace(/^timer_/, '').toUpperCase();
    const fit = Math.min(8, Math.max(4, (bw - 6) / Math.max(1, title.length) / 0.62));
    const cyc = by + bh / 2;
    out.push(`<g class="bb-chip" data-part="${esc(chip.part)}" data-package="DIP-${chip.pins.length}">`);
    for (let i = 0; i < chip.pins.length; i++) {
      const sp = pinSpot(chip, i);
      const [px1, py1] = bbAt(bb, sp.bottom ? 'f' : 'e', sp.col);
      out.push(`<line x1="${fmt(px1)}" y1="${fmt(py1)}" x2="${fmt(px1)}" y2="${fmt(sp.bottom ? by + bh : by)}" stroke="#aab2ba" stroke-width="1.4" stroke-linecap="round"/>`);
    }
    out.push(`<rect x="${fmt(bx)}" y="${fmt(by)}" width="${fmt(bw)}" height="${fmt(bh)}" rx="2" fill="#171717" stroke="#555" stroke-width="1.5"/>`);
    out.push(`<path d="M${fmt(bx)} ${fmt(cyc - 5)} A 5 5 0 0 1 ${fmt(bx)} ${fmt(cyc + 5)}" fill="#0d0d0d" stroke="#555" stroke-width="1"/>`);
    out.push(`<circle cx="${fmt(x0)}" cy="${fmt(by + bh - 4)}" r="1.6" fill="#888"/>`);
    out.push(`<text x="${fmt(bx + bw / 2 + 2)}" y="${fmt(cyc + fit / 3 - 2)}" text-anchor="middle" fill="#ddd" font-size="${fmt(fit)}" font-family="monospace" font-weight="bold">${esc(title)}</text>`);
    out.push(`<text x="${fmt(bx + bw / 2 + 2)}" y="${fmt(cyc + fit / 3 + 6)}" text-anchor="middle" fill="#888" font-size="5" font-family="monospace">DIP-${chip.pins.length}</text>`);
    // pin names up the columns, in the rows the leads and jumpers leave free
    chip.pins.forEach((name, i) => {
      const sp = pinSpot(chip, i);
      const [lx] = bbAt(bb, 'a', sp.col);
      const ly = sp.bottom ? (bb.rows.get('g') + bb.rows.get('h')) / 2 : (bb.rows.get('c') + bb.rows.get('d')) / 2;
      out.push(`<text x="${fmt(lx)}" y="${fmt(ly)}" font-size="5.5" text-anchor="middle" dominant-baseline="middle" fill="#5d6d7e" font-family="monospace" transform="rotate(-90 ${fmt(lx)} ${fmt(ly)})">${i + 1} ${esc(String(name).slice(0, 5))}</text>`);
    });
    const name = NAMES.get(chip.part) ?? chip.part;
    out.push(`<text x="${fmt(bx + bw / 2)}" y="${fmt(bb.rows.get('j') + 24)}" text-anchor="middle" fill="#7f8c8d" font-size="7" font-family="monospace">${esc(name)}</text>`);
    out.push('</g>');
  }
  out.push('</g>');
}

function drawLeads(bb, out) {
  let k = 0;
  for (const { clip: lead, taps } of bb.leads) {
    const colour = LEAD_COLOURS[k++ % LEAD_COLOURS.length];
    const spots = taps.map(t => {
      const chip = bb.chips.find(c => c.part === t.part);
      const i = chip ? chip.pins.indexOf(t.terminal) : -1;
      return i < 0 ? null : pinSpot(chip, i);
    }).filter(Boolean);
    if (spots.length === 0) continue;
    const first = spots[0];
    const [hx, hy] = bbAt(bb, first.bottom ? 'j' : 'a', first.col);
    const sx = px(lead.x), sy = px(lead.y);
    out.push(`<g class="bb-lead" data-part="${esc(lead.part)}" data-pins="${esc(taps.map(t => `${t.part}.${t.terminal}`).join(' '))}">`);
    out.push(snap(lead.x, lead.y));
    // the snap-to-pin lead: a flexible cable from the stud to the hole
    out.push(`<path d="M${fmt(sx)} ${fmt(sy)} C ${fmt(sx + 50)} ${fmt(sy - 30)}, ${fmt(hx)} ${fmt(first.bottom ? hy + 70 : hy - 70)}, ${fmt(hx)} ${fmt(hy)}" fill="none" stroke="${colour}" stroke-width="3" stroke-linecap="round" opacity="0.92"/>`);
    out.push(`<circle cx="${fmt(sx)}" cy="${fmt(sy)}" r="4.5" fill="${colour}" stroke="#ffffff" stroke-width="1.2"/>`);
    out.push(`<rect x="${fmt(hx - 2)}" y="${fmt(hy - 2)}" width="4" height="4" fill="#d8dee4" stroke="#8090a0" stroke-width="0.3"/>`);
    // further pins of this net: breadboard jumpers, drawn as staples
    for (const sp of spots.slice(1)) {
      const [ax, ay] = bbAt(bb, first.bottom ? 'i' : 'b', first.col);
      const [bx2, by2] = bbAt(bb, sp.bottom ? 'i' : 'b', sp.col);
      let d;
      if (first.bottom === sp.bottom) {
        const lift = first.bottom ? 7 : -7;
        d = `M${fmt(ax)} ${fmt(ay)} L${fmt(ax)} ${fmt(ay + lift)} L${fmt(bx2)} ${fmt(by2 + lift)} L${fmt(bx2)} ${fmt(by2)}`;
      } else {
        // round the chip's far end, beyond its last column
        const chip = bb.chips.find(c => c.col0 <= Math.max(first.col, sp.col) && c.col0 + c.half > Math.min(first.col, sp.col)) ?? bb.chips[0];
        const [ex] = bbAt(bb, 'a', chip.col0 + chip.half);
        d = `M${fmt(ax)} ${fmt(ay)} L${fmt(ax)} ${fmt(ay + (first.bottom ? 7 : -7))} L${fmt(ex)} ${fmt(ay + (first.bottom ? 7 : -7))} L${fmt(ex)} ${fmt(by2 + (sp.bottom ? 7 : -7))} L${fmt(bx2)} ${fmt(by2 + (sp.bottom ? 7 : -7))} L${fmt(bx2)} ${fmt(by2)}`;
      }
      out.push(`<path d="${d}" fill="none" stroke="${colour}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
    out.push('</g>');
  }
}

/** Pixel position of grid coordinate `v` (same for x and y). */
export const platePx = px;

/**
 * The preview's pixel size: the plate, and the breadboard beside it when
 * chips sit there. A live overlay uses the same box (viewBox) so it lines up
 * with the static plate at any scale.
 */
export function plateCanvasSize(layout) {
  const W = PAD * 2 + (layout.w - 1) * PITCH;
  const plateH = PAD * 2 + (layout.h - 1) * PITCH;
  const bb = breadboardPlan(layout, W, plateH);
  const H = Math.max(plateH, bb ? bb.board.y + bb.fp.h / 2 + 10 : 0);
  const totalW = bb ? bb.board.x + bb.fp.w / 2 + 12 : W;
  return { W, plateH, H, totalW, bb };
}

export function renderStudGridSvg(layout) {
  NAMES = designators(layout.pieces);
  const { W, plateH, H, totalW, bb } = plateCanvasSize(layout);
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${H}" width="${totalW}" height="${H}" font-family="Helvetica, Arial, sans-serif">`);
  out.push('<defs><radialGradient id="sg-metal" cx="0.38" cy="0.35" r="0.75"><stop offset="0" stop-color="#ffffff"/><stop offset="0.45" stop-color="#cfd5db"/><stop offset="1" stop-color="#7b838c"/></radialGradient></defs>');
  out.push(`<rect x="0" y="0" width="${W}" height="${plateH}" rx="14" fill="#e6eaee" stroke="#b8c0c8"/>`);
  if (bb) drawBreadboard(bb, out);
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
    const fill = mod.kind === 'holder_2aa' || mod.kind === 'holder_3aa' ? '#cdd6e2' : (CAT_FILL[mod.cat] ?? '#888');
    const ink = DARK_INK.has(mod.cat) ? '#2a2f36' : '#ffffff';
    const pts = [...g.snaps, ...g.body].map(p => [px(p.x), px(p.y)]);
    const isBattery = pc.type === 'part' && ['battery', 'vsource', 'holder_2aa', 'holder_3aa', 'wall_plug'].includes(mod.kind);
    const R = isBattery ? 24 : pc.type === 'wire' ? 14 : 19;
    out.push(`<g class="piece ${pc.type}" data-part="${esc(pc.part ?? '')}" data-level="${l}">`);
    plate(pathOf(hull(pts)), R, fill, l, out);

    if (pc.type === 'wire') {
      const ends = [...g.snaps].sort((a, b) => a.x - b.x || a.y - b.y);
      out.push(`<path class="trace" d="M${px(ends[0].x)} ${px(ends[0].y)} L${px(ends.at(-1).x)} ${px(ends.at(-1).y)}" stroke="#ffffff" stroke-width="3" stroke-linecap="round" opacity="0.85"/>`);
    } else if (isBattery) {
      batteryFace(pc, g, out);
    } else {
      const kindOf = pc.kind ?? mod.kind;
      const art = PLATE_OVERRIDES[mod.kind] ?? shapeFor(kindOf, pc.params ?? {}) ?? PLATE_SYMBOLS[kindOf] ?? null;
      const fit = art ? printSymbol(art, g.snaps, ink, out) : null;
      // Designator and value, printed beside the symbol on the plate.
      const name = shortLabel(pc), val = valueText(pc);
      // A label that is just the value ("47 nF") is not printed twice.
      const squash = (t) => t.replace(/\s/g, '').toLowerCase();
      const label = !val || squash(name).includes(squash(val)) ? name : `${name} ${val}`;
      const ends = g.snaps.map(s => [px(s.x), px(s.y)]);
      const span = Math.max(...ends.flatMap(a => ends.map(b => Math.hypot(a[0] - b[0], a[1] - b[1]))));
      if (fit && art.label) {
        // A symbol that names its own free spot for the label.
        const [lx, ly] = fit.map([art.label.x, art.label.y]);
        out.push(axisText(lx, ly, 0, fitFont(label, 34, 7.5), ink, label));
      } else if (fit) {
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
        let nx = dx / dl, ny = dy / dl;
        let off = 24;
        let size = fitFont(label, mod.squares.length ? 2 * R : span + R);
        if (!mod.squares.length) {
          // Across the plate: where the printed symbol actually reaches, and
          // which side leaves the label more room. The label goes in the gap
          // between the symbol and the plate's rim, never over the symbol.
          let lo = 0, hi = 0;
          for (const q of symbolPoints(art)) {
            const [mx, my] = fit.map(q);
            const t = (mx - cx) * nx + (my - cy) * ny;
            if (t < lo) lo = t; if (t > hi) hi = t;
          }
          const inner = R - 2.5;
          const roomPos = inner - hi, roomNeg = inner + lo;
          const side = roomPos >= roomNeg ? 1 : -1;
          const room = Math.max(roomPos, roomNeg);
          size = fmt(Math.max(5, Math.min(Number(size), room - 1)));
          off = side * (inner - Math.max(room, Number(size) + 1) / 2);
          // off is measured along +n; flip the frame so `off` is positive
          if (side < 0) { nx = -nx; ny = -ny; off = -off; }
        }
        const x = cx + nx * off, y = cy + ny * off;
        const axis = Math.atan2(ny, nx) * 180 / Math.PI - 90;
        out.push(axisText(x, y, mod.squares.length ? 0 : axis, size, ink, label));
      } else {
        const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        out.push(axisText(cx, cy, 0, fitFont(label, span + R, 8), ink, label));
      }
    }
    for (const s of g.snaps) out.push(snap(s.x, s.y));
    if (pc.type === 'wire' && g.snaps.length === 2) {
      const [a, b] = g.snaps;
      out.push(`<text x="${fmt((px(a.x) + px(b.x)) / 2)}" y="${fmt((px(a.y) + px(b.y)) / 2)}" font-size="8" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#ffffff">2</text>`);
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
    } else if (pc.type === 'clip' && pc.role !== 'bridge') {
      const colour = '#127a5b';
      out.push(`<g class="clip">${snap(pc.x, pc.y)}<circle cx="${px(pc.x)}" cy="${px(pc.y)}" r="4" fill="${colour}"/><text x="${px(pc.x) + 10}" y="${px(pc.y) - 9}" font-size="8" fill="${colour}">${esc(`${pc.part}.${pc.terminal}`)}</text></g>`);
    }
  }
  // Single snaps hide under what they hold up. A tag beside the stud, like
  // the "1" printed on the real piece, says how many are stacked there.
  const stacked = new Map();
  for (const s of layout.spacers ?? []) {
    const k = `${s.x},${s.y}`;
    stacked.set(k, [...(stacked.get(k) ?? []), s.level]);
  }
  for (const [k, levels] of stacked) {
    const [x, y] = k.split(',').map(Number);
    const tx = px(x) - 12, ty = px(y) + 12, label = levels.length > 1 ? `1×${levels.length}` : '1';
    const w = label.length > 1 ? 20 : 12;
    out.push(`<g class="single-snap-tag" data-levels="${levels.join(' ')}"><title>${levels.length} single snap${levels.length > 1 ? 's' : ''} under this stud (level ${levels.join(', ')})</title>` +
      `<rect x="${fmt(tx - w / 2)}" y="${fmt(ty - 6)}" width="${w}" height="12" rx="6" fill="#2f5fb3" stroke="#ffffff" stroke-width="1.2"/>` +
      `<text x="${fmt(tx)}" y="${fmt(ty + 0.5)}" font-size="8" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#ffffff">${label}</text></g>`);
  }
  if (bb) drawLeads(bb, out);
  out.push('</svg>');
  return out.join('\n');
}
