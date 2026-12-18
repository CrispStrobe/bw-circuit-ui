/**
 * UI-02 decoded map model: turn an extractMachine result into separate memory
 * and I/O rows with aliases, unmapped ranges, conflicts and refusals.
 *
 * Pure so the same result can be rendered, reloaded and checked without the
 * browser. Refusals keep the extractor's exact reason text (disconnected
 * selects name the terminal; contention names the address and devices).
 */

import { wireEndpoint, isBoardEndpoint } from './wire-endpoints.js';

const hx = (n) => '$' + Number(n).toString(16).toUpperCase().padStart(4, '0');

const REGISTER_COUNT = {
    via: 16, acia: 4, vdp: 2, acia6850: 2, crtc: 2, uart16550: 8,
    riot: 256, psg8912: 2, um245r: 1, latch: 1, buffer: 1, cp1: 1,
};

function countBits(hex) {
    if (typeof hex !== 'string' || !/^[0-9a-f]+$/i.test(hex)) return 0;
    let mask = BigInt('0x' + hex);
    let n = 0;
    while (mask) { if (mask & 1n) n++; mask >>= 1n; }
    return n;
}

function maskRanges(hex) {
    if (typeof hex !== 'string' || !/^[0-9a-f]+$/i.test(hex)) return [];
    const mask = BigInt('0x' + hex);
    const ports = [];
    for (let p = 0; p < 256; p++) if ((mask >> BigInt(p)) & 1n) ports.push(p);
    const ranges = [];
    for (let i = 0; i < ports.length;) {
        let j = i;
        while (j + 1 < ports.length && ports[j + 1] === ports[j] + 1) j++;
        ranges.push(ports[i] === ports[j] ? hx(ports[i]) : `${hx(ports[i])}-${hx(ports[j])}`);
        i = j + 1;
    }
    return ranges;
}

function chipsAreIo(result) {
    // Z80 exposes I/O devices through `ports`; 6502/8086 use memory-mapped
    // `chips`. The shape, not the kind string, is the authority.
    return Array.isArray(result.ports) && result.ports.length > 0;
}

