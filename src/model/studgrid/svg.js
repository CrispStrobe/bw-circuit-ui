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
const PLATE_OVERRIDES = {
  potentiometer: {
    paths: [
      'M -56 0 L -42 0 L -39 -5 L -33 5 L -27 -5 L -21 5 L -18 0 L -8 0',
      'M 8 0 L 18 0 L 21 -5 L 27 5 L 33 -5 L 39 5 L 42 0 L 56 0',
      'M 0 17 L 0 9 M -3.5 12.5 L 0 9 L 3.5 12.5',
    ],
    anchors: { a: { x: -56, y: 0 }, wiper: { x: 0, y: 0 }, b: { x: 56, y: 0 } },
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

function batteryFace(pc, g, out) {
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
// The kit has no IC pieces. A chip sits on a small breadboard beside the
// plate, straddling its centre channel, and each of its nets that the plate
// needs runs over a snap-to-pin lead: snap on a stud, pin in the chip's
// column. Pins of one net on one chip are joined on the breadboard.

const HP = 14; // breadboard hole pitch in the drawing
const LEAD_COLOURS = ['#d64545', '#2f6fd6', '#e0a11b', '#2e9e5b', '#8e44ad', '#e06a1b', '#1b9aa8', '#7a5230'];

function breadboardPlan(layout, W, plateH) {
  const clips = layout.pieces.filter(pc => pc.type === 'clip' && pc.role === 'bridge');
  if (clips.length === 0) return null;
  const tapsOf = (c) => c.taps ?? [{ part: c.part, kind: c.kind, terminal: c.terminal }];
  const chips = [];
  for (const c of clips) {
    for (const t of tapsOf(c)) {
      if (chips.some(k => k.part === t.part)) continue;
      const pins = icPins(t.kind) ?? [...new Set(clips.flatMap(tapsOf).filter(u => u.part === t.part).map(u => u.terminal))];
      chips.push({ part: t.part, kind: t.kind ?? c.kind, pins });
    }
  }
  let col = 2;
  for (const chip of chips) {
    chip.half = Math.ceil(chip.pins.length / 2);
    chip.col0 = col;
    col += chip.half + 3;
  }
  const cols = col - 1;
  const w = (cols + 1) * HP, h = 15 * HP;
  const x0 = W + 28, y0 = Math.max(10, (plateH - h) / 2);
  return { chips, leads: clips.map(c => ({ clip: c, taps: tapsOf(c) })), x0, y0, w, h, cols };
}

/** Hole centre: column c (0..cols), row r (0..4 top half, 5..9 bottom half). */
function bbHole(bb, c, r) {
  return [bb.x0 + HP * (c + 0.5), bb.y0 + HP * (r < 5 ? 1.5 + r : 3.5 + r)];
}

/** Column and side of pin i: pins 1..N/2 along the bottom left to right, the rest back along the top. */
function pinSpot(chip, i) {
  return i < chip.half ? { c: chip.col0 + i, bottom: true } : { c: chip.col0 + (chip.pins.length - 1 - i), bottom: false };
}

function drawBreadboard(bb, out) {
  out.push(`<g class="breadboard"><rect x="${fmt(bb.x0)}" y="${fmt(bb.y0)}" width="${fmt(bb.w)}" height="${fmt(bb.h)}" rx="8" fill="#f6f3ea" stroke="#c9c2ae"/>`);
  const [, gy] = bbHole(bb, 0, 4), [, gy2] = bbHole(bb, 0, 5);
  out.push(`<rect x="${fmt(bb.x0 + 4)}" y="${fmt((gy + gy2) / 2 - 3)}" width="${fmt(bb.w - 8)}" height="6" fill="#e2dccb"/>`);
  for (let c = 0; c <= bb.cols; c++) {
    for (let r = 0; r < 10; r++) {
      const [x, y] = bbHole(bb, c, r);
      out.push(`<rect x="${fmt(x - 2)}" y="${fmt(y - 2)}" width="4" height="4" rx="0.8" fill="#8d8676"/>`);
    }
  }
  for (const chip of bb.chips) {
    const [xa, ya] = bbHole(bb, chip.col0, 4), [xb, yb] = bbHole(bb, chip.col0 + chip.half - 1, 5);
    out.push(`<g class="bb-chip" data-part="${esc(chip.part)}">`);
    out.push(`<rect x="${fmt(xa - HP / 2 + 1)}" y="${fmt(ya + 2)}" width="${fmt(xb - xa + HP - 2)}" height="${fmt(yb - ya - 4)}" rx="2" fill="#1d2127"/>`);
    out.push(`<path d="M${fmt(xa - HP / 2 + 1)} ${fmt((ya + yb) / 2 - 4)} a 4 4 0 0 1 0 8" fill="#4a5059"/>`);
    out.push(axisText((xa + xb) / 2 + 2, (ya + yb) / 2, 0, 7.5, '#e9ecef', `${NAMES.get(chip.part) ?? chip.part} ${String(chip.kind).replace(/^timer_/, '')}`.slice(0, 18)));
    chip.pins.forEach((name, i) => {
      const { c, bottom } = pinSpot(chip, i);
      // the pin name runs up the column, between the chip and the lead's hole
      const [x, y] = bbHole(bb, c, bottom ? 7 : 2);
      out.push(`<text x="${fmt(x)}" y="${fmt(y)}" font-size="6" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="#5d574a" transform="rotate(-90 ${fmt(x)} ${fmt(y)})">${i + 1} ${esc(String(name).slice(0, 5))}</text>`);
    });
    out.push('</g>');
  }
  out.push('</g>');
}

function drawLeads(bb, out) {
  let k = 0;
  for (const { clip: lead, taps } of bb.leads) {
    {
      const colour = LEAD_COLOURS[k++ % LEAD_COLOURS.length];
      const pins = taps.map(t => `${t.part}.${t.terminal}`);
      const spots = taps.map(t => {
        const chip = bb.chips.find(c => c.part === t.part);
        const i = chip.pins.indexOf(t.terminal);
        return i < 0 ? null : pinSpot(chip, i);
      }).filter(Boolean);
      if (spots.length === 0) continue;
      const first = spots[0];
      const [hx, hy] = bbHole(bb, first.c, first.bottom ? 9 : 0);
      const sx = px(lead.x), sy = px(lead.y);
      const dx = Math.max(60, (hx - sx) * 0.5);
      out.push(`<g class="bb-lead" data-part="${esc(lead.part)}" data-pins="${esc(pins.join(' '))}">`);
      out.push(snap(lead.x, lead.y));
      out.push(`<path d="M${fmt(sx)} ${fmt(sy)} C ${fmt(sx + dx * 0.4)} ${fmt(sy - 40)}, ${fmt(hx)} ${fmt(first.bottom ? hy + 60 : hy - 60)}, ${fmt(hx)} ${fmt(hy)}" fill="none" stroke="${colour}" stroke-width="3" stroke-linecap="round" opacity="0.92"/>`);
      out.push(`<circle cx="${fmt(sx)}" cy="${fmt(sy)}" r="4.5" fill="${colour}" stroke="#ffffff" stroke-width="1.2"/>`);
      out.push(`<rect x="${fmt(hx - 2.5)}" y="${fmt(hy - 2.5)}" width="5" height="5" fill="${colour}"/>`);
      // further pins of this net: a short breadboard jumper from the first
      for (const sp of spots.slice(1)) {
        const [ax, ay] = bbHole(bb, first.c, first.bottom ? 8 : 1);
        const [bx2, by2] = bbHole(bb, sp.c, sp.bottom ? 8 : 1);
        const bend = (first.bottom === sp.bottom) ? (first.bottom ? 14 : -14) : 0;
        const midX = first.bottom === sp.bottom ? (ax + bx2) / 2 : bb.x0 + bb.w - 6;
        out.push(`<path d="M${fmt(ax)} ${fmt(ay)} Q ${fmt(midX)} ${fmt((ay + by2) / 2 + bend)} ${fmt(bx2)} ${fmt(by2)}" fill="none" stroke="${colour}" stroke-width="2" stroke-linecap="round"/>`);
        out.push(`<rect x="${fmt(ax - 2)}" y="${fmt(ay - 2)}" width="4" height="4" fill="${colour}"/><rect x="${fmt(bx2 - 2)}" y="${fmt(by2 - 2)}" width="4" height="4" fill="${colour}"/>`);
      }
      out.push('</g>');
    }
  }
}

export function renderStudGridSvg(layout) {
  NAMES = designators(layout.pieces);
  const W = PAD * 2 + (layout.w - 1) * PITCH;
  const plateH = PAD * 2 + (layout.h - 1) * PITCH;
  const bb = breadboardPlan(layout, W, plateH);
  const H = Math.max(plateH, bb ? bb.y0 + bb.h + 12 : 0);
  const totalW = bb ? bb.x0 + bb.w + 12 : W;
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
    const fill = CAT_FILL[mod.cat] ?? '#888';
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
  if (bb) drawLeads(bb, out);
  out.push('</svg>');
  return out.join('\n');
}
