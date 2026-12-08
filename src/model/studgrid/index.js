/**
 * Stud Grid — convert a circuit into a press-stud plate layout.
 *
 *   const r = convertToStudGrid(circuit.parts, circuit.resolvedNets, {vcc: circuit.vcc});
 *   r.ok → r.layout (pieces on a plate), r.bom, r.verification
 *   !r.ok → r.reasons (which parts have no module, or why no layout fits)
 *
 * @module
 */

import { extractStudNetlist } from './extract.js';
import { layoutStudGrid } from './layout.js';
import { verifyLayout } from './verify.js';
import { moduleById, STUDGRID_NAME } from './catalogue.js';

export { STUDGRID_NAME } from './catalogue.js';
export { renderStudGridSvg } from './svg.js';

export function convertToStudGrid(parts, nets, opts = {}) {
  const netlist = extractStudNetlist(parts, nets, opts);
  if (!netlist.convertible) {
    return { ok: false, stage: 'parts', reasons: netlist.reasons, netlist };
  }
  const layout = layoutStudGrid(netlist, opts);
  if (!layout.ok) return { ok: false, stage: 'layout', reasons: [layout.reason], netlist };
  const verification = verifyLayout(layout, netlist);
  return {
    ok: verification.ok,
    stage: verification.ok ? 'done' : 'verify',
    reasons: verification.errors,
    netlist, layout, verification,
    bom: billOfMaterials(layout),
    system: STUDGRID_NAME,
  };
}

/** Piece counts: modules by code, wires by length, spacers, jumpers, clips. */
export function billOfMaterials(layout) {
  const counts = new Map();
  const add = (k) => counts.set(k, (counts.get(k) ?? 0) + 1);
  for (const pc of layout.pieces) {
    if (pc.type === 'part' || pc.type === 'wire') add(moduleById(pc.module)?.code ?? pc.module);
    else if (pc.type === 'jumper') add('jumper lead');
    else if (pc.type === 'clip') add(pc.role === 'bridge' ? 'breadboard bridge lead' : 'clip lead');
  }
  for (let i = 0; i < (layout.spacers?.length ?? 0); i++) add('single snap');
  return Object.fromEntries([...counts].sort());
}
