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

/**
 * The size limit: where a plate stops being a sensible build and the circuit
 * stays on the breadboard (docs/STUDGRID.md, "Size limit"). Measured with
 * scripts/studgrid-metrics.mjs over the example corpus (2026-12-09): up to
 * ~30 plate modules a layout needs at most ~5 jumper leads and a few
 * seconds; from 34 on every sampled circuit needed 9–13 jumpers and 9–15 s.
 *
 *   maxModules  plate modules (parts AND the supply holders added for them);
 *               checked BEFORE the layout search, so a big circuit costs
 *               nothing.
 *   maxJumpers  flexible jumper leads a finished layout may need; more and
 *               the plate is a tangle of leads, not a press-stud build.
 */
export const STUDGRID_LIMITS = Object.freeze({ maxModules: 32, maxJumpers: 8 });
export { renderStudGridSvg } from './svg.js';

export function convertToStudGrid(parts, nets, opts = {}) {
  const netlist = extractStudNetlist(parts, nets, opts);
  if (!netlist.convertible) {
    return { ok: false, stage: 'parts', reasons: netlist.reasons, netlist };
  }
  const limits = { ...STUDGRID_LIMITS, ...(opts.limits ?? {}) };
  if (netlist.modules.length > limits.maxModules) {
    return { ok: false, stage: 'size', netlist, reasons: [
      `${netlist.modules.length} plate modules; a plate stays easy to build up to ${limits.maxModules}`] };
  }
  const layout = layoutStudGrid(netlist, opts);
  if (!layout.ok) return { ok: false, stage: 'layout', reasons: [layout.reason], netlist };
  const jumpers = layout.pieces.filter(pc => pc.type === 'jumper').length;
  if (jumpers > limits.maxJumpers) {
    return { ok: false, stage: 'size', netlist, reasons: [
      `the plate would need ${jumpers} jumper leads; at most ${limits.maxJumpers} keep it a press-stud build`] };
  }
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
