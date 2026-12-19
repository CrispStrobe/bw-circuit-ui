/**
 * Headless schematic rendering, and the symbol table it shares with the panel.
 *
 * The renderer exists so the schematic view is observable from a script: the
 * projection could previously only be judged by opening the app and looking,
 * which is no way to find out how it behaves across a thousand circuits.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SYMBOLS, DRAWN_KINDS, ALIASES, shapeFor, mirrorPath, mirrorShape, placedShape, artCopper } from '../src/model/schematic-symbols.js';
import { renderSchematicSvg, netsFromWires } from '../src/model/schematic-svg.js';
import { importEagle } from '../src/importers/eagle.js';

const HERE = import.meta.dirname;
const FIXTURE = readFileSync(join(HERE, 'fixtures', 'eagle-rc-diode.sch'), 'utf8');

describe('schematic symbol table', () => {
    test('every entry has drawable geometry', () => {
        for (const k of Object.keys(SYMBOLS)) {
            const s = SYMBOLS[k];
            assert.ok(Array.isArray(s.paths) && s.paths.length, `${k} has no paths`);
            for (const p of s.paths) {
                const d = typeof p === 'string' ? p : p.d;
                assert.match(d, /^[Mm]/, `${k}: a path must start with a move`);
            }
        }
    });

    test('the panel draws from the table, not its own switch', () => {
        // The earlier version of this test compared the panel's `case 'kind':`
        // labels against the table. Once the panel was unified onto shapeFor()
        // it had NO cases left, so that assertion passed vacuously -- a check
        // that could no longer fail. This one can: it fails if the panel
        // regrows a per-kind switch or stops importing the shared table.
        const panel = readFileSync(join(HERE, '..', 'src', 'components', 'SchematicPanel.jsx'), 'utf8');
        assert.match(panel, /import \{ shapeFor\b[^}]*\} from '\.\.\/model\/schematic-symbols\.js'/, 'panel must draw from the shared symbol table');
        // Power ports are drawn from the same table's portGlyph, never redrawn locally.
        assert.match(panel, /portGlyph\(label\)/, 'panel must draw power ports from the shared glyph');
        const cases = [...panel.matchAll(/case '([a-z0-9_]+)':/g)].map((m) => m[1]);
        assert.deepEqual(cases, [],
            `panel regrew a per-kind switch (${cases.join(', ')}) — artwork added there `
            + 'would be invisible to the headless renderer');
    });

    test('every advertised kind actually draws something', () => {
        // DRAWN_KINDS is what the CLI reports as "has a symbol". If a name is
        // listed but shapeFor returns nothing, the tally lies about coverage.
        for (const k of DRAWN_KINDS) {
            const art = shapeFor(k);
            assert.ok(art, `${k} is advertised as drawn but shapeFor returns null`);
            assert.ok(art.paths.length, `${k} resolves to a shape with no paths`);
        }
    });

    test('aliases resolve to the same artwork as their target', () => {
        for (const [alias, target] of Object.entries(ALIASES)) {
            assert.ok(SYMBOLS[target], `alias ${alias} -> ${target}, which is not a symbol`);
            assert.deepEqual(shapeFor(alias), shapeFor(target), `${alias} must draw as ${target}`);
        }
    });

    test('an NPN is distinguishable from a PNP', () => {
        // They drew the identical shape until the emitter arrowhead was added,
        // so a schematic could not say which part it held.
        assert.notDeepEqual(shapeFor('npn'), shapeFor('pnp'));
    });

    test('an AC source is a different symbol from a DC one', () => {
        const dc = shapeFor('vsource', { wave: 'dc' });
        const ac = shapeFor('vsource', { wave: 'sine' });
        assert.notDeepEqual(dc, ac, 'wave must select the circle-and-sine symbol');
        assert.equal((ac.circles || []).length, 1, 'AC source is drawn as a circle');
        assert.equal((dc.circles || []).length, 0, 'DC source is a cell stack, not a circle');
    });
});

describe('headless SVG', () => {
    const circ = importEagle(FIXTURE);
    const r = renderSchematicSvg({ parts: circ.parts, wires: circ.wires });

    test('produces a self-contained svg with real dimensions', () => {
        assert.match(r.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
        assert.match(r.svg, /<\/svg>$/);
        assert.ok(r.width > 10 && r.height > 10, `degenerate canvas ${r.width}x${r.height}`);
    });

    test('draws every projected symbol', () => {
        // R, C, D as symbols; the fixture's gnd and vcc parts are drawn as
        // power ports on their nets (docs/SCHEMATIC-READABILITY-PLAN.md stage 1).
        assert.equal(r.symbols, 3);
        assert.equal(r.generic, 0, 'this fixture is all passives — none should fall back to a box');
    });

    test('reports WHICH kinds fell back to a box', () => {
        // The ranked version of this across a gallery is what tells you where
        // the viewer is actually incomplete.
        const withIc = renderSchematicSvg({
            parts: [...circ.parts, { id: 'U9', kind: 'some_unknown_ic', params: {} }],
            wires: circ.wires,
        });
        assert.ok(withIc.genericKinds.includes('some_unknown_ic')
            || withIc.generic === 0, 'an undrawn kind is either reported or not projected at all');
    });

    test('needs no DOM', () => {
        assert.equal(typeof globalThis.document, 'undefined',
            'if a DOM exists here the test proves nothing — this must run headless');
    });

    test('reports mechanical legibility invariants', () => {
        assert.deepEqual(r.wireSymbolCrossings, []);
        assert.deepEqual(r.symbolOverlaps, []);
    });
});

describe('nets from wires', () => {
    test('merges a star into one net', () => {
        const nets = netsFromWires([
            { from: 'A', fromTerminal: 'a', to: 'B', toTerminal: 'a' },
            { from: 'A', fromTerminal: 'a', to: 'C', toTerminal: 'a' },
        ]);
        assert.equal(nets.length, 1);
        assert.equal(nets[0].terminals.length, 3);
    });
    test('keeps unconnected groups apart', () => {
        assert.equal(netsFromWires([
            { from: 'A', fromTerminal: 'a', to: 'B', toTerminal: 'a' },
            { from: 'C', fromTerminal: 'a', to: 'D', toTerminal: 'a' },
        ]).length, 2);
    });
    test('never shorts distinct rails through object-valued board holes', () => {
        const nets = netsFromWires([
            { from: 'VCC', fromTerminal: 'vcc', to: { board: 'bb1', hole: 't+2' } },
            { from: 'GND', fromTerminal: 'gnd', to: { board: 'bb1', hole: 'b-2' } },
            { from: 'R1', fromTerminal: 'b', to: 'D1', toTerminal: 'anode' },
        ]);
        assert.equal(nets.length, 1);
        assert.deepEqual(nets[0].terminals, [
            { part: 'R1', terminal: 'b' }, { part: 'D1', terminal: 'anode' },
        ]);
    });
});

describe('mirrored placement (stage 4)', () => {
    const norm = (d) => d.trim().split(/[\s,]+/).map(x => (isNaN(+x) ? x : String(+x))).join(' ');
    test('every symbol path mirrors and mirrors back to itself', () => {
        for (const k of Object.keys(SYMBOLS)) {
            for (const p of SYMBOLS[k].paths) {
                const d = typeof p === 'string' ? p : p.d;
                assert.equal(norm(mirrorPath(mirrorPath(d))), norm(d), `${k}: ${d}`);
            }
        }
    });
    test('a mirrored LED puts its cathode bar on the other lead', () => {
        const xs = (art) => artCopper(art).filter(([a, b]) => a.x === b.x && Math.abs(a.y - b.y) === 16).map(([a]) => a.x);
        // the bar (x=8) and the triangle base (x=-8) are the two 16px verticals
        assert.deepEqual(xs(shapeFor('led')).sort(), [-8, 8]);
        const m = mirrorShape(shapeFor('led'));
        assert.ok(m.paths.some(p => (typeof p === 'string' ? p : p.d) === 'M -8 -8 L -8 8'), 'bar moved to x=-8');
        assert.deepEqual(placedShape({ kind: 'led', flipped: true }), m);
        assert.deepEqual(placedShape({ kind: 'led' }), shapeFor('led'));
    });
    test('both renderers draw a placed symbol through placedShape', () => {
        const panel = readFileSync(join(HERE, '..', 'src', 'components', 'SchematicPanel.jsx'), 'utf8');
        const svg = readFileSync(join(HERE, '..', 'src', 'model', 'schematic-svg.js'), 'utf8');
        for (const [name, src] of [['panel', panel], ['svg', svg]]) {
            assert.match(src, /const art = s\.generic \? null : placedShape\(s\);/, `${name} must honour s.flipped`);
        }
    });
});
