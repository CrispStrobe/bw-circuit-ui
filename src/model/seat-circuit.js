/**
 * Auto-seat: lay a circuit whose parts float in the air out on breadboards,
 * the way the real benches are wired. The app's own footprint and occupancy
 * model, so the result is what the designer would produce by hand:
 *   - full-size breadboards when none exist, up to four, stacked; a chip that
 *     no longer fits opens the next board instead of floating off
 *   - every part with a FOOTPRINT seated left to right, DIPs straddling the
 *     gutter (computeLeadMap's convention)
 *   - part-to-part wires between seated parts on the same board become colored
 *     hole jumpers; cross-board connections stay logical wires
 *   - vcc/gnd wires become rail jumpers on the pin's own board, on the
 *     rail pair beside the pin
 *   - anything unseatable stays a floating part with logical wires
 *
 * Pure: takes circuit JSON, returns {circuit, seated, boards, jumpers, kept,
 * floating} or {skip} (already seated, has a board, nothing seatable). Used
 * by scripts/seat-examples.mjs for the gallery and by the host's
 * "auto-seat" setting for circuits that bring no breadboard.
 */
import { FOOTPRINTS, computeLeadMap, straddleRefRow } from './footprints.js';
import { holeWorldPos, resolveSeatedParts } from '../interaction/seat-geometry.js';
import { BreadboardModel } from './breadboard.js';
import { getSidecar } from './parts-registry.js';
import { layoutFloatingParts } from './board-geometry.js';
import { footprintOf } from '../interaction/hittest.js';
import { wireEndpoint, withEndpointTerminal } from './wire-endpoints.js';
import { breadboardFootprintForPart } from './carriers.js';
import { keypadCarrierGeometry } from './keypad-carrier-geometry.js';

const COLORS = ['green', 'blue', 'yellow', 'orange', 'purple'];

function leadWidthOf(fp) {
    let max = 0;
    for (const o of Object.values(fp.leads)) max = Math.max(max, o.dCol);
    return max + 1;
}

// Packing by lead span alone lets wide bodies overlap even though their pins
// occupy different holes (motor beside diode, transistor beside resistor).
// Reserve the larger of electrical span and the exact rendered/hit width.
function widthOf(part) {
    const fp = breadboardFootprintForPart(part, FOOTPRINTS);
    return Math.max(leadWidthOf(fp), Math.ceil(footprintOf(part).w / 14));
}


/**
 * The rail a supply jumper lands on: the pair nearest the pin. Rows a–e
 * drop to the top rails, rows f–j to the bottom ones, so neither a GND
 * drop nor the symbol's tap crosses the board (owner, 22-series-parallel:
 * the ground tap ran down through every part to the bottom rail).
 */
function railFor(kind, hole) {
    const side = 'abcde'.includes(String(hole)[0]) ? 't' : 'b';
    return side + (kind === 'vcc' ? '+' : '-');
}

/**
 * Flat parts in wiring order: walk each chain from the part nearest a
 * supply symbol, following part-to-part wires, so connected parts land in
 * neighbouring columns. Parts keep their authored order among equals, and
 * every part appears exactly once.
 */
function wiringOrder(flat, wires, parts) {
    const ids = new Set(flat.map(p => p.id));
    const supply = new Set(parts.filter(p => p.kind === 'vcc').map(p => p.id));
    const adj = new Map(flat.map(p => [p.id, []]));
    const fedBySupply = new Set();
    for (const w of wires || []) {
        const a = wireEndpoint(w, 'from')?.part; const b = wireEndpoint(w, 'to')?.part;
        if (ids.has(a) && ids.has(b) && a !== b) { adj.get(a).push(b); adj.get(b).push(a); }
        if (supply.has(a) && ids.has(b)) fedBySupply.add(b);
        if (supply.has(b) && ids.has(a)) fedBySupply.add(a);
    }
    const byId = new Map(flat.map(p => [p.id, p]));
    const seen = new Set(); const out = [];
    const walk = start => {
        const stack = [start];
        while (stack.length) {
            const id = stack.pop();
            if (seen.has(id)) continue;
            seen.add(id); out.push(byId.get(id));
            // Push in reverse so the first authored neighbour is visited next.
            for (const n of [...adj.get(id)].reverse()) if (!seen.has(n)) stack.push(n);
        }
    };
    for (const p of flat) if (fedBySupply.has(p.id)) walk(p.id);
    for (const p of flat) walk(p.id);
    return out;
}

