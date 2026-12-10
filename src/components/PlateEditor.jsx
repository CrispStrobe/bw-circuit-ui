/**
 * Plate view, "Edit plate" mode: the plate is edited freely, then read back
 * into the circuit (docs/STUDGRID.md, "Editing the plate (rebuilds the
 * circuit)").
 *
 * Pieces are added from the piece list, moved, rotated, raised, removed, and
 * resistors / capacitors / pots get a value. Nothing touches the circuit
 * until "Rebuild circuit": then studgrid/translate.js derives the netlist
 * from the plate's geometry and writes it back as the circuit, ONE undo
 * step. Where it cannot, it says what could not be translated and changes
 * nothing.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { renderStudGridSvg } from '../model/studgrid/index.js';
import { moduleById, plateModuleFor } from '../model/studgrid/catalogue.js';
import { plateCanvasSize } from '../model/studgrid/svg.js';
import { verifyLayout } from '../model/studgrid/verify.js';
import { plateToCircuit, NEW_PIECE_PREFIX } from '../model/studgrid/translate.js';
import { storablePlate } from '../model/studgrid/edit.js';
import { MoveOverlay, gridPointOf } from './plate-geometry.jsx';
import { parseSi, formatSi } from '../model/si.js';
import { t } from '../i18n/strings.js';

/** Bars: plate-only pieces (the parts come from the designer's palette). */
export const PLATE_BARS = Object.freeze(['wire2', 'wire3', 'wire4', 'wire5', 'wire6', 'wire7']);
/** The value a piece shows in the value field, and the param it writes. */
const VALUE_PARAM = { resistor: 'ohms', potentiometer: 'ohms', capacitor: 'farads', polarized_cap: 'farads' };
const UNIT = { ohms: 'Ω', farads: 'F' };

let seq = 0;

