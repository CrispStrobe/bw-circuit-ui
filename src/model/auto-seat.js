/**
 * Where an MCU-class part that a file ships floating may be seated.
 *
 * The designer seats such a part onto the breadboard when a file loads (many
 * legacy examples ship the MCU off the board). It always used hole e1, so on
 * a bench whose own parts already use those columns (a CrispLib sensor bench
 * moved onto a Nano) the MCU's legs landed in the peripherals' strips and
 * silently joined pins that the circuit keeps apart.
 *
 * A seat is offered only where every strip the footprint touches is unused:
 * no seated lead, no jumper end, no wire landing in it. On an empty board
 * that is e1, as before. A board with no free stretch returns null and the
 * part stays where the file put it.
 *
 * @module
 */
import { computeLeadMap } from './footprints.js';

/**
 * @param {import('./breadboard.js').BreadboardModel} board
 * @param {object} footprint
 * @param {{row?: string, extraHoles?: string[]}} [opts] - holes used by
 *   logical wires that land on this board
 * @returns {string | null} the reference hole, or null
 */
export function freeSeatHole(board, footprint, { row = 'e', extraHoles = [] } = {}) {
  if (!board || !footprint) return null;
  const used = new Set();
  const take = (hole) => {
    try { used.add(board.stripOf(hole)); } catch { /* not a hole of this board */ }
  };
  for (const hole of board.occupants?.keys?.() ?? []) take(hole);
  for (const wire of board.wires?.values?.() ?? []) { take(wire.a); take(wire.b); }
  for (const hole of extraHoles) take(hole);
  for (let col = 1; col <= board.cols; col++) {
    const ref = `${row}${col}`;
    let leadMap;
    try { leadMap = computeLeadMap(footprint, ref); } catch { continue; }
    const holes = Object.values(leadMap);
    if (!holes.every((hole) => board.isValidHole(hole))) continue;
    if (holes.every((hole) => !used.has(board.stripOf(hole)))) return ref;
  }
  return null;
}
