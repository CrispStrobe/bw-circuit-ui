import React from 'react';
import { describeDecodedMap } from '../model/decoded-map.js';

const rowStyle = (clickable) => ({
  cursor: clickable ? 'pointer' : 'default',
  display: 'grid',
  gridTemplateColumns: '92px 1fr 1fr 160px',
  gap: 6,
  padding: '2px 4px',
  borderRadius: 3,
});

function Rows({ rows, onSelectPart, onSelectRow }) {
  if (!rows.length) return <div style={{color: '#64748b', marginLeft: 8}}>none</div>;
  return rows.map((row, i) => (
    <div key={`${row.name}-${i}`} data-decoded-row={row.name} data-decoded-part={row.partId || ''}
      role={row.partId ? 'button' : undefined}
      onClick={row.partId ? () => (onSelectRow ? onSelectRow(row) : onSelectPart?.(row.partId)) : undefined}
      style={rowStyle(Boolean(row.partId))}>
      <span style={{color: '#93c5fd'}}>{row.range}</span>
      <span style={{color: '#e2e8f0'}}>{row.name}</span>
      <span style={{color: '#94a3b8'}}>{row.type}</span>
      <span style={{color: '#a7f3d0'}}>{row.aliases && row.aliases.length ? row.aliases.join(', ') : row.note || ''}</span>
    </div>
  ));
}

export function DecodedMapPanel({ result, onSelectPart, onSelectRow, onSelectConflict, lang = 'en' }) {
  const map = describeDecodedMap(result);
  if (!map) return null;
  const german = /^de/i.test(lang);
  return (
    <div data-decoded-map style={{marginTop: 6, fontSize: 10, fontFamily: 'monospace', lineHeight: 1.45}}>
      <div data-decoded-section="memory">
        <div style={{color: '#cbd5e1', fontWeight: 600}}>{german ? 'Speicherkarte' : 'Memory map'}</div>
        <Rows rows={map.memory} onSelectPart={onSelectPart} onSelectRow={onSelectRow} />
        {map.unmappedMemory.length > 0 && (
          <div data-decoded-unmapped="memory" style={{color: '#94a3b8', marginLeft: 4, marginTop: 2}}>
            {german ? 'Nicht belegt' : 'Unmapped'}: {map.unmappedMemory.map((g) => g.range).join(', ')}
          </div>
        )}
      </div>
      {(map.io.length > 0 || map.kind === 'z80') && (
        <div data-decoded-section="io" style={{marginTop: 4}}>
          <div style={{color: '#cbd5e1', fontWeight: 600}}>{german ? 'E/A-Portkarte' : 'I/O port map'}</div>
          <Rows rows={map.io} onSelectPart={onSelectPart} onSelectRow={onSelectRow} />
          {map.unmappedIo.length > 0 && (
            <div data-decoded-unmapped="io" style={{color: '#94a3b8', marginLeft: 4, marginTop: 2}}>
              {german ? 'Nicht belegt' : 'Unmapped'}: {map.unmappedIo.map((g) => g.range).join(', ')}
            </div>
          )}
        </div>
      )}
      {map.conflicts.length > 0 && (
        <div data-decoded-conflicts style={{color: '#fbbf24', marginTop: 4}}>
          {map.conflicts.map((c, i) => (
            <div key={i} data-decoded-conflict={c.addressText}
              role={onSelectConflict ? 'button' : undefined}
              onClick={onSelectConflict ? () => onSelectConflict(c) : undefined}
              style={{cursor: onSelectConflict ? 'pointer' : 'default'}}>
              {c.reason}
              {c.parts.length > 0 && <span style={{color: '#94a3b8'}}> · {c.addressText} · {c.parts.join(', ')}</span>}
            </div>
          ))}
        </div>
      )}
      {map.refusals.length > 0 && map.conflicts.length === 0 && (
        <div data-decoded-refusals style={{color: '#fbbf24', marginTop: 4}}>
          {map.refusals.map((r, i) => <div key={i}>{r}</div>)}
        </div>
      )}
    </div>
  );
}
