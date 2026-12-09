/**
 * Shared geometry for the Plate view's overlays: where a piece's points are
 * in pixels, an invisible hit area over a whole piece, and the drag layer
 * both editing modes use (StudGridPanel "Move pieces", PlateEditor "Edit
 * plate").
 */
import React, { useState } from 'react';
import { moduleById, placedGeometry } from '../model/studgrid/catalogue.js';
import { platePx, PITCH } from '../model/studgrid/svg.js';

/** Pixel points of a placed piece (snaps and body). */
export function piecePoints(pc) {
  const g = placedGeometry(moduleById(pc.module), pc.x, pc.y, pc.rot);
  return [...g.snaps, ...g.body];
}
/** An invisible hit area over a whole piece: its points and the plate between them. */
export function hitArea(pts, extra = {}) {
  const d = 'M' + pts.map(p => `${platePx(p.x)} ${platePx(p.y)}`).join(' L');
  return (
    <path d={pts.length > 1 ? d : `${d} l0.01 0`} fill="none" stroke="#000" strokeOpacity={0.001}
      strokeWidth={PITCH * 0.84} strokeLinecap="round" strokeLinejoin="round" {...extra} />
  );
}
/**
 * Drag, select, and drop pieces. `movable(pc)` says which pieces take part;
 * `onDrop(index, to)` gets the grid position a drag ends on.
 */
export function MoveOverlay({ layout, selected, onSelect, onDrop, svgRef, movable }) {
  const [drag, setDrag] = useState(null); // {index, sx, sy, dx, dy}
  const toSvg = (e) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM?.();
    if (!m) return { x: e.clientX, y: e.clientY };
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  };
  const out = [];
  layout.pieces.forEach((pc, index) => {
    if (!movable(pc)) return;
    const pts = piecePoints(pc);
    const isSel = selected === index;
    const isDrag = drag?.index === index;
    const off = isDrag ? { x: Math.round(drag.dx / PITCH), y: Math.round(drag.dy / PITCH) } : { x: 0, y: 0 };
    out.push(
      <g key={`mv-${index}`} data-plate-piece={index} data-piece-key={pc.key ?? ''} data-piece-part={pc.part ?? ''}
        style={{ cursor: isDrag ? 'grabbing' : 'grab' }}
        onPointerDown={(e) => {
          e.stopPropagation();
          // The editor's keys (R, Delete, arrows) are read by the designer's
          // focusable root around this view.
          e.currentTarget.ownerSVGElement?.closest?.('[tabindex="0"]')?.focus?.({ preventScroll: true });
          e.currentTarget.setPointerCapture?.(e.pointerId);
          const p = toSvg(e);
          setDrag({ index, sx: p.x, sy: p.y, dx: 0, dy: 0 });
          onSelect(index);
        }}
        onPointerMove={(e) => {
          if (!isDrag) return;
          const p = toSvg(e);
          setDrag(d => d && ({ ...d, dx: p.x - d.sx, dy: p.y - d.sy }));
        }}
        onPointerUp={() => {
          if (!isDrag) return;
          setDrag(null);
          if (off.x || off.y) onDrop(index, { x: pc.x + off.x, y: pc.y + off.y, rot: pc.rot, level: pc.level ?? 1 });
        }}
        onPointerCancel={() => setDrag(null)}>
        {hitArea(pts.map(p => ({ x: p.x + off.x, y: p.y + off.y })),
          isDrag ? { stroke: '#60a5fa', strokeOpacity: 0.35 } : {})}
        {isSel && pts.map((p, i) => (
          <circle key={i} cx={platePx(p.x + off.x)} cy={platePx(p.y + off.y)} r={PITCH * 0.42}
            fill="none" stroke="#f1c40f" strokeWidth={2} strokeDasharray="5 3" pointerEvents="none" />
        ))}
      </g>,
    );
  });
  return out;
}


/** The grid point under a pointer event on the overlay svg, or null off the plate. */
export function gridPointOf(e, svg, layout) {
  const m = svg?.getScreenCTM?.();
  if (!m) return null;
  const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
  const q = p.matrixTransform(m.inverse());
  const x = Math.round((q.x - platePx(0)) / PITCH), y = Math.round((q.y - platePx(0)) / PITCH);
  return x >= 0 && y >= 0 && x < layout.w && y < layout.h ? { x, y } : null;
}