/** Total column span of the generated part-to-part jumpers. */
function jumperSpan(result) {
    let span = 0;
    for (const j of result.circuit?.holeWires || []) {
        if (!/:gen_/.test(j.ref || '')) continue;
        const a = /^[a-j](\d+)$/.exec(j.a); const b = /^[a-j](\d+)$/.exec(j.b);
        if (a && b) span += Math.abs(Number(a[1]) - Number(b[1]));
    }
    return span;
}

/** Convert board strips and jumpers into equivalent explicit part-to-part wires. */
export function floatCircuit(data, nets) {
    const parts = resolveSeatedParts(data.parts).filter(part => part.kind !== 'breadboard')
        .map(({seat, _seatTerminals, ...part}) => part);
    const partIds = new Set(parts.map(part => part.id));
    const wires = [];
    for (const net of nets) {
        const terminals = net.terminals.filter(terminal => partIds.has(terminal.part));
        const [from, ...others] = terminals;
        for (const to of others) {
            wires.push({id: `float-wire-${wires.length + 1}`,
                from: {part: from.part, terminal: from.terminal}, to: {part: to.part, terminal: to.terminal}});
        }
    }
    return {...data, parts, wires, holeWires: []};
}

export function autoSeatCircuit(data, options = {}) {
    // Wiring order keeps chains of flat parts side by side, but on a bench
    // dominated by one chip's fan-out the authored width order can be
    // tighter. Lay out both and keep the shorter jumpers; ties keep wiring
    // order.
    if (options.order) return seatInOrder(data, options);
    const wiring = seatInOrder(data, {...options, order: 'wiring'});
    if (!wiring.circuit) return wiring;
    const width = seatInOrder(data, {...options, order: 'width'});
    return width.circuit && jumperSpan(width) < jumperSpan(wiring) ? width : wiring;
}