function mergeRanges(intervals) {
    const sorted = intervals.filter(([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a <= b)
        .sort((x, y) => x[0] - y[0]);
    const merged = [];
    for (const [a, b] of sorted) {
        const last = merged[merged.length - 1];
        if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
        else merged.push([a, b]);
    }
    return merged;
}

function gaps(covered, max) {
    const merged = mergeRanges(covered);
    const out = [];
    let cursor = 0;
    for (const [a, b] of merged) {
        if (a > cursor) out.push({ start: cursor, end: a - 1, range: `${hx(cursor)}-${hx(a - 1)}` });
        cursor = Math.max(cursor, b + 1);
    }
    if (cursor <= max) out.push({ start: cursor, end: max, range: `${hx(cursor)}-${hx(max)}` });
    return out;
}

export function describeDecodedMap(result) {
    if (!result) return null;
    const notes = Array.isArray(result.notes) ? result.notes : [];
    const reasons = Array.isArray(result.reasons) ? result.reasons : [];
    const memory = [];
    const io = [];
    const chipsAreMemory = !chipsAreIo(result);

    for (const region of result.regions || []) {
        memory.push({
            space: 'memory',
            type: region.kind.toUpperCase(),
            name: region.part || region.kind,
            partId: region.part || null,
            start: region.start,
            end: region.end,
            range: `${hx(region.start)}-${hx(region.end)}`,
            aliases: [],
            note: region.perm && region.perm.some((b, i) => b !== i) ? `address lines permuted: ${region.perm.join(',')}` : '',
        });
    }
    const chips = chipsAreIo(result) ? (result.ports || []) : (result.chips || []);
    for (const chip of chips) {
        const target = chipsAreMemory ? memory : io;
        const base = chipsAreMemory ? chip.at : chip.at;
        const span = chip.kind === 'psg8912' || chip.kind === 'crtc' || chip.kind === 'vdp'
            ? (chip.span || REGISTER_COUNT[chip.kind] || 2)
            : (chip.span || REGISTER_COUNT[chip.kind] || 2);
        const end = chipsAreMemory ? base + span - 1 : base;
        const regs = REGISTER_COUNT[chip.kind] || 2;
        const aliases = [];
        if (!chipsAreMemory && chip.selectMask) {
            const count = countBits(chip.selectMask);
            if (count > regs) aliases.push(...maskRanges(chip.selectMask));
        } else if (chipsAreMemory && span > regs) {
            aliases.push(`${hx(base)}-${hx(end)}`);
        }
        const name = chip.name;
        const related = notes.filter((n) => n.startsWith(`${name}:`) || n.includes(` ${name} `) || n.includes(`${name} mirrors`));
        if (aliases.length === 0) {
            for (const note of related) {
                const m = note.match(/mirrors through (?:ports )?(\$[0-9A-F]+[-–]\$[0-9A-F]+)/i);
                if (m) aliases.push(m[1].replace('–', '-'));
            }
        }
        target.push({
            space: chipsAreMemory ? 'memory' : 'io',
            type: chip.kind,
            name,
            partId: name,
            start: base,
            end,
            at: chip.at,
            span,
            range: chipsAreMemory ? `${hx(base)}-${hx(end)}` : `${hx(base)}${span > 2 ? ` (${span} selected)` : ''}`,
            aliases,
            note: related.join('; '),
        });
    }

    // Z80 ports not carried by a select mask still need a row.
    if (chipsAreIo(result)) {
        for (const chip of result.chips || []) {
            // defensive: a mixed result should not silently drop a chip
            if (!io.some((r) => r.name === chip.name)) {
                io.push({ space: 'io', type: chip.kind, name: chip.name, partId: chip.name,
                    start: chip.at, end: chip.at, at: chip.at, range: hx(chip.at), aliases: [], note: '' });
            }
        }
    }

    const memoryCovered = [];
    for (const region of result.regions || []) memoryCovered.push([region.start, region.end]);
    for (const chip of chips) {
        if (chipsAreMemory) {
            const span = chip.span || REGISTER_COUNT[chip.kind] || 2;
            memoryCovered.push([chip.at, chip.at + span - 1]);
        }
    }
    const unmappedMemory = gaps(memoryCovered, 0xffff);
    // I/O map gaps are useful when a port map exists.
    const ioCovered = [];
    for (const port of result.ports || []) {
        if (port.selectMask) {
            const mask = BigInt('0x' + port.selectMask);
            for (let p = 0; p < 256; p++) if ((mask >> BigInt(p)) & 1n) ioCovered.push([p, p]);
        } else {
            ioCovered.push([port.at, port.at + (port.kind === 'ctc' ? 3 : 1)]);
        }
    }
    const unmappedIo = chipsAreIo(result) ? gaps(ioCovered, 255).map((g) => ({
        ...g, range: `${'$' + g.start.toString(16).toUpperCase().padStart(2, '0')}-${'$' + g.end.toString(16).toUpperCase().padStart(2, '0')}`,
    })) : [];
    const conflicts = [];
    for (const reason of reasons) {
        const m = reason.match(/contention at (?:port )?\$?([0-9a-f]{2,4})\s*:\s*(.+)$/i);
        if (m) {
            conflicts.push({
                address: parseInt(m[1], 16),
                addressText: '$' + m[1].toUpperCase().padStart(m[1].length, '0'),
                parts: m[2].split(/\s+and\s+/).map((x) => x.trim()).filter(Boolean),
                reason,
            });
        }
    }
    return {
        ok: Boolean(result.ok),
        kind: result.kind || null,
        memory: memory.sort((a, b) => a.start - b.start || a.end - b.end),
        io: io.sort((a, b) => a.start - b.start),
        unmappedMemory,
        unmappedIo,
        conflicts,
        notes,
        reasons,
        refusals: reasons,
    };
}

/** Editing the circuit makes a previously built map stale. */
export function shouldInvalidateExtraction(result, builtSignature, currentSignature) {
    return Boolean(result) && builtSignature != null && currentSignature !== builtSignature;
}


/**
 * Resolve a decoded-map row to the part, representative pin and wire/net that
 * selecting it should highlight. Prefers select/register pins, then bus pins.
 */
export function selectionForDecodedRow(row, parts, wires) {
    const partId = row?.partId;
    if (!partId || !Array.isArray(parts) || !parts.some((p) => p.id === partId)) return null;
    const candidates = [];
    for (const raw of wires || []) {
        const fromEp = wireEndpoint(raw, 'from');
        const toEp = wireEndpoint(raw, 'to');
        if (!fromEp || !toEp || isBoardEndpoint(fromEp) || isBoardEndpoint(toEp)) continue;
        if (fromEp.part === partId) {
            candidates.push({ pin: fromEp.terminal, otherPart: toEp.part, otherPin: toEp.terminal, wireId: raw?.id ?? null });
        } else if (toEp.part === partId) {
            candidates.push({ pin: toEp.terminal, otherPart: fromEp.part, otherPin: fromEp.terminal, wireId: raw?.id ?? null });
        }
    }
    if (!candidates.length) return { partId, pin: null, otherPart: null, otherPin: null, wireId: null };
    const rank = (pin) => /^(cs|ce|rs|mode|csb|ceb)/i.test(pin || '') ? 0
        : /^(a\d+|d\d+|rs\d+)$/i.test(pin || '') ? 1 : 2;
    candidates.sort((a, b) => rank(a.pin) - rank(b.pin));
    return { partId, ...candidates[0] };
}


/**
 * Resolve a contention conflict to the active parts and the wires/nets that
 * carry their select/register connections, so the UI can show or highlight
 * where the clash lives.
 */
export function selectionForDecodedConflict(conflict, parts, wires) {
    const wanted = conflict?.parts || [];
    if (!wanted.length) return null;
    const byId = new Map((parts || []).map((p) => [p.id, p]));
    const active = wanted.filter((id) => byId.has(id));
    if (!active.length) return null;
    const isSelectPin = (pin) => /^(cs|ce|rs|mode|csb|ceb|cs0|cs1|cs2)/i.test(pin || '');
    const all = [];
    const select = [];
    for (const raw of wires || []) {
        const fromEp = wireEndpoint(raw, 'from');
        const toEp = wireEndpoint(raw, 'to');
        if (!fromEp || !toEp || isBoardEndpoint(fromEp) || isBoardEndpoint(toEp)) continue;
        if (!wanted.includes(fromEp.part) && !wanted.includes(toEp.part)) continue;
        const entry = {
            wireId: raw?.id ?? null,
            from: fromEp.part,
            fromTerminal: fromEp.terminal,
            to: toEp.part,
            toTerminal: toEp.terminal,
        };
        all.push(entry);
        if (isSelectPin(fromEp.terminal) || isSelectPin(toEp.terminal)) select.push(entry);
    }
    const nets = select.length ? select : all;
    return {
        address: conflict.address ?? null,
        addressText: conflict.addressText || (conflict.address != null ? '$' + conflict.address.toString(16).toUpperCase().padStart(4, '0') : ''),
        parts: active,
        nets,
        firstWireId: nets.find((n) => n.wireId)?.wireId ?? null,
    };
}
