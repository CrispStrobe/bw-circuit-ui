/**
 * Plate view — the circuit converted to a Stud Grid press-stud plate.
 *
 * A READ-ONLY projection, like the Schematic view: the canvas stays the one
 * editable model. A conversion takes from a few hundred milliseconds to a few
 * seconds (beam search + routing), so it runs in a module worker
 * (studgrid/client.js) and the page stays live; where no worker can run it
 * falls back to the main thread. Results are cached by circuit signature, so
 * switching views back and forth costs nothing.
 *
 * Every plate shown has passed verifyLayout (src/model/studgrid/verify.js);
 * a layout that fails it is shown as a failure, never as a plate.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { renderStudGridSvg, STUDGRID_NAME } from '../model/studgrid/index.js';
import { convertInBackground } from '../model/studgrid/client.js';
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

export function StudGridPanel({ circuit, rev, lang }) {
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

  useEffect(() => {
    if (!signature) return undefined;
    if (cache.has(signature)) { setResult(cache.get(signature)); setBusy(false); return undefined; }
    setBusy(true);
    let cancelled = false;
    convertInBackground(circuit.parts, circuit.resolvedNets ?? [], { vcc: circuit.vcc })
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

  const svg = useMemo(() => (result?.ok ? renderStudGridSvg(result.layout) : null), [result]);
  const mono = { fontFamily: 'monospace', fontSize: 11, color: '#cbd5e1' };

  if (busy || !result) {
    return <div data-studgrid-panel data-state="busy" style={mono}>{t('plateConverting', lang)}</div>;
  }
  if (!result.ok) {
    return (
      <div data-studgrid-panel data-state="refused" style={mono}>
        <div style={{ color: '#fbbf24', marginBottom: 6 }}>
          {result.stage === 'parts' ? t('plateRefusedParts', lang)
            : result.stage === 'verify' ? t('plateRefusedVerify', lang) : t('plateRefusedLayout', lang)}
        </div>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {result.reasons.slice(0, 12).map((r, i) => <li key={i}>{r}</li>)}
        </ul>
      </div>
    );
  }
  const { layout, bom, netlist } = result;
  const clips = layout.pieces.filter(p => p.type === 'clip');
  return (
    <div data-studgrid-panel data-state="ok" data-studgrid-engine={engine ?? undefined} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ ...mono, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <span>{STUDGRID_NAME} · {layout.w}×{layout.h} · {t('plateVerified', lang)}</span>
        <button type="button" data-studgrid-save-svg
          onClick={() => downloadText(svg, 'plate.svg', 'image/svg+xml')}
          style={{ cursor: 'pointer', background: '#1e293b', color: '#e2e8f0', border: '1px solid #475569', borderRadius: 4, padding: '2px 8px' }}>
          ⤓ SVG
        </button>
      </div>
      {/* The plate SVG carries its natural pixel size; scale it down to the
          pane on narrow screens, never up past it. */}
      <style>{'[data-studgrid-svg] > svg { max-width: 100%; height: auto; }'}</style>
      <div data-studgrid-svg style={{ overflow: 'auto', maxWidth: '100%' }}
        // renderStudGridSvg is our own deterministic markup; every label it
        // draws goes through its esc().
        dangerouslySetInnerHTML={{ __html: svg }} />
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
