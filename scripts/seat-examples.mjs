#!/usr/bin/env node
/**
 * seat-examples — batch re-author: every example whose parts float in
 * the air becomes a SEATED breadboard build, the way the real machines
 * are wired (owner photo, 2026-08-15). Uses the app's OWN footprint
 * and occupancy model, so what this writes is exactly what the
 * designer would have produced by hand:
 *   - adds full-size breadboards when none exist — up to four,
 *     stacked like the real multi-board machines: when a chip no
 *     longer fits the current board, the next board opens instead of
 *     the chip floating off into the air (v1 floated the Z80 bench's
 *     ACIA and glue for exactly this reason)
 *   - seats every part that has a FOOTPRINT, left to right, DIPs
 *     straddling the gutter (computeLeadMap's own convention)
 *   - converts part-to-part wires between seated parts ON THE SAME
 *     BOARD into colored hole jumpers in the pins' own column groups;
 *     cross-board connections stay logical wires (they render anchored
 *     at the seated holes, arcing board to board like real hookup wire)
 *   - vcc/gnd wires become rail jumpers on the pin's own board, red/black,
 *     on the rail pair beside the pin (rows a–e: top rails, f–j: bottom)
 *   - anything unseatable (no footprint, or wider than a board) stays
 *     a floating part with logical wires — degraded, not broken
 *
 * Usage: node scripts/seat-examples.mjs --examples <dir> [--only id]
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { registerSidecar } from '../src/model/parts-registry.js';
import { autoSeatCircuit } from '../src/model/seat-circuit.js';
// The FOOTPRINTS proxy falls back to sidecar-declared footprints (the
// matrix8x8 seats that way); in the app the loader registers them —
// here we bulk-load, or the generator would float every sidecar-seated
// part the designer can seat.
const sidecarByKind = new Map(); // kind → sidecar (float spacing reads w/h)
{
    const dir = new URL('../src/parts-data/', import.meta.url);
    for (const f of readdirSync(dir)) {
        if (!f.endsWith('.json')) continue;
        try {
            const sc = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
            if (sc.kind) { registerSidecar(sc); sidecarByKind.set(sc.kind, sc); }
        } catch { /* a bad sidecar is bw-parts' problem, not the batch's */ }
    }
}

const args = process.argv.slice(2);
const dir = args[args.indexOf('--examples') + 1];
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const reseat = args.includes('--reseat');
const invalidControllersOnly = args.includes('--invalid-controllers-only');
if (!dir) { console.error('need --examples <dir>'); process.exit(1); }

function seatExample(id) {
    const p = join(dir, id, 'circuit.json');
    if (!existsSync(p)) return null;
    const r = autoSeatCircuit(JSON.parse(readFileSync(p, 'utf8')),
        { sidecarOf: kind => sidecarByKind.get(kind), reseat, invalidControllersOnly, id });
    if (r.circuit) writeFileSync(p, JSON.stringify(r.circuit, null, 1));
    return r;
}

const ids = only ? [only] : readdirSync(dir).filter(d => existsSync(join(dir, d, 'circuit.json')));
const stats = { done: 0, skipped: 0 };
for (const id of ids) {
    const r = seatExample(id);
    if (!r) continue;
    if (r.skip) { stats.skipped++; continue; }
    stats.done++;
    console.log(`${r.id}: seated ${r.seated} on ${r.boards} board(s), jumpers ${r.jumpers}, kept-logical ${r.kept}, floating ${r.floating}`);
}
console.log(`\n${stats.done} examples re-authored as seated builds, ${stats.skipped} skipped (already seated / pure / unseatable)`);