export function PlateEditor({ circuit, result, base, lang, onRebuild, message, setMessage, actionsRef = null, onSelectionChange = null }) {
  const [draft, setDraft] = useState(() => storablePlate(base));
  const [selected, setSelected] = useState(null);
  const [placing, setPlacing] = useState(null);
  const [valueText, setValueText] = useState('');
  const svgRef = useRef(null);

  const physical = useMemo(() => verifyLayout(draft, { modules: [], externals: [] }), [draft]);
  const shown = useMemo(() => ({ ...draft, spacers: physical.spacerPoints }), [draft, physical]);
  const svg = useMemo(() => renderStudGridSvg(shown), [shown]);
  const size = useMemo(() => plateCanvasSize(shown), [shown]);
  const sel = selected != null ? draft.pieces[selected] : null;
  const valueKey = sel?.type === 'part' ? VALUE_PARAM[sel.kind] : null;

  const update = (index, patch) => {
    setDraft(d => ({ ...d, pieces: d.pieces.map((pc, i) => (i === index ? { ...pc, ...patch } : pc)) }));
    setMessage(null);
  };
  const select = (index) => {
    setSelected(index);
    const pc = draft.pieces[index];
    const k = pc?.type === 'part' ? VALUE_PARAM[pc.kind] : null;
    setValueText(k ? formatSi(Number(pc.edits?.[k] ?? pc.params?.[k] ?? 0)) : '');
  };
  // placing: {module, kind, params} for a part from the palette, {module} for a bar
  const add = (gp) => {
    const mod = placing && moduleById(placing.module);
    if (!mod) return;
    const piece = mod.cat === 'wire'
      ? { type: 'wire', module: mod.id, x: gp.x, y: gp.y, rot: 0, level: 1, net: 0 }
      : { type: 'part', part: `${NEW_PIECE_PREFIX}${mod.id}:${++seq}`, kind: placing.kind, module: mod.id,
        x: gp.x, y: gp.y, rot: 0, level: 1, params: { ...(placing.params ?? {}) } };
    setDraft(d => ({ ...d, pieces: [...d.pieces, piece] }));
    setSelected(draft.pieces.length);
    setPlacing(null);
    setMessage(null);
  };
  const remove = () => {
    if (selected == null) return;
    setDraft(d => ({ ...d, pieces: d.pieces.filter((_, i) => i !== selected) }));
    setSelected(null);
    setMessage(null);
  };

  // The designer's toolbar, menu, keys and parts palette act on the draft.
  const selectionRef = useRef(onSelectionChange);
  selectionRef.current = onSelectionChange;
  const selId = sel ? sel.part ?? `${sel.module}@${sel.x},${sel.y}` : null;
  useEffect(() => { selectionRef.current?.(new Set(selId ? [selId] : [])); }, [selId]);
  useEffect(() => {
    if (!actionsRef) return;
    actionsRef.current = {
      rotate: () => { if (sel) update(selected, { rot: (sel.rot + 1) % 4 }); },
      nudge: (dx, dy) => { if (sel) update(selected, { x: sel.x + dx, y: sel.y + dy }); },
      remove,
      place: (kind, params) => {
        const m = plateModuleFor(kind, params);
        if (!m) { setMessage({ ok: false, lines: [t('plateNoKitPiece', lang, { kind })] }); return true; }
        setPlacing({ module: m.module, kind: m.kind, params: m.params });
        return true;
      },
      clear: () => { setSelected(null); setPlacing(null); },
    };
  });

  const rebuild = () => {
    const plate = storablePlate(draft);
    const r = plateToCircuit(circuit.toJSON(), result, plate, { engineNets: circuit.resolvedNets });
    if (!r.ok) { setMessage({ ok: false, lines: [t('plateEditRefused', lang), ...r.reasons] }); return; }
    // The plate as built, its new pieces now named by their new components,
    // is stored with the circuit so the view keeps showing it.
    const stored = { ...plate, pieces: plate.pieces.map(pc => {
      if (pc.type !== 'part') return pc;
      if (r.plateIds?.[pc.part]) return { ...pc, ...r.plateIds[pc.part] };
      if (r.idMap[pc.part]) return { ...pc, part: r.idMap[pc.part], ...(moduleById(pc.module)?.cat === 'power' ? { kind: 'vsource' } : {}) };
      return pc;
    }) };
    onRebuild(r.circuit, { plate: stored });
    setDraft(stored);
    const rep = r.report;
    setMessage({ ok: true, lines: [
      t(rep.rewired ? 'plateEditRewired' : 'plateEditValues', lang),
      ...(rep.places ? [t('plateEditPlaces', lang, { kept: rep.places.kept.length, moved: rep.places.reseated.join(', ') || '—' })] : []),
      ...(rep.added.length ? [`+ ${rep.added.join(', ')}`] : []),
      ...(rep.removed.length ? [`− ${rep.removed.join(', ')}`] : []),
      ...(rep.changed.length ? [`~ ${rep.changed.join(', ')}`] : []),
      ...rep.notes,
    ] });
  };

  const mono = { fontFamily: 'monospace', fontSize: 11, color: '#cbd5e1' };
  const btn = { cursor: 'pointer', background: '#1e293b', color: '#e2e8f0', border: '1px solid #475569', borderRadius: 4, padding: '2px 8px' };
  return (
    <div data-plate-editor style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ ...mono, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <label>{t('plateBars', lang)}{' '}
          <select data-plate-editor-bars value={placing && moduleById(placing.module)?.cat === 'wire' ? placing.module : ''}
            onChange={(e) => setPlacing(e.target.value ? { module: e.target.value } : null)}
            style={{ ...btn, padding: '1px 4px' }}>
            <option value="">—</option>
            {PLATE_BARS.map(id => <option key={id} value={id}>{moduleById(id)?.code ?? id}</option>)}
          </select>
        </label>
        {placing && <span data-plate-editor-placing>{t('platePlaceHint', lang, { piece: moduleById(placing.module)?.code ?? placing.module })}</span>}
        {sel && (<>
          <button type="button" data-plate-editor-up style={btn} disabled={(sel.level ?? 1) >= draft.levels - 1}
            onClick={() => update(selected, { level: (sel.level ?? 1) + 1 })}>{t('plateLevelUp', lang)}</button>
          <button type="button" data-plate-editor-down style={btn} disabled={(sel.level ?? 1) <= 1}
            onClick={() => update(selected, { level: (sel.level ?? 1) - 1 })}>{t('plateLevelDown', lang)}</button>
          {valueKey && (
            <input data-plate-editor-value value={valueText} size={8} aria-label={valueKey}
              onChange={(e) => setValueText(e.target.value)}
              onBlur={() => {
                const v = parseSi(String(valueText).replace(/[ΩF]$/, ''));
                if (Number.isFinite(v) && v > 0) update(selected, { edits: { ...(sel.edits ?? {}), [valueKey]: v }, params: { ...sel.params, [valueKey]: v } });
              }}
              style={{ ...btn, width: 70 }} />
          )}
          {valueKey && <span>{UNIT[valueKey]}</span>}
        </>)}
        <button type="button" data-plate-editor-rebuild onClick={rebuild}
          style={{ ...btn, background: '#1d4ed8' }}>{t('plateRebuild', lang)}</button>
        <button type="button" data-plate-editor-discard style={btn}
          onClick={() => { setDraft(storablePlate(base)); setSelected(null); setMessage(null); }}>{t('plateDiscardEdits', lang)}</button>
      </div>
      {!physical.ok && (
        <div data-plate-editor-rule style={{ ...mono, color: '#fbbf24' }}>
          {t('plateEditRule', lang, { n: physical.errors.length })} {physical.errors[0]}
        </div>
      )}
      {message && (
        <div data-plate-editor-message={message.ok ? 'rebuilt' : 'refused'} role="status"
          style={{ ...mono, color: message.ok ? '#86efac' : '#fbbf24' }}>
          {message.lines.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      )}
      <style>{'[data-plate-editor-svg] > svg { max-width: 100%; height: auto; display: block; }'}</style>
      <div style={{ overflow: 'auto', maxWidth: '100%' }}>
        <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', verticalAlign: 'top' }}>
          <div data-plate-editor-svg dangerouslySetInnerHTML={{ __html: svg }} />
          <svg ref={svgRef} data-studgrid-overlay viewBox={`0 0 ${size.totalW} ${size.H}`} preserveAspectRatio="xMinYMin meet"
            style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', touchAction: 'none',
              cursor: placing ? 'copy' : 'default' }}
            onPointerDown={(e) => {
              if (placing) { const gp = gridPointOf(e, svgRef.current, draft); if (gp) add(gp); return; }
              setSelected(null);
            }}>
            <MoveOverlay layout={draft} selected={selected} svgRef={svgRef}
              movable={(pc) => pc.type === 'part' || pc.type === 'wire'}
              onSelect={select} onDrop={(i, to) => update(i, { x: to.x, y: to.y })} />
          </svg>
        </div>
      </div>
    </div>
  );
}

export default PlateEditor;
