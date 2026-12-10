/**
 * Layout quality as numbers (scripts/studgrid-metrics.mjs,
 * scripts/studgrid-precompute.mjs): jumpers, pieces, wires, spacers, highest
 * level, studs above level 2, raised and buried parts, plate area.
 *
 * @module
 */
import { moduleById, placedGeometry } from './catalogue.js';

/** Points a piece's face spans: its snaps, body, and the midpoints between adjacent snaps. */
function facePoints(pc) {
  const g = placedGeometry(moduleById(pc.module), pc.x, pc.y, pc.rot);
  return [...g.snaps, ...g.body].map(p => `${p.x},${p.y}`);
}

export function metricsOf(layout) {
  const pieces = layout.pieces;
  const parts = pieces.filter(p => p.type === 'part');
  const above = new Map(); // "x,y" -> highest level occupied by a non-part-own piece
  const occ = [];
  for (const pc of pieces) {
    if (pc.type === 'jumper' || pc.type === 'clip') continue;
    for (const k of facePoints(pc)) occ.push({ k, level: pc.level, pc });
  }
  // Buried: another PART sits above any point of my face, or anything sits
  // on my body. A wire joined onto my end snap is normal stacking, not a
  // burial.
  let covered = 0;
  for (const p of parts) {
    const g = placedGeometry(moduleById(p.module), p.x, p.y, p.rot);
    const mine = new Set(facePoints(p));
    const body = new Set(g.body.map(b => `${b.x},${b.y}`));
    // a piece above my body, or one piece above two or more of my points
    // (it lies along or across my face, not just joined at one end)
    const over = new Map();
    for (const o of occ) {
      if (o.pc === p || o.level <= p.level || !mine.has(o.k)) continue;
      if (body.has(o.k)) { over.set(o.pc, 99); break; }
      over.set(o.pc, (over.get(o.pc) ?? 0) + 1);
    }
    if ([...over.values()].some(n => n >= 2)) covered++;
  }
  let maxLevel = 1, high = 0;
  for (const o of occ) { maxLevel = Math.max(maxLevel, o.level); if (o.level > 2) high++; }
  return {
    jumpers: pieces.filter(p => p.type === 'jumper').length,
    pieces: pieces.filter(p => p.type !== 'clip').length,
    wires: pieces.filter(p => p.type === 'wire').length,
    spacers: (layout.spacers ?? []).length,
    maxLevel, high,
    raisedParts: parts.filter(p => p.level > 1).length,
    buriedParts: covered,
    area: layout.w * layout.h,
  };
}
