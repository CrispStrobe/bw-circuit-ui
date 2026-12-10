/**
 * Plate view — the circuit converted to a Stud Grid press-stud plate.
 *
 * The canvas stays the source of truth, like the Schematic view: parts and
 * connections are edited there. A conversion takes from a few hundred
 * milliseconds to a few seconds (beam search + routing), so it runs in a
 * module worker (studgrid/client.js) and the page stays live; where no worker
 * can run it falls back to the main thread. Results are cached by circuit
 * signature, so switching views back and forth costs nothing.
 *
 * Gallery examples are converted ahead of time (studgrid/precomputed.js,
 * scripts/studgrid-precompute.mjs): when the host passes
 * `getPrecomputedPlate(key)` and has an entry for exactly this circuit, the
 * view uses it without converting. A miss, or any edit that changes what the
 * converter reads (and so the key), falls back to the live worker. Piece moves
 * stored as overrides apply on top either way.
 *
 * Every plate shown has passed verifyLayout (src/model/studgrid/verify.js);
 * a layout that fails it is shown as a failure, never as a plate.
 *
 * On top of the static plate SVG sits a live overlay with the same viewBox:
 *   - SIM: the designer's own simulation drawn on the pieces (studgrid/live.js)
 *     — lit LEDs and lamps, turning motors, sounding buzzers, current dots on
 *     the bars, and buttons / switches operable right on the plate. Nothing is
 *     simulated here; every reading comes from the board the editor reads.
 *   - Build: drag a piece to move it, or rotate / re-level the selected one.
 *     A move is kept only if the re-verified plate has exactly the circuit's
 *     nets (studgrid/edit.js); it is stored with the circuit as an override,
 *     one undo step.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderStudGridSvg, STUDGRID_NAME } from '../model/studgrid/index.js';
import { resolvePlate } from '../model/studgrid/client.js';
import { plateInput } from '../model/studgrid/precomputed.js';
import { platePx, plateCanvasSize, PITCH } from '../model/studgrid/svg.js';
import { piecePoints, hitArea, MoveOverlay } from './plate-geometry.jsx';
import { plateNetIds, readPlateLive, plateConductors, flowDuration, OPERABLE } from '../model/studgrid/live.js';
import { applyOverrides, movePiece, pieceKey, updateOverrides, adoptPlate, storablePlate } from '../model/studgrid/edit.js';
import { PlateEditor } from './PlateEditor.jsx';
import { toggleSwitch } from '../model/switch-controls.js';
import { downloadText } from '../model/exporters/download.js';
import { t } from '../i18n/strings.js';

// One cache for the session: signature → conversion result.
const cache = new Map();

/**
 * What the conversion reads, and nothing else: parts (kind, params, label) and
 * the ENGINE's resolved nets. Keyed on nets rather than wires, because a
 * breadboard seat changes connectivity without touching a wire.
 */
export function plateSignature(circuit) {
  if (!circuit) return null;
  const parts = (circuit.parts ?? []).map(p => [p.id, p.kind, p.params ?? null, p.label ?? null, p.terminals ?? null]);
  const nets = (circuit.resolvedNets ?? [])
    .map(n => n.terminals.map(t => `${t.part}.${t.terminal}`).sort().join(','))
    .sort();
  return JSON.stringify([circuit.vcc ?? 5, parts, nets]);
}

const LED_GLOW = {
  red: '#ff4433', green: '#33ff66', blue: '#3399ff', yellow: '#ffe033', white: '#ffffff',
  orange: '#ff9933', purple: '#c266ff', pink: '#ff66cc', ir: '#b03050',
};

const centreOf = (pts) => [
  pts.reduce((s, p) => s + platePx(p.x), 0) / pts.length,
  pts.reduce((s, p) => s + platePx(p.y), 0) / pts.length,
];

