/**
 * BoardAnnotations — lightweight draggable SVG text notes on the board canvas (UI-ANNOTATE).
 *
 * Purely visual; never participates in electrical connectivity or DRC.
 */

import React, { useState, useRef } from 'react';
import { DEFAULT_ANNOTATION_COLOR } from '../model/annotations.js';

/**
 * @param {{
 *   annotations: Array<{ id: string, x: number, y: number, text: string, color?: string }>,
 *   onMove?: (id: string, x: number, y: number) => void,
 *   onRemove?: (id: string) => void,
 *   eventToWorld?: (e: PointerEvent | React.PointerEvent) => { x: number, y: number },
 * }} props
 */
export function BoardAnnotations({ annotations, onMove, onRemove, eventToWorld }) {
  const [dragging, setDragging] = useState(null); // { id, offsetX, offsetY, x, y }
  const dragRef = useRef(null);

  if (!Array.isArray(annotations) || annotations.length === 0) return null;

  const startDrag = (e, note) => {
    if (!onMove || !eventToWorld) return;
    e.stopPropagation();
    const world = eventToWorld(e);
    const state = {
      id: note.id,
      offsetX: world.x - note.x,
      offsetY: world.y - note.y,
      x: note.x,
      y: note.y,
    };
    dragRef.current = state;
    setDragging(state);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* non-browser */ }
  };

  const moveDrag = (e) => {
    const cur = dragRef.current;
    if (!cur || !eventToWorld) return;
    e.stopPropagation();
    const world = eventToWorld(e);
    const next = { ...cur, x: Math.round(world.x - cur.offsetX), y: Math.round(world.y - cur.offsetY) };
    dragRef.current = next;
    setDragging(next);
  };

  const endDrag = (e) => {
    const cur = dragRef.current;
    if (!cur) return;
    e.stopPropagation();
    dragRef.current = null;
    setDragging(null);
    if (onMove) onMove(cur.id, cur.x, cur.y);
  };

  return (
    <g data-board-annotations="">
      {annotations.map((note) => {
        const isDragged = dragging && dragging.id === note.id;
        const nx = isDragged ? dragging.x : note.x;
        const ny = isDragged ? dragging.y : note.y;
        const lines = String(note.text || '').split('\n');
        const maxChars = Math.max(10, ...lines.map(l => l.length));
        const width = Math.min(240, Math.max(92, maxChars * 6.5 + 18));
        const height = Math.max(28, lines.length * 14 + 14);
        const fill = note.color || DEFAULT_ANNOTATION_COLOR;

        return (
          <g
            key={note.id}
            data-annotation-id={note.id}
            transform={`translate(${nx}, ${ny})`}
            style={{ cursor: onMove ? (isDragged ? 'grabbing' : 'grab') : 'default' }}
            onPointerDown={(e) => startDrag(e, note)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              rx={4}
              fill={fill}
              stroke="#64748b"
              strokeWidth={1}
              opacity={0.95}
            />
            {lines.map((line, idx) => (
              <text
                key={idx}
                x={8}
                y={16 + idx * 14}
                fill="#0f172a"
                fontSize={10.5}
                fontFamily="ui-sans-serif, system-ui, sans-serif"
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {line}
              </text>
            ))}
            {onRemove && (
              <g
                transform={`translate(${width - 12}, 4)`}
                style={{ cursor: 'pointer' }}
                onPointerDown={(e) => { e.stopPropagation(); onRemove(note.id); }}
              >
                <rect x={-2} y={-2} width={12} height={12} rx={2} fill="transparent" />
                <text x={4} y={8} textAnchor="middle" fill="#475569" fontSize={10} fontFamily="sans-serif">×</text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}