function seatInOrder(data, { sidecarOf = getSidecar, reseat = false, invalidControllersOnly = false, id = '', order = 'wiring' } = {}) {
    const c = JSON.parse(JSON.stringify(data));
    if (!Array.isArray(c.parts) || !Array.isArray(c.wires)) return { id, skip: 'format' };
    if (invalidControllersOnly && !c.parts.some(q =>
        (q.kind === 'arduino_uno' || q.kind === 'arduino_mega') && q.seat)) {
        return { id, skip: 'controller-layout-valid' };
    }
    if (reseat) {
        // CURATED benches are off limits: a board id outside the generator's
        // own bb<N> naming means a human (or the designer) authored this
        // bench, tap wires and all — stripping it dangles every {board,hole}
        // reference (it broke the eleven pc* pure-circuit lessons).
        const foreignBoard = c.parts.some(q => q.kind === 'breadboard' && !/^bb\d+$/.test(q.id));
        if (foreignBoard) return { id, skip: 'curated-bench' };
        // Strip everything a previous batch generated: boards, seats, the
        // gen_* jumpers and gen-tap wires. Logical wires were ALWAYS kept,
        // so the electrical truth survives the round trip.
        c.parts = c.parts.filter(q => q.kind !== 'breadboard');
        for (const q of c.parts) { delete q.seat; }
        c.holeWires = (c.holeWires || []).filter(j => !/^bbw:bb\d+:gen_/.test(j.ref));
        c.wires = c.wires.filter(w => !w.genPower);
    } else {
        if (c.parts.some(q => q.seat)) return { id, skip: 'already-seated' };
        if (c.parts.some(q => q.kind === 'breadboard')) return { id, skip: 'has-board' };
    }

    const seatable = [];
    const floating = [];
    for (const part of c.parts) {
        if (part.kind === 'vcc' || part.kind === 'gnd') { floating.push(part); continue; }
        const fp0 = breadboardFootprintForPart(part, FOOTPRINTS);
        if (!fp0) { floating.push(part); continue; }
        seatable.push(part);
    }
    if (!seatable.length) {
        if (!invalidControllersOnly) return { id, skip: 'nothing-seatable' };
        // Controller-only lessons do not need a decorative empty breadboard.
        // The reseat prelude has already removed the impossible Uno/Mega seat;
        // give the remaining board and power posts a readable floating row.
        const floatPositions = layoutFloatingParts(
            floating,
            kind => sidecarOf(kind),
            {boardTop: 500, left: 40, right: 1000, gap: 40},
        );
        for (const part of floating) Object.assign(part, floatPositions.get(part.id));
        c.parts = floating;
        return { id, circuit: c, seated: 0, boards: 0, jumpers: 0, kept: c.wires.length, floating: floating.length };
    }

    // Boards open on demand, stacked vertically like the real machines
    // (a full-size board is ~310 world units tall; 360 leaves an air gap
    // for the arcing cross-board wires).
    const MAX_BOARDS = 4;
    // Parts whose on-screen control reaches beyond the holes it occupies.
    const KNOBBED = new Set(['potentiometer']);
    const KNOB_PAD = 2;
    const boards = [];
    const openBoard = () => {
        const n = boards.length + 1;
        const bb = { id: `bb${n}`, kind: 'breadboard', params: {}, terminals: [], x: 470, y: 330 + (n - 1) * 360, rotation: 0 };
        // col: top-block cursor (row a / gutter DIPs). colBot: bottom-block
        // cursor (row f) — flat parts overflow there before a NEW board
        // opens. This is what keeps an 8×(R+LED) rank on ONE board the way
        // the real Ben Eater build lies (owner: "at most 3 breadboards").
        const board = { bb, model: new BreadboardModel(bb.id, {}), col: 3, colBot: 3 };
        boards.push(board);
        return board;
    };

    // Pack left → right; MCU-ish first, then gutter DIPs widest-first so the
    // big chips claim whole boards before the small parts fill the gaps.
    // Flat parts follow the WIRING, not their width: a resistor then sits
    // beside the LED it feeds and every generated jumper stays a short hop.
    // Widest-first had placed all resistors, then all LEDs, so each R→LED
    // jumper arced over the rest of the rank (owner, 22-series-parallel).
    const isFlat = p => p.kind !== 'mcu' && !breadboardFootprintForPart(p, FOOTPRINTS).straddlesGutter;
    const chips = seatable.filter(p => !isFlat(p)).sort((a, b) =>
        ((b.kind === 'mcu') - (a.kind === 'mcu')) || (widthOf(b) - widthOf(a)));
    const flat = seatable.filter(isFlat);
    seatable.splice(0, seatable.length, ...chips, ...(order === 'wiring' ? wiringOrder(flat, c.wires, c.parts) :
        flat.sort((a, b) => widthOf(b) - widthOf(a))));
    const seats = new Map();        // part id → leadMap
    const boardByPart = new Map();    // part id → board
    let board = openBoard();
    for (const part of seatable) {
        const fp = breadboardFootprintForPart(part, FOOTPRINTS);
        const w = widthOf(part);
        const straddles = !!fp.straddlesGutter;
        // Small flat parts use a tighter gap: a resistor does not overhang
        // its span the way a DIP body does, and +3 gaps are what pushed the
        // LED rank onto a fourth board.
        let gap = (!straddles && w <= 6) ? 1 : 3;
        // A KNOB IS WIDER THAN ITS SEAT. The app draws a potentiometer's
        // control as a box +/-30*scale about the seat centre, rising 60*scale
        // above row a, with scale = |b.x - a.x| / 40 capped at 1.4. For the
        // usual three-lead pot that box overhangs the seat span by two columns
        // on EACH side, so the one-column flat-part gap puts the knob on top of
        // whatever comes next: measured as `POT_pot covers SERVO_servo by
        // 7.0x30.0` in every device variant of arduino-sk-p05-servo-mood.
        // Reserve those two columns AFTER the part. The leading side needs no
        // pad of its own: packing is widest-first, so whatever precedes a pot
        // is at least as wide, and the measured collisions are all with the
        // narrow wide-bodied parts (servo, motor) that follow it.
        gap += KNOBBED.has(part.kind) ? KNOB_PAD : 0;
        // Wiring order no longer guarantees that a wider part precedes a
        // pot, so its knob gets the same clearance on the leading side.
        const lead = KNOBBED.has(part.kind) ? KNOB_PAD : 0;
        // Where does this part go? Gutter DIPs need the top cursor. Flat
        // parts take the top cursor while it fits, then the BOTTOM block
        // of any open board, and only then a new board.
        let target = null, useBottom = false;
        if (board.col + lead + w <= 62) { target = board; }
        if (!target && !straddles) {
            for (const b2 of boards) {
                if (b2.colBot + lead + w <= 62) { target = b2; useBottom = true; break; }
            }
        }
        if (!target) {
            if (w + 3 > 62 || boards.length >= MAX_BOARDS) { floating.push(part); continue; }
            board = openBoard();
            target = board;
        }
        // A gutter-straddling part seats at the row its PHYSICAL span
        // demands: a classic DIP at e (0.3", the tight straddle), the
        // Nano at b (0.6"), the Pico at a (0.7") — straddleRefRow reads
        // the sidecar's rowSpanPitches. Flat parts keep row a territory
        // on top, row f when they overflow to the bottom block.
        const refRow = straddles ? straddleRefRow(fp) : (useBottom ? 'f' : 'a');
        if (useBottom) target.colBot += lead; else if (target.col > 3) target.col += lead;
        const col = useBottom ? target.colBot : target.col;
        let leadMap;
        try { leadMap = computeLeadMap(fp, `${refRow}${col}`); } catch { floating.push(part); continue; }
        try { target.model.occupy(part.id, leadMap); }
        catch { floating.push(part); continue; }   // occupy throws on conflict
        part.seat = { boardId: target.bb.id, leadMap };
        // Keep x/y AS WELL: the app derives position from the seat, but the
        // file stays self-describing for every consumer that predates seats
        // (the round-trip validity test requires coordinates on all parts).
        try {
            const firstHole = Object.values(leadMap)[0];
            const pos = holeWorldPos(target.bb, firstHole);
            part.x = Math.round(pos.x); part.y = Math.round(pos.y);
        } catch { part.x = target.bb.x; part.y = target.bb.y; }
        seats.set(part.id, leadMap);
        boardByPart.set(part.id, target);
        if (useBottom) target.colBot += w + gap;
        else target.col += w + gap;
        // A gutter-straddling DIP owns its f-row columns too — the bottom
        // cursor must clear them or every flat part sent to the bottom
        // block lands on the CPU's own pins, occupy() throws, and the
        // whole LED rank ends up parked as floats in a line above the
        // bench (self-taken screenshot, 2026-08-16).
        if (straddles) target.colBot = Math.max(target.colBot, target.col);
    }
    if (!seats.size) return { id, skip: 'no-seats-fit' };

    // Column-group jumper endpoints: same column, a free row in the block.
    // Occupancy is per board — the same hole name exists once per board.
    const used = new Set();
    for (const [pid, lm] of seats) for (const h of Object.values(lm)) used.add(`${boardByPart.get(pid).bb.id}:${h}`);
    const groupRows = { top: ['a', 'b', 'c', 'd', 'e'], bottom: ['f', 'g', 'h', 'i', 'j'] };
    const freeHole = (bbId, hole) => {
        const row = hole[0]; const colN = hole.slice(1);
        const rows = groupRows.top.includes(row) ? groupRows.top : groupRows.bottom;
        for (const r of rows) {
            const h = `${r}${colN}`;
            if (!used.has(`${bbId}:${h}`)) { used.add(`${bbId}:${h}`); return h; }
        }
        return null;
    };

    const railsUsed = new Set(); // `${bbId}:${railRow}` touched by any generated jumper
    const holeWires = Array.isArray(c.holeWires) ? c.holeWires : [];
    const keptWires = [];
    let wireN = 0; let ci = 0;
    const powerKind = (pid) => { const q = c.parts.find(x => x.id === pid); return q && (q.kind === 'vcc' || q.kind === 'gnd') ? q.kind : null; };
    // The catalog mixes wire dialects: the original flat form
    // ({from: 'id', fromTerminal: 't'}) and the modern object form
    // ({from: {part, terminal}}) that later re-authors wrote. Reading
    // only the flat fields silently skipped every object-form wire —
    // pico01-blink came out of the batch with ZERO jumpers. wireEndpoint reads
    // both; a hole or a malformed end has no part, so it seats nothing.
    const norm = (w, side) => wireEndpoint(w, side) ?? {};
    for (const w of c.wires) {
        const F = norm(w, 'from'); const T = norm(w, 'to');
        const A = seats.get(F.part); const B = seats.get(T.part);
        const aHole = A && A[F.terminal]; const bHole = B && B[T.terminal];
        const aBoard = boardByPart.get(F.part); const bBoard = boardByPart.get(T.part);
        const pk = powerKind(F.part) || powerKind(T.part);
        if (aHole && bHole && aBoard === bBoard) {
            const bbId = aBoard.bb.id;
            const a = freeHole(bbId, aHole); const b = freeHole(bbId, bHole);
            if (a && b) {
                holeWires.push({ ref: `bbw:${bbId}:gen_${wireN++}`, boardId: bbId, a, b, color: COLORS[ci++ % COLORS.length] });
            }
        } else if (pk && (aHole || bHole)) {
            // Power to a seated pin: jumper to the matching rail on the
            // pin's own board.
            const pinHole = aHole || bHole;
            const pinBoard = aBoard || bBoard;
            const bbId = pinBoard.bb.id;
            const a = freeHole(bbId, pinHole);
            const railRow = railFor(pk, pinHole);
            const rail = `${railRow}${pinHole.slice(1)}`;
            if (a) {
                holeWires.push({ ref: `bbw:${bbId}:gen_${wireN++}`, boardId: bbId, a, b: rail, color: pk === 'vcc' ? 'red' : 'black' });
                // This rail now CARRIES a load — it must be fed. Without
                // this, a rank of LEDs dropped to a second board's ground
                // rail hung off an unpowered strip: they could never
                // light and the DRC flagged every one (owner screenshot,
                // 8-LED chaser).
                railsUsed.add(`${bbId}:${railRow}`);
            }
        }
        // Cross-board seated pairs land here with no jumper: the kept
        // logical wire IS the hookup wire between boards.
        keptWires.push(w);   // ALWAYS kept: wires are the electrical
    }                        // truth; jumpers are the visual layer.

    // ── POWER DISCIPLINE (owner audit 2026-08-16: 107 examples had MCU
    // power pins wired to NOTHING and rails that floated) ──────────────
    // 1. Every seated part's power-named pins jumper to the matching rail
    //    on its own board — the chip is FED, visibly, like a real build.
    // 2. Every vcc/gnd SYMBOL taps the first board's rail, so the rail
    //    net actually carries the supply instead of floating decor.
    // 3. Rails of LATER boards chain from board 1's rails via the
    //    symbols' logical net (tap wires per board).
    const POWER_TOP = new Set(['vcc', 'vdd', 'avcc', '5v', '3v3', 'vbus', 'vsys']);
    const POWER_BOT = new Set(['gnd', 'gnd2', 'gnd3', 'vss', 'agnd', 'swd_gnd',
        'gnd_1', 'gnd_2', 'gnd_3', 'gnd_4', 'gnd_5', 'gnd_6', 'gnd_7']);
    // Breadboard modules expose several supply and ground pads for routing,
    // but a readable starter bench needs one feed of each polarity, not a
    // jumper on every equivalent pad. The previous blanket loop produced a
    // forest of five black and three red drops across every Pico example.
    // These canonical pins power the whole module; learners may add another
    // ground locally when their own layout benefits from it.
    const SEATED_DEV_POWER = {
        arduino_nano: { vcc: '5v', gnd: 'gnd' },
        pi_pico: { vcc: 'vbus', gnd: 'gnd_1' },
    };
    const powered = new Set(); // `${bbId}:${railRow}` that already carry supply
    // A power pin the AUTHOR wired deliberately keeps its wiring: the
    // calculator feeds vsys THROUGH the ON/OFF switch, and the blanket
    // rail jumper here silently bypassed it — pwr.a and pwr.com ended in
    // one net and the switch could never cut anything (peer probe,
    // 2026-08-17). Auto-feed only power pins with NO logical wire.
    const wiredPower = new Set();
    for (const w of keptWires) {
        for (const side of ['from', 'to']) {
            const { part, terminal: term } = wireEndpoint(w, side) ?? {};
            if (part && term) wiredPower.add(`${part}:${String(term).toLowerCase()}`);
        }
    }
    for (const [pid, lm] of seats) {
        const bId = boardByPart.get(pid).bb.id;
        const part = c.parts.find(q => q.id === pid);
        const devPower = SEATED_DEV_POWER[part?.kind];
        for (const [term, hole] of Object.entries(lm)) {
            const t = term.toLowerCase();
            const isTop = POWER_TOP.has(t); const isBot = POWER_BOT.has(t);
            if (!isTop && !isBot) continue;
            if (devPower && t !== (isTop ? devPower.vcc : devPower.gnd)) continue;
            if (wiredPower.has(`${pid}:${t}`)) continue;
            // A board the author already supplies through another pin (a Pico fed
            // at 3V3 from a 3.3 V bench) gets no second feed: VBUS on that rail
            // would tie the 5 V input to the 3.3 V supply.
            const supplies = isTop ? POWER_TOP : POWER_BOT;
            if (devPower && [...supplies].some(pin => wiredPower.has(`${pid}:${pin}`))) continue;
            const railRow = railFor(isTop ? 'vcc' : 'gnd', hole);
            const a = freeHole(bId, hole);
            if (!a) continue;
            holeWires.push({ ref: `bbw:${bId}:gen_${wireN++}`, boardId: bId, a, b: `${railRow}${hole.slice(1)}`, color: isTop ? 'red' : 'black' });
            powered.add(`${bId}:${railRow}`);
            railsUsed.add(`${bId}:${railRow}`);
        }
    }
    const symbols = c.parts.filter(q => q.kind === 'vcc' || q.kind === 'gnd');

    // A floating development board is not breadboard-seated, so its actual
    // supply pins never pass through the rail-jumper loop above. Generated
    // benches must still power the board itself, not merely its peripherals.
    // Append omitted supply terminals (program-derived benches often list
    // only GPIOs), then connect the canonical symbols exactly once.
    const DEV_POWER = {
        arduino_uno: { vcc: ['5v'], gnd: ['gnd2', 'gnd3', 'gnd'] },
        arduino_nano: { vcc: ['5v'], gnd: ['gnd', 'gnd2'] },
        arduino_mega: { vcc: ['5v'], gnd: ['gnd2', 'gnd3', 'gnd'] },
        pi_pico: { vcc: ['vbus', 'vsys'], gnd: ['gnd_1', 'gnd_2', 'gnd_3', 'gnd_4', 'gnd_5'] },
    };
    const endpointUsed = (partId, terminal) => keptWires.some(w => {
        const F = norm(w, 'from'); const T = norm(w, 'to');
        return (F.part === partId && F.terminal === terminal) ||
            (T.part === partId && T.terminal === terminal);
    });
    for (const dev of floating) {
        const candidates = DEV_POWER[dev.kind];
        if (!candidates) continue;
        const physical = new Map((sidecarOf(dev.kind)?.terminals || [])
            .map(({name}) => [name.toLowerCase(), name]));
        const canonical = terminal => physical.get(terminal.toLowerCase());
        const declared = new Set((dev.terminals || []).map(name => canonical(name) || name));
        // Keep generated JSON self-describing: a floating Uno/Mega cannot
        // borrow a seat's leadMap, so every logical wire endpoint must also
        // be present in its terminal surface. Previously the power pass
        // replaced an omitted list with only 5v/gnd and left e.g. D2 wires
        // visually attached to a pin the part did not advertise.
        for (let i = 0; i < keptWires.length; i++) for (const side of ['from', 'to']) {
            const ep = norm(keptWires[i], side);
            if (ep.part !== dev.id) continue;
            const terminal = canonical(ep.terminal);
            if (!terminal) continue;
            keptWires[i] = withEndpointTerminal(keptWires[i], side, terminal);
            declared.add(terminal);
        }
        for (const supplyKind of ['vcc', 'gnd']) {
            const sym = symbols.find(q => q.kind === supplyKind);
            const alreadyPowered = candidates[supplyKind].some(name => endpointUsed(dev.id, name));
            const terminal = candidates[supplyKind].find(name => physical.has(name));
            if (!sym || !terminal || alreadyPowered) continue;
            declared.add(terminal);
            keptWires.push({
                from: sym.id, fromTerminal: supplyKind,
                to: dev.id, toTerminal: terminal,
                color: supplyKind === 'vcc' ? 'red' : 'black',
                genPower: true,
            });
        }
        if (declared.size) dev.terminals = [...declared];
    }

    // Symbols feed the rails they serve. genPower marks these wires so a
    // --reseat run can strip and regenerate them.
    for (const sym of symbols) for (const side of ['t', 'b']) {
        const railRow = side + (sym.kind === 'vcc' ? '+' : '-');
        for (const b2 of boards) {
            const bId = b2.bb.id;
            // Tap every rail that carries EITHER a chip's power pin or any
            // generated rail drop — a used rail without a supply is decor
            // that silently breaks the circuit.
            if (!powered.has(`${bId}:${railRow}`) && !railsUsed.has(`${bId}:${railRow}`)) continue;
            keptWires.push({
                from: sym.id, fromTerminal: sym.kind,
                to: { board: bId, hole: `${railRow}${2 + boards.indexOf(b2)}` },
                // Bench color convention — without this the gnd tap rendered
                // in the tap layer's default red (self-taken SOS screenshot).
                color: sym.kind === 'vcc' ? 'red' : 'black',
                genPower: true,
            });
        }
    }

    // Floating parts park in body-aware rows ABOVE the first board. This
    // uses the exact same physical board geometry as rendering and hit-test;
    // x/y are centres, not mistaken left edges.
    // A ribbon-mounted membrane extends above its header and the substrate.
    // Leave the same body clearance to that assembly as to the board itself.
    const keypadTops = resolveSeatedParts([...boards.map(b => b.bb), ...c.parts])
        .filter(p => p.seat && p.carrier === 'keypad-ribbon-header8')
        .map(p => keypadCarrierGeometry(p)?.bounds.minY).filter(Number.isFinite);
    const floatPositions = layoutFloatingParts(
        floating,
        kind => sidecarOf(kind),
        { boardTop: Math.min(330 - 310 / 2, ...keypadTops), left: 40, right: 1000, gap: 40 },
    );
    for (const part of floating) Object.assign(part, floatPositions.get(part.id));

    // Boards go to the FRONT of the parts array: every renderer that
    // paints in array order then has the substrate below the parts.
    for (const b of boards.reverse()) c.parts.unshift(b.bb);
    c.wires = keptWires;
    c.holeWires = holeWires;
    return { id, circuit: c, seated: seats.size, boards: boards.length, jumpers: wireN, kept: keptWires.length, floating: floating.length };
}