/** The simulation, drawn over the pieces. */
function LiveOverlay({ layout, netIds, live, parts }) {
  const states = readPlateLive(layout, {
    parts,
    ledBrightness: live.ledBrightness,
    buzzerTone: live.buzzerTone,
    deviceState: (id) => live.board?.getDeviceState?.(id) ?? null,
    rgbBrightness: (id) => live.board?.rgbLedBrightness?.(id) ?? null,
    control: (id) => live.board?.getControl?.(id),
  });
  const partById = new Map(parts.map(p => [p.id, p]));
  const out = [];
  const seen = new Set();
  for (const pc of layout.pieces) {
    if (pc.type !== 'part' || seen.has(pc.part)) continue;
    seen.add(pc.part);
    const st = states.get(pc.part);
    if (!st) continue;
    const pts = piecePoints(pc);
    const [cx, cy] = centreOf(pts);
    const key = `live-${pc.part}`;
    if (st.live === 'light' || st.live === 'lamp' || st.live === 'rgb') {
      const colour = st.live === 'rgb'
        ? `rgb(${Math.round(255 * st.rgb[0])},${Math.round(255 * st.rgb[1])},${Math.round(255 * st.rgb[2])})`
        : st.live === 'lamp' ? '#ffd966'
          : (LED_GLOW[String(partById.get(pc.part)?.params?.color ?? 'red').toLowerCase()] ?? LED_GLOW.red);
      const on = st.level > 0.01;
      out.push(
        <g key={key} data-plate-live={st.live} data-part={pc.part} data-level={st.level.toFixed(2)} pointerEvents="none">
          {on && <circle cx={cx} cy={cy} r={14 + 16 * st.level} fill={colour} opacity={0.25 + 0.55 * st.level}
            style={{ filter: 'blur(3px)' }} />}
          {on && <circle cx={cx} cy={cy} r={7} fill={colour} opacity={0.6 + 0.4 * st.level} />}
        </g>,
      );
    } else if (st.live === 'motor') {
      const w = st.speed;
      const turning = Math.abs(w) > 0.05;
      // A visible rotation rate: real rad/s, held to what the eye can follow.
      const dur = turning ? Math.min(3, Math.max(0.12, (2 * Math.PI) / Math.abs(w))) : 0;
      out.push(
        <g key={key} data-plate-live="motor" data-part={pc.part} data-speed={w.toFixed(2)} pointerEvents="none">
          <g transform={`rotate(${((st.angle * 180) / Math.PI).toFixed(1)} ${cx} ${cy})`}>
            <g>
              <circle cx={cx} cy={cy} r={11} fill="none" stroke="#fff" strokeWidth={2} opacity={0.9} />
              <path d={`M${cx - 11} ${cy} L${cx + 11} ${cy} M${cx} ${cy - 11} L${cx} ${cy + 11}`} stroke="#fff" strokeWidth={2.5} />
              {turning && <animateTransform attributeName="transform" type="rotate"
                from={`0 ${cx} ${cy}`} to={`${w > 0 ? 360 : -360} ${cx} ${cy}`} dur={`${dur.toFixed(2)}s`} repeatCount="indefinite" />}
            </g>
          </g>
        </g>,
      );
    } else if (st.live === 'sound') {
      out.push(
        <g key={key} data-plate-live="sound" data-part={pc.part} data-on={st.on ? '1' : '0'} pointerEvents="none">
          {st.on && [0, 1, 2].map(i => (
            <circle key={i} cx={cx} cy={cy} r={10} fill="none" stroke="#f0d8ff" strokeWidth={2}>
              <animate attributeName="r" from="10" to="34" dur="0.9s" begin={`${i * 0.3}s`} repeatCount="indefinite" />
              <animate attributeName="opacity" from="0.9" to="0" dur="0.9s" begin={`${i * 0.3}s`} repeatCount="indefinite" />
            </circle>
          ))}
          {st.on && st.hz > 0 && <text x={cx} y={cy - 22} textAnchor="middle" fontSize={9} fill="#f0d8ff">{`${st.hz.toFixed(0)} Hz`}</text>}
        </g>,
      );
    } else if (st.live === 'press' || st.live === 'toggle') {
      const part = partById.get(pc.part);
      const how = OPERABLE[pc.kind];
      const press = how === 'press';
      const handlers = press ? {
        onPointerDown: (e) => { e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); live.onButtonDown?.(pc.part); },
        onPointerUp: () => live.onButtonUp?.(pc.part),
        onPointerCancel: () => live.onButtonUp?.(pc.part),
      } : {
        onClick: (e) => {
          e.stopPropagation();
          if (pc.kind === 'switch') toggleSwitch(part, live.board, live.onControlChange);
          else live.onControlChange?.(pc.part, st.closed ? 0 : 1);
        },
      };
      out.push(
        <g key={key} data-plate-live={st.live} data-part={pc.part} data-closed={st.closed ? '1' : '0'}
          role="button" aria-pressed={st.closed} aria-label={part?.label || part?.declName || pc.part}
          style={{ cursor: 'pointer' }} {...handlers}>
          {hitArea(pts)}
          <circle cx={cx} cy={cy} r={8} fill={st.closed ? '#2ecc71' : '#334155'} stroke="#fff" strokeWidth={1.5} />
        </g>,
      );
    }
  }
  // Current dots: SIM only, along every bar and jumper, the editor's rule.
  if (live.nodeVoltages) {
    plateConductors(layout, netIds).forEach((c, i) => {
      const dur = flowDuration(live.nodeVoltages[c.net]);
      if (dur == null) return;
      const a = [platePx(c.from.x), platePx(c.from.y)], b = [platePx(c.to.x), platePx(c.to.y)];
      const d = c.jumper
        ? `M${a[0]} ${a[1]} Q${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2 - 34} ${b[0]} ${b[1]}`
        : `M${a[0]} ${a[1]} L${b[0]} ${b[1]}`;
      out.push(
        <circle key={`flow-${i}`} data-plate-flow={c.net} r={3} fill="#ffe680" opacity={0.9} pointerEvents="none">
          <animateMotion dur={`${dur}s`} repeatCount="indefinite" path={d} />
        </circle>,
      );
    });
  }
  return out;
}

let layoutSeq = 0;

/**
 * @param {object} props
 * @param {{current: object|null}} [props.actionsRef]  filled with the plate's actions for the
 *   designer's toolbar, menu and keys: rotate(), remove() (edit mode; move mode leaves deletes to
 *   the editor), nudge(dx, dy), place(kind, params) (edit mode), clear()
 * @param {(ids: Set<string>) => void} [props.onSelectionChange]  the selected piece, for the toolbar
 * @param {(key: string) => (object|null|Promise<object|null>)} [props.getPrecomputedPlate]  the host's
 *   precomputed plates (studgrid/precomputed.js); null, a throw or a stale entry is a miss
 */
export function StudGridPanel({ circuit, rev, lang, live = null, studgrid = null, onStudGridChange = null, onRebuildFromPlate = null, actionsRef = null, onSelectionChange = null, getPrecomputedPlate = null }) {
  // `rev` is useCircuit's edit counter, and it is the ONLY reliable trigger:
  // useCircuit hands out `circuit.parts` itself, mutated in place, so the
  // circuit and parts identities never change on an edit and a memo keyed on
  // them served the first plate forever. The signature still decides whether
  // anything the conversion reads actually moved.
  const signature = useMemo(() => {
    try { return plateSignature(circuit); } catch { return null; }
  }, [circuit, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const [result, setResult] = useState(() => (signature ? cache.get(signature) ?? null : null));
  const [busy, setBusy] = useState(false);
  const [engine, setEngine] = useState(null);
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState(null); // {ok, text}
  // 'move': conservative moves (the circuit stays the truth); 'edit': the
  // plate is edited freely and rebuilds the circuit (PlateEditor).
  const [editMode, setEditMode] = useState('move');
  const [editMessage, setEditMessage] = useState(null); // {ok, lines}: survives the rebuild's re-conversion
  const svgRef = useRef(null);
  // The host's lookup, read when a conversion starts: a new function identity
  // must not re-run a conversion.
  const precomputedRef = useRef(getPrecomputedPlate);
  precomputedRef.current = getPrecomputedPlate;

  useEffect(() => {
    if (!signature) return undefined;
    if (cache.has(signature)) { setResult(cache.get(signature)); setBusy(false); return undefined; }
    setBusy(true);
    let cancelled = false;
    const { parts, nets, opts } = plateInput(circuit);
    resolvePlate(parts, nets, opts, { getPrecomputedPlate: precomputedRef.current })
      .then(({ engine: ran, result: r }) => ({ ran, r }),
        (e) => (e?.superseded ? null : { ran: null, r: { ok: false, stage: 'error', reasons: [String(e?.message ?? e)] } }))
      .then((done) => {
        if (!done) return;
        cache.set(signature, done.r);
        if (cache.size > 24) cache.delete(cache.keys().next().value);
        if (!cancelled) { setResult(done.r); setEngine(done.ran); setBusy(false); }
      });
    return () => { cancelled = true; };
  }, [signature, circuit]);

  const overrides = studgrid?.overrides ?? null;
  // A plate built on the Plate view is stored with the circuit and shown
  // while it still has exactly the circuit's nets; otherwise the converter's
  // plate (with any piece moves) is shown, and the view says why.
  const adopted = useMemo(() => (result?.ok && studgrid?.plate ? adoptPlate(studgrid.plate, result.netlist) : null),
    [result, studgrid]);
  const moved = useMemo(() => (result?.ok && !adopted?.layout ? applyOverrides(result, overrides ?? []) : null), [result, overrides, adopted]);
  const layout = adopted?.layout ?? moved?.layout ?? null;
  // The editor starts its draft from `layout`; a new base (a re-conversion,
  // an undo, a rebuild) must start a new draft. The signature alone is not
  // enough: for one render after an undo it is new while `result` is old.
  const layoutKey = useMemo(() => { layoutSeq += 1; return layoutSeq; }, [layout]);
  const svg = useMemo(() => (layout ? renderStudGridSvg(layout) : null), [layout]);
  const size = useMemo(() => (layout ? plateCanvasSize(layout) : null), [layout]);
  const netIds = useMemo(() => (result?.ok ? plateNetIds(result.netlist, circuit.resolvedNets) : new Map()),
    [result, circuit, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const simulate = !!live?.simulate;
  useEffect(() => { if (simulate) setSelected(null); }, [simulate]);
  useEffect(() => { setSelected(null); setNote(null); }, [signature]);

  const tryMove = useCallback((index, to) => {
    if (!layout || !result?.ok) return;
    const pc = layout.pieces[index];
    const r = movePiece(layout, result.netlist, index, to);
    if (!r.ok) { setNote({ ok: false, text: t('plateMoveRefused', lang, { why: r.reason }) }); return; }
    if (adopted?.layout) {
      // A stored plate is moved in place.
      onStudGridChange?.({ ...(studgrid ?? {}), plate: storablePlate(r.layout) });
      setNote({ ok: true, text: t('plateMoveKept', lang) });
      return;
    }
    const original = result.layout.pieces.find(p => pieceKey(p) === pc.key) ?? null;
    const next = updateOverrides(overrides ?? [], pc.key, { x: r.layout.pieces[index].x, y: r.layout.pieces[index].y,
      rot: r.layout.pieces[index].rot, level: r.layout.pieces[index].level }, original && { ...original, level: original.level ?? 1 });
    onStudGridChange?.({ ...(studgrid ?? {}), overrides: next });
    setNote({ ok: true, text: t('plateMoveKept', lang) });
  }, [layout, result, overrides, studgrid, onStudGridChange, lang, adopted]);

  const editing = !simulate && editMode === 'edit' && typeof onRebuildFromPlate === 'function';
  const editable = !simulate && !editing && typeof onStudGridChange === 'function';
  const sel = selected != null && layout ? layout.pieces[selected] ?? null : null;
  const select = useCallback((index) => setSelected(index), []);
  // The toolbar's selection count and menu entries follow the plate's
  // selection (a part piece by its component id).
  const selectionRef = useRef(onSelectionChange);
  selectionRef.current = onSelectionChange;
  const selId = sel ? sel.part ?? sel.key ?? null : null;
  useEffect(() => { if (!editing) selectionRef.current?.(new Set(selId ? [selId] : [])); }, [selId, editing]);
  // Move pieces: the designer's rotate and arrow keys move the selected
  // piece, re-verified; deleting stays the editor's (the circuit's) own.
  useEffect(() => {
    if (!actionsRef || editing) return;
    actionsRef.current = {
      rotate: () => { if (sel && editable) tryMove(selected, { x: sel.x, y: sel.y, rot: sel.rot + 1, level: sel.level ?? 1 }); },
      nudge: (dx, dy) => { if (sel && editable) tryMove(selected, { x: sel.x + dx, y: sel.y + dy, rot: sel.rot, level: sel.level ?? 1 }); },
      remove: null,
      place: null,
      clear: () => setSelected(null),
    };
  });
  useEffect(() => () => { if (actionsRef) actionsRef.current = null; }, [actionsRef]);

  const mono = { fontFamily: 'monospace', fontSize: 11, color: '#cbd5e1' };
  const btn = { cursor: 'pointer', background: '#1e293b', color: '#e2e8f0', border: '1px solid #475569', borderRadius: 4, padding: '2px 8px' };

  if (busy || !result) {
    return <div data-studgrid-panel data-state="busy" style={mono}>{t('plateConverting', lang)}</div>;
  }
  if (!result.ok) {
    return (
      <div data-studgrid-panel data-state="refused" data-studgrid-stage={result.stage} style={mono}>
        <div style={{ color: '#fbbf24', marginBottom: 6 }}>
          {result.stage === 'parts' ? t('plateRefusedParts', lang)
            : result.stage === 'size' ? t('plateTooLarge', lang)
              : result.stage === 'verify' ? t('plateRefusedVerify', lang) : t('plateRefusedLayout', lang)}
        </div>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {result.reasons.slice(0, 12).map((r, i) => <li key={i}>{r}</li>)}
        </ul>
        <div data-studgrid-no-edit style={{ marginTop: 6, opacity: 0.8 }}>{t('plateNoEdit', lang)}</div>
      </div>
    );
  }
  const { bom, netlist } = result;
  const clips = layout.pieces.filter(p => p.type === 'clip');
  return (
    <div data-studgrid-panel data-state="ok" data-studgrid-engine={engine ?? undefined}
      data-studgrid-mode={simulate ? 'simulate' : 'build'} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ ...mono, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <span>{STUDGRID_NAME} · {layout.w}×{layout.h} · {t('plateVerified', lang)}</span>
        {!simulate && typeof onRebuildFromPlate === 'function' && (
          <span role="radiogroup" aria-label={t('plateEditModes', lang)} style={{ display: 'inline-flex', gap: 2 }}>
            {[['move', 'plateModeMove'], ['edit', 'plateModeEdit']].map(([m, k]) => (
              <button key={m} type="button" role="radio" aria-checked={editMode === m} data-studgrid-edit-mode={m}
                onClick={() => { setEditMode(m); setSelected(null); setNote(null); setEditMessage(null); }}
                style={{ ...btn, background: editMode === m ? '#2563eb' : '#1e293b' }}>{t(k, lang)}</button>
            ))}
          </span>
        )}
        <button type="button" data-studgrid-save-svg
          onClick={() => downloadText(svg, 'plate.svg', 'image/svg+xml')} style={btn}>
          ⤓ SVG
        </button>
        {/* Rotate, delete, undo/redo, SIM/Build: the designer's own toolbar,
            menu and keys act on the plate (actionsRef). Levels are the
            plate's own. */}
        {editable && sel && (<>
          <button type="button" data-studgrid-level-up style={btn}
            onClick={() => tryMove(selected, { x: sel.x, y: sel.y, rot: sel.rot, level: (sel.level ?? 1) + 1 })}>{t('plateLevelUp', lang)}</button>
          <button type="button" data-studgrid-level-down style={btn}
            onClick={() => tryMove(selected, { x: sel.x, y: sel.y, rot: sel.rot, level: (sel.level ?? 1) - 1 })}>{t('plateLevelDown', lang)}</button>
        </>)}
        {editable && (overrides ?? []).length > 0 && (
          <button type="button" data-studgrid-reset-moves style={btn}
            onClick={() => { onStudGridChange({ ...(studgrid ?? {}), overrides: [] }); setNote(null); }}>{t('plateResetMoves', lang)}</button>
        )}
      </div>
      {note && !simulate && (
        <div data-studgrid-move-note={note.ok ? 'kept' : 'refused'} role="status"
          style={{ ...mono, color: note.ok ? '#86efac' : '#fbbf24' }}>{note.text}</div>
      )}
      {(moved?.dropped.length ?? 0) > 0 && (
        <div data-studgrid-moves-dropped style={{ ...mono, color: '#fbbf24' }}>
          {t('plateMovesDropped', lang, { n: moved.dropped.length })}
        </div>
      )}
      {studgrid?.plate && adopted && !adopted.layout && (
        <div data-studgrid-plate-stale style={{ ...mono, color: '#fbbf24' }}>
          {t('plateStoredStale', lang, { why: adopted.reason })}
        </div>
      )}
      {editing ? (
        <PlateEditor key={layoutKey} circuit={circuit} result={result} base={layout} lang={lang}
          onRebuild={onRebuildFromPlate} message={editMessage} setMessage={setEditMessage}
          actionsRef={actionsRef} onSelectionChange={onSelectionChange} />
      ) : (<>
      {/* The plate SVG carries its natural pixel size; scale it down to the
          pane on narrow screens, never up past it. The live overlay shares
          its viewBox and box, so it scales with it. */}
      <style>{'[data-studgrid-svg] > svg { max-width: 100%; height: auto; display: block; }'}</style>
      <div style={{ overflow: 'auto', maxWidth: '100%' }}>
        <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', verticalAlign: 'top' }}>
          <div data-studgrid-svg
            // renderStudGridSvg is our own deterministic markup; every label it
            // draws goes through its esc().
            dangerouslySetInnerHTML={{ __html: svg }} />
          <svg ref={svgRef} data-studgrid-overlay viewBox={`0 0 ${size.totalW} ${size.H}`}
            preserveAspectRatio="xMinYMin meet"
            style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', touchAction: 'none' }}
            onPointerDown={() => select(null)}>
            {simulate && live
              ? <LiveOverlay layout={layout} netIds={netIds} live={live} parts={circuit.parts ?? []} />
              : editable && <MoveOverlay layout={layout} selected={selected} svgRef={svgRef}
                movable={(pc) => !!pieceKey(pc)} onSelect={select} onDrop={tryMove} />}
          </svg>
        </div>
      </div>
      </>)}
      {layout.pieces.some(pc => (pc.level ?? 1) > 1) && (
        <div data-studgrid-legend style={{ ...mono, opacity: 0.8 }}>{t('plateLevelLegend', lang)}</div>
      )}
      <div style={{ ...mono, display: 'flex', gap: 24, flexWrap: 'wrap' }}>
        <table data-studgrid-bom style={{ borderCollapse: 'collapse' }}>
          <thead><tr><th style={{ textAlign: 'left', paddingRight: 12 }}>{t('platePiece', lang)}</th><th style={{ textAlign: 'right' }}>#</th></tr></thead>
          <tbody>
            {Object.entries(bom).map(([k, n]) => (
              <tr key={k}><td style={{ paddingRight: 12 }}>{k}</td><td style={{ textAlign: 'right' }}>{n}</td></tr>
            ))}
          </tbody>
        </table>
        {(clips.length > 0 || netlist.supplies.length > 0 || (netlist.voltageChanges ?? []).length > 0) && (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {(netlist.voltageChanges ?? []).map(c => (
              <li key={`v-${c.part}`} data-studgrid-voltage-change style={{ color: '#ffb547' }}>
                {t('plateVoltageChanged', lang, { part: c.part.startsWith('supply_') ? 'supply' : c.part, from: c.requested, to: c.volts, name: c.name })}
              </li>
            ))}
            {netlist.supplies.map(s => <li key={s.part}>{t('plateSupplyAdded', lang, { v: s.volts, name: s.name })}</li>)}
            {clips.map((c, i) => (
              <li key={i}>{t(c.role === 'bridge' ? 'plateBridgeLead' : 'plateClipLead', lang,
                { t: `${c.part}.${c.terminal}`, x: c.x, y: c.y })}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default StudGridPanel;
