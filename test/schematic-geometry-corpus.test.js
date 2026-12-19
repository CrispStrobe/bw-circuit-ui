/**
 * SCHEMATIC GEOMETRY GATE — what the two netlist gates structurally cannot see.
 *
 * schematic-rendered-netlist.test.js reconstructs the netlist a reader infers
 * from the artwork, and it is careful and honest about doing so. But it builds
 * that netlist from the PIN-SIDE endpoint of each conductor only, on the stated
 * ground that trunk-side vertices "sit in free space":
 *
 *     "ONLY the pin-side endpoint of a conductor is a connection. The
 *      trunk-side endpoint and every intermediate vertex sit in free space"
 *
 * That is an assumption about geometry, not a check of it — and it was false.
 * `bodyBounds`, which the router uses to keep a wire off a symbol, stops 26px
 * from a symbol's centre, while that symbol's pins reach 30px. A trunk placed
 * in the 4px band between the two cleared the collision test and ran straight
 * down a column of pins. Measured over the whole corpus before the fix:
 *
 *     799 of 2,107 circuits drew at least one such conductor
 *     4,213 pin incidences in all, across 105 example directories
 *     worst: 46-port-overcurrent/circuit-flat.arduino-mega.json, 33 incidences
 *
 * In 46-port-overcurrent one trunk ran through four MCU port pins on four
 * DIFFERENT nets. A line touching a pin reads as attached to it — that is why
 * no schematic convention routes copper through a pin — so the drawing asserted
 * a four-way short that the solver does not have, and the netlist gate reported
 * a clean bill of health because it never looked at the geometry.
 *
 * So this gate measures the geometry directly. It shares ONE implementation
 * with scripts/schematic-audit.mjs, which is the tool that produced the numbers
 * in docs/SCHEMATIC-AUDIT.md; a gate and a report that disagree are worse than
 * either alone.
 *
 * === The classes ===
 *
 *   C  a drawn pin the projection could not resolve to any net
 *   D  an electrical part in the file with no symbol in the artwork
 *   E  a solver net with >=2 visible terminals and neither copper nor a label
 *   F  two DIFFERENT nets crossing where a junction dot is drawn
 *      (a dot means connected — the opposite of what a crossing means)
 *   G  one net's T-branch with NO junction dot
 *      (no dot means passing over — again the opposite meaning)
 *   H  two nets' trunks closer than 4px over an overlapping span
 *      (they render as one wire)
 *   I  a conductor running through a pin that is not on its net
 *   J  one solver net drawn under two different label texts
 *      (a false DISCONNECTION: the reader sees two nets)
 *   K  one net drawn as copper in one place and as a label in another
 *   L  one net's conductor ENDING on another net's conductor (a T)
 *   M  two nets' conductors sharing a corner vertex
 *   N  two nets' conductors collinear within 4px over a shared span
 *   O  a terminal the solver has on a multi-pin net with NO drawn pin
 *   P  a net label's leader touching a foreign net's conductor
 *   Q  a drawn pin the symbol's OWN artwork does not reach
 *   R  a junction dot whose drawn disc (r=2.4) covers a foreign conductor
 *   S  a conductor TOUCHING a foreign symbol's own copper
 *   T  a drawn pin whose netId disagrees with the SOLVER's net
 *
 * Q, R, S and T are the third pass. Every class up to P measures
 * `projection.wires`; a symbol's own strokes are drawn by the two renderers
 * straight from schematic-symbols.js and never appear there, so no class
 * could see any of them. 403 drawn pins across 109 shipped circuits sat
 * where their symbol's artwork does not reach — `disp-sevenseg` draws a digit
 * outline with two whiskers at y=0 and lands EIGHT wires on eight points that
 * touch no copper at all. T closes a different hole: I through S all compare a
 * wire's netId with a pin's netId and BOTH are written by the projection, so
 * they are the projection checked against itself; T compares the drawn pin
 * against `resolvedNets`, which is the engine's answer.
 *
 * L, M and N are the second half of the same story class I told. The router
 * knew about symbol bodies, and (after class I) about foreign pins, and about
 * nothing else — so two nets could end on each other, share a corner, or run
 * down the SAME x. obstacleRoute derives its candidate coordinates from box
 * edges, so every net detouring round one column proposes the same x and the
 * cheapest candidate wins for all of them. Class H was aimed at exactly this
 * and read 0, because it inspects `w.trunk` wires only and every one of these
 * is a `segments` detour — and the class-I fix had just converted 799
 * circuits' trunks INTO detours. Measured over 2,098 files before the fix:
 *
 *     L  426 circuits / 3,461 incidences   (worst: arduino-05-arrays .pico, 39)
 *     M   85 circuits /   218 incidences
 *     N  426 circuits / 1,807 incidences
 *
 * O is the same blind spot in the netlist gates a third time. They restrict
 * the SOLVER side of the comparison to terminals the projection chose to draw,
 * so a terminal the projection omits leaves both sides at once and every class
 * stays green. A seated MCU ships `terminals: ["pb0"]` while its seat.leadMap
 * puts 28 leads into holes; the strips resolve vcc/avcc/gnd onto that part and
 * the drawing showed an ATtiny88 with one pin and no supply at all:
 *
 *     O  365 circuits /   763 terminals
 *
 *   P  a net label's LEADER line touching a foreign net's conductor
 *
 * P is copper's own rule applied to the stub that joins a pin to its label
 * text, which is drawn in the same stroke: it may CROSS another net and must
 * not TOUCH one. Worth recording how this one was nearly got wrong — the first
 * detector counted crossings as well and reported 578 circuits / 1,232
 * incidences, 14x the truth, which would have driven a large and pointless
 * change through the drawing. Contact only:
 *
 *     P   43 circuits /    86 incidences
 *
 * Every class must be ZERO except C, which is a CORPUS fact rather than a
 * viewer defect: those circuits ship with genuinely unwired pins and the
 * viewer is right to draw them dangling. Its ratchet may only shrink.
 *
 * @module
 */

import './_setup.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyse, discover, wireThroughForeignPinOf, crossingsOf, foreignContactOf,
  parallelMergeOf, missingPinsOf, segmentRefsOf, labelLeaderContactOf,
  orphanPinsOf, orphanLeadsOf, fatJunctionsOf, symbolContactOf,
  pinNetDisagreementOf, offPageOf, pinNameCollisionsOf,
  labelTextOnForeignCopperOf, textRunsOf, TEXT_MODEL,
  labelTextOnBodyOf, polarityReversedOf } from '../scripts/schematic-audit.mjs';
import { Circuit, resetIds } from '../src/model/circuit.js';
import { projectSchematic } from '../src/model/schematic-projection.js';
import { corpusRoots } from './corpus-root.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

// An EXPLICIT corpus never falls through to a different one — see the same
// rule in schematic-rendered-netlist.test.js.
const CORPUS_ROOTS = corpusRoots(here);
const examplesRoot = CORPUS_ROOTS.find(r => existsSync(r)) || null;

/**
 * Circuits that ship with pins on no net at all. NOT a viewer defect — the
 * projection draws a disconnected part with its shape and no connections,
 * which is the honest rendering. Recorded so the number cannot grow quietly.
 * MAY ONLY SHRINK.
 */
const KNOWN_UNCONNECTED_PINS = new Map([
  // BOTH eater6502-full-build entries came OFF this list on 2026-08-27, the
  // flat one recorded as 4 —
  // "kbd d0/d1, bargraph a0/k0, seated on empty columns". sb3-creator 07da7d0
  // ("Wire the 6502 keyboard instead of displaying ghosts") wired them, and
  // both entries stopped reproducing. Removed rather than re-numbered, as
  // the assertion below asks — and the second only surfaced once the first
  // was gone, which is the masked-list shape the pico01 note below already
  // describes. The map is EMPTY now: no circuit in the corpus draws a pin
  // on no net.
  // BOTH pico01-blink entries came OFF this list on 2026-08-24. They were
  // recorded as "ZERO wires: 2 parts, nothing joins them" and "likewise, 3 parts
  // and no wires"; the files now hold 4 parts / 3 wires and 5 parts / 4 wires.
  // They were wired up upstream, the entries stopped reproducing, and the
  // ratchet said so — removed rather than re-numbered, exactly as its own
  // message asks. The second only surfaced once the first was gone, which is
  // the ordinary shape of a masked list: fix one, the next appears.
]);

/**
 * Symbol lead ends that reach no pin. NOT a defect — measured, then DISPROVED
 * as one. Every entry is a part with a terminal this circuit does not use: a
 * potentiometer wired as a rheostat (`b` left open), a slide switch using one
 * throw, a relay's armature drawn mid-swing. Drawing the unused lead is how a
 * schematic says the terminal is there and unconnected, and hiding it would be
 * the lie. Recorded per KIND so the number cannot grow quietly.
 * MAY ONLY SHRINK.
 */
// A census of the CORPUS, so it is recorded per corpus REVISION, the way the
// serialiser round-trip records its hole-wire count: CI checks out the pin in
// docs/schematic-baselines/CORPUS.json (corpusSha), and that pin's entry is
// mandatory. A checkout at a revision not listed here is held to the pin's
// numbers and fails with its own revision named: record it deliberately.
const KNOWN_UNUSED_LEADS_BY_CORPUS = {
  c593574367179132aa193d7f5a4477c0299e3ab3: new Map([
  // 70-calculator-simple's `pwr` is wired com + a: the second throw is spare,
  // and the SPDT drawing shows it, which is the point of drawing an SPDT.
  //
  // 24 -> 25 on 2026-08-25 when the corpus gained `71-calculator-pcb`
  // (2,099 -> 2,100 files). This is a "may only shrink" ratchet, so raising it
  // is a decision that needs evidence, not a bump to get green: the new
  // instance was checked part-by-part and is the SAME honest shape — `pwr`,
  // `com` + `a` wired, second throw spare, drawn with its artwork
  // (`generic: false`). Q2 is a census of honest drawings, not a defect count,
  // so a new circuit of a recorded shape legitimately adds one. A new KIND, or
  // an instance that is not this shape, still fails.
  ['slide_switch', 25],
  // 74-ammeter / 76-multimeter / the two 555 benches wire the pot as a
  // RHEOSTAT — `a` and `wiper`, with `b` open.
  ['potentiometer', 18],
  // pc25-relay-isolator: the armature end, drawn mid-swing between contacts.
  ['relay', 2],
]),
  // sb3-creator main de3c53c8 (2026-11-24): 130 lab-* benches and the school-*
  // set arrived (cc3ea69d is an ancestor). Every one of the 46 new unreached
  // leads was checked against resolvedNets: in each the terminal is OPEN in
  // the source circuit, so drawing its lead unconnected is the honest drawing,
  // the same shape the entries above record. Three kinds are new here and
  // were admitted for that reason only, not to get green:
  //   npn (7)       lab-noise-drum/-hiss/steam-train use a B-E junction as a
  //                 noise source, collector open; lab-transistor-two-diodes
  //                 uses each transistor as two diodes, one leg open.
  //   diode (5), resistor (5)  school-led-people-dog x5: diode_19's cathode
  //                 and resistor_4's `b` are wired to nothing in the file.
  // Grown kinds: slide_switch +12 (one throw used: lab-capacitive-level x3,
  // lab-lamp-monitor x2, ...), potentiometer +14 (rheostat use; eight in
  // school-miniorgan-107056, `a` open), relay +1 (lab-ring-relay, nc open).
  de3c53c83ba4df23478b35645b47ead76c43e2e6: new Map([
    ['slide_switch', 37], ['potentiometer', 32], ['relay', 3],
    ['npn', 7], ['diode', 5], ['resistor', 5],
  ]),
};
const PINNED_CORPUS = JSON.parse(readFileSync(
  path.join(here, '..', 'docs', 'schematic-baselines', 'CORPUS.json'), 'utf8')).corpusSha;
const corpusRevision = (() => {
  if (!examplesRoot) return null;
  try {
    return execFileSync('git', ['-C', examplesRoot, 'rev-parse', 'HEAD'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return null; }
})();
const KNOWN_UNUSED_LEADS = KNOWN_UNUSED_LEADS_BY_CORPUS[corpusRevision]
  ?? KNOWN_UNUSED_LEADS_BY_CORPUS[PINNED_CORPUS] ?? new Map();
const unusedLeadsRecordedFor = corpusRevision in KNOWN_UNUSED_LEADS_BY_CORPUS
  ? `corpus ${corpusRevision}` : `the pin ${PINNED_CORPUS} (checkout is ${corpusRevision ?? 'not a git checkout'})`;

/**
 * The TEXT ratchets. Fourth-pass finding: classes A-T all read geometry, and
 * the SVG also draws 57,672 text runs the corpus over — none of which any
 * class had ever looked at.
 *
 * Both numbers depend on the glyph model in schematic-audit.mjs
 * (TEXT_ADVANCE em per character). Measured across advance 0.50 -> 0.62 they
 * roughly DOUBLE — 55 -> 105 pin-name collisions, 124 -> 172 label texts on
 * foreign copper — so the classes are real at every setting in that range and
 * these exact figures are a property of the model. The model constant is
 * asserted below so that changing it FAILS here rather than silently
 * re-baselining the ratchets.
 *
 * MAY ONLY SHRINK.
 */
const TEXT_RATCHET = { pinNameCollisions: 0, labelTextOnCopper: 0 };

/**
 * Class X — a net label's text over a symbol BODY. The mirror of W, and the
 * reason a W fix cannot be graded on W alone: the escape from a wire is to
 * move, and where a label can move to is over a chip.
 *
 * Measured BEFORE the side-flip landed and unchanged by it. Both entries are
 * wide symbols whose own pin rows put their labels there; neither is caused
 * by label placement. MAY ONLY SHRINK.
 */
// EMPTY since 2026-11-24. labelPin used to clear bodies only for the
// non-primary directions, on the ground that the primary one points away from
// the pin's own body — but not from a NEIGHBOUR's. A top-facing wiper with a
// resistor 18px above it put its text on the resistor (sb3 lab-beats, rmB).
// Clearing every body in every direction also removed the two recorded wide
// symbols (char_lcd_i2c 6, lm358 2): a shorter leader or a nudge fit there
// too. A new entry needs the same evidence as before: no candidate fits.
const KNOWN_LABEL_ON_BODY = new Map();

describe('schematic geometry across the whole shipped corpus', () => {
  const files = examplesRoot ? discover(examplesRoot) : null;
  const rows = [];
  const failedToLoad = [];
  if (files) {
    for (const f of files) {
      try { rows.push({ id: f.id, ...analyse(f.path) }); }
      catch (e) { failedToLoad.push(`${f.id}: ${String(e && e.message).slice(0, 100)}`); }
    }
  }

  const totalOf = (get) => rows.reduce((n, r) => n + get(r).length, 0);
  const circuitsWith = (get) => rows.filter(r => get(r).length > 0);
  const report = (label, get) => {
    const hit = circuitsWith(get);
    console.log(`  ${label.padEnd(46)} ${String(hit.length).padStart(5)} / ${rows.length} circuits, ${totalOf(get)} occurrences`);
    return hit;
  };

  test('corpus is present, and the whole of it was analysed', () => {
    assert.notEqual(files, null,
      `Corpus absent. Tried:\n  ${CORPUS_ROOTS.join('\n  ')}\nA gate that cannot run must `
      + 'not report green. Set EXAMPLES_DIR or clone sb3-creator beside this repo.');
    console.log(`\nCorpus: ${examplesRoot}`);
    console.log(`  discovered ${files.length}, analysed ${rows.length}, failed ${failedToLoad.length}`);
    // The measured floor. A discovery pattern that quietly stops matching
    // circuit-flat.<target>.json halves this and must fail, not pass.
    assert.ok(files.length >= 2000,
      `only ${files.length} circuit files discovered — expected the whole corpus (2,107 at audit time)`);
    assert.deepEqual(failedToLoad, [], 'every discovered circuit must project');
    assert.equal(rows.length, files.length, 'every discovered circuit must be analysed');
  });

  test('ANTI-VACUITY: the gate actually inspected geometry', () => {
    const segs = rows.reduce((n, r) => n + r.segCount, 0);
    const pins = rows.reduce((n, r) => n + r.visibleCount, 0);
    const drawn = rows.filter(r => r.segCount > 0).length;
    console.log(`\n  ${segs} drawn segments and ${pins} pins inspected across ${drawn} circuits with copper`);
    // Floors set WELL BELOW the measured values (21,006 segments / 34,340 pins
    // / 1,930 circuits at audit time), because this test's job is "the gate had
    // material to work on", nothing more. A first draft used 20,000 segments,
    // which sat BETWEEN the fixed state and the unfixed one (19,173) — so
    // reverting the router fix turned anti-vacuity red as well, and a vacuity
    // check that doubles as a defect check tells you neither thing clearly.
    assert.ok(segs > 15000, `only ${segs} segments inspected — the geometry checks are vacuous`);
    assert.ok(pins > 25000, `only ${pins} pins inspected — the geometry checks are vacuous`);
    assert.ok(drawn > 1500, `only ${drawn} circuits had any drawn copper`);
  });

  /**
   * DO NOT READ THIS CLASS'S REVERT NUMBER AS ITS IMPORTANCE.
   *
   * `segmentHitsForeignPin` and the symbol-lead registration (class S) forbid
   * nearly the same geometry from opposite sides — a pin sits at the END of
   * its own lead — so each masks about 98% of the other's corpus evidence.
   * Measured in all four combinations by scripts/rule-isolation.mjs:
   *
   *              lead rule ON        lead rule OFF
   *   pin ON     I 0    S 0          I 0    S 7        <- shipped is top-left
   *   pin OFF    I 18   S 14         I 801  S 585
   *
   * Reverting the pin rule alone breaks 18 circuits and reverting the lead
   * rule alone breaks 7, either of which reads as "nearly dead code".
   * Reverting both breaks 801. Neither rule is redundant — each leaves a
   * remainder the other cannot see — and neither may be judged by its own
   * revert while the other stands.
   */
  test('I: no conductor runs through a pin that is not on its net', () => {
    console.log('');
    const hit = report('I conductor through a foreign pin', r => r.wireThroughPin);
    const worst = [...hit].sort((a, b) => b.wireThroughPin.length - a.wireThroughPin.length).slice(0, 10);
    for (const r of worst) {
      const w = r.wireThroughPin[0];
      console.log(`    ${r.id}: ${r.wireThroughPin.length}, e.g. net ${w.netId} through ${w.pin} (net ${w.pinNet})`);
    }
    assert.deepEqual(hit.map(r => r.id), [],
      `${hit.length} circuit(s) draw a conductor through a foreign pin, ${totalOf(r => r.wireThroughPin)} `
      + 'incidences. A line touching a pin reads as attached to it, so the drawing asserts a '
      + 'connection the solver does not have. The router must treat foreign pins as obstacles '
      + '(segmentHitsForeignPin in schematic-projection.js), not only symbol bodies.');
  });

  test('F/G: a junction dot means connected and its absence means crossing', () => {
    const f = report('F foreign crossing carrying a junction dot', r => r.foreignCrossWithDot);
    const g = report('G same-net tee with no junction dot', r => r.sameNetTeeNoDot);
    assert.deepEqual(f.map(r => r.id), [],
      'a junction dot on a crossing between two DIFFERENT nets asserts a connection that '
      + 'does not exist — the exact opposite of what the crossing means');
    assert.deepEqual(g.map(r => r.id), [],
      'a T-branch in one net with no junction dot reads as two wires passing over each '
      + 'other — again the opposite of the truth');
  });

  test('H/J/K: one net reads as one net, and two nets read as two', () => {
    const h = report('H two trunks within 4px over a shared span', r => r.trunkOverlaps);
    const j = report('J one net under two label texts', r => r.splitLabelNets);
    const k = report('K one net as both copper and label', r => r.mixedRouting);
    assert.deepEqual(h.map(r => r.id), [], 'two trunks that close render as a single wire');
    assert.deepEqual(j.map(r => r.id), [],
      'one net drawn under two label texts reads as two nets — a false DISCONNECTION, the '
      + 'mirror of the label-collision case the rendered-netlist gate already covers');
    assert.deepEqual(k.map(r => r.id), [],
      'half a net joined by visible copper and half only by label text leaves nothing telling '
      + 'the reader the two halves are the same net');
  });

  test('D/E: every electrical part is drawn, every visible net is routed', () => {
    const d = report('D electrical part with no symbol', r => r.droppedParts);
    const e = report('E visible net with neither copper nor label', r => r.undrawnNets);
    assert.deepEqual(d.map(r => r.id), [], 'a part present in the circuit and absent from the artwork');
    assert.deepEqual(e.map(r => r.id), [],
      'a solver net with two or more DRAWN pins and no drawn path between them');
  });

  test('C: the unconnected-pin ratchet matches the corpus exactly, and may only shrink', () => {
    const hit = report('C drawn pin resolving to no net', r => r.unresolvedPins);
    const actual = new Map(hit.map(r => [r.id, r.unresolvedPins.length]));
    for (const [id, n] of actual) {
      assert.ok(KNOWN_UNCONNECTED_PINS.has(id),
        `${id} draws ${n} pin(s) on no net and is not in KNOWN_UNCONNECTED_PINS. Either the `
        + 'circuit lost its wiring or the projection stopped resolving a net. Fix the cause; '
        + 'do NOT add an entry to make this pass.');
      assert.equal(n, KNOWN_UNCONNECTED_PINS.get(id),
        `${id} now has ${n} unconnected drawn pins, recorded as ${KNOWN_UNCONNECTED_PINS.get(id)}`);
    }
    for (const id of KNOWN_UNCONNECTED_PINS.keys()) {
      assert.ok(actual.has(id),
        `${id} no longer draws an unconnected pin — its circuit was wired up. Delete the entry: `
        + 'a ratchet that keeps a fixed case starts hiding the next one.');
    }
  });

  test('L/M/N: two nets touch nowhere — they may only cross', () => {
    const l = report('L conductor tees onto a foreign conductor', r => r.foreignTees);
    const m = report('M two nets share a corner vertex', r => r.foreignCorners);
    const n = report('N two nets collinear within 4px', r => r.parallelMerge);
    assert.deepEqual(l.map(r => r.id), [],
      `${l.length} circuit(s) end one net's conductor on another net's, ${totalOf(r => r.foreignTees)} `
      + 'incidences. A T is a branch by convention — there is no reason to draw one otherwise — so '
      + 'this asserts a connection the solver denies. A proper X crossing with no dot is fine and is '
      + 'not counted here; only TOUCHING is. See segmentTouchesForeignConductor in schematic-projection.js.');
    assert.deepEqual(m.map(r => r.id), [],
      'two nets whose conductors end at the same vertex read as one wire turning a corner');
    assert.deepEqual(n.map(r => r.id), [],
      `${n.length} circuit(s) draw two different nets collinear within 4px, `
      + `${totalOf(r => r.parallelMerge)} incidences. Two lines that close are one line to a reader. `
      + 'This is class H generalised off `w.trunk` and onto both axes, which is where it was blind.');
  });

  test('O: every terminal the solver connects has a pin to connect to', () => {
    const o = report('O connected terminal with no drawn pin', r => r.missingPins);
    for (const r of [...o].sort((a, b) => b.missingPins.length - a.missingPins.length).slice(0, 10)) {
      console.log(`    ${r.id}: ${r.missingPins.map(x => x.terminal).join(' ')}`);
    }
    assert.deepEqual(o.map(r => r.id), [],
      `${o.length} circuit(s) leave ${totalOf(r => r.missingPins)} solver-connected terminal(s) with no `
      + 'drawn pin. The part is drawn, the net has two or more terminals on drawn parts, and one of '
      + 'them has nowhere to attach — so the drawing silently omits a connection the circuit has. '
      + 'The projection must take its terminal list from the declared list UNIONED with what the '
      + 'resolved nets attribute to the part (declaredAndWired), not the declared list alone.');
  });

  test('P: a label leader may cross a foreign net, never touch one', () => {
    const p = report('P label leader touching a foreign conductor', r => r.leaderContact);
    assert.deepEqual(p.map(r => r.id), [],
      `${p.length} circuit(s) draw a net label's leader touching another net's conductor, `
      + `${totalOf(r => r.leaderContact)} incidences. The leader is drawn in the same stroke as `
      + 'copper, so a wire ending on it reads as connected to that label\'s net. labelPin shortens '
      + 'the leader until it is clear and registers it as a conductor so later routes avoid it.');
  });


  test('Q: every drawn pin has the symbol\'s own copper to meet', () => {
    const q = report('Q drawn pin the symbol art does not reach', r => r.orphanPins);
    for (const r of [...q].sort((a, b) => b.orphanPins.length - a.orphanPins.length).slice(0, 10)) {
      console.log(`    ${r.id}: ${r.orphanPins.length}, e.g. ${r.orphanPins[0].kind} ${r.orphanPins[0].pin}`);
    }
    assert.deepEqual(q.map(r => r.id), [],
      `${q.length} circuit(s) draw ${totalOf(r => r.orphanPins)} pin(s) where the symbol's own `
      + 'artwork does not reach. The wire arrives and there is nothing there to arrive at — a wire '
      + 'ending in blank space beside the part. A symbol description carries its leads at FIXED '
      + 'local coordinates while the projection places pins on its own grid, and the two coincide '
      + 'only for a two-terminal part with leads at y=0 or where the art declares `anchors`. '
      + 'Artwork must be used only when it reaches every pin (artReachesPins in '
      + 'schematic-symbols.js); the labelled generic box draws a lead to every pin by construction.');
  });

  test('Q2: the pinned corpus revision has a recorded unused-lead census', () => {
    assert.ok(KNOWN_UNUSED_LEADS_BY_CORPUS[PINNED_CORPUS] instanceof Map,
      `CORPUS.json pins ${PINNED_CORPUS}, which has no entry in KNOWN_UNUSED_LEADS_BY_CORPUS: `
      + 'measure it on that revision (EXAMPLES_DIR) and record it with the pin bump');
  });

  test('Q2: the unused-lead ratchet matches the corpus by kind, and may only shrink', () => {
    const q2 = report('Q2 symbol lead reaching no pin', r => r.orphanLeads);
    const byKind = new Map();
    for (const r of q2) for (const o of r.orphanLeads) byKind.set(o.kind, (byKind.get(o.kind) || 0) + 1);
    for (const [kind, n] of byKind) {
      assert.ok(KNOWN_UNUSED_LEADS.has(kind),
        `${kind} draws ${n} lead(s) reaching no pin and is not in KNOWN_UNUSED_LEADS. Either the `
        + 'symbol acquired a lead its pins cannot reach, or a kind started falling back to art '
        + 'that does not fit it. Fix the cause; do NOT add an entry to make this pass.');
      assert.equal(n, KNOWN_UNUSED_LEADS.get(kind),
        `${kind} now leaves ${n} lead(s) unreached, recorded as ${KNOWN_UNUSED_LEADS.get(kind)} `
        + `for ${unusedLeadsRecordedFor}`);
    }
    for (const kind of KNOWN_UNUSED_LEADS.keys()) {
      assert.ok(byKind.has(kind),
        `${kind} no longer leaves a lead unreached. Delete the entry: a ratchet that keeps a `
        + 'fixed case starts hiding the next one.');
    }
  });

  test('R/S: a symbol\'s own copper is copper, and a dot is as wide as it is drawn', () => {
    const r_ = report('R junction dot disc covering foreign copper', r => r.fatJunctions);
    const s_ = report('S conductor touching foreign symbol copper', r => r.symbolContact);
    assert.deepEqual(r_.map(r => r.id), [],
      `${r_.length} circuit(s) draw a junction dot whose DISC covers another net's conductor. `
      + 'Class F asks whether a dot sits exactly on a foreign meet; the dot is drawn r=2.4 '
      + '(schematic-svg.js), wider than the 2px pin clearance and three times the 0.75px contact '
      + 'tolerance, so a dot 2px from foreign copper is a filled blob touching it.');
    assert.deepEqual(s_.map(r => r.id), [],
      `${s_.length} circuit(s) end a conductor on a foreign symbol's own copper, `
      + `${totalOf(r => r.symbolContact)} incidences. This is class L against SYMBOL strokes `
      + 'instead of wires: the router avoided body boxes and foreign pins and knew nothing about '
      + 'a symbol\'s leads, so a route could end on one — 74-ammeter drew a potentiometer whose '
      + 'unconnected `b` lead ends at (300,163) with another net\'s wire ending on that point. '
      + 'The projection registers every lead that leaves the body box as a conductor.');
  });

  test('T: a drawn pin carries the net the SOLVER puts that terminal on', () => {
    const t = report('T drawn pin netId disagrees with the solver', r => r.pinNetDisagreement);
    assert.deepEqual(t.map(r => r.id), [],
      `${t.length} circuit(s) draw a pin whose netId is not the net resolvedNets puts that `
      + 'terminal on. Every class from I to S compares a wire\'s netId with a pin\'s netId and '
      + 'BOTH are written by the projection — that is the projection checked against itself, and '
      + 'a systematically wrong pin.netId would leave all of them green. This one compares the '
      + 'drawn pin against the engine\'s answer.');
  });


  test('U: nothing is drawn outside the page', () => {
    const u = report('U drawn geometry outside the viewBox', r => r.offPage);
    assert.deepEqual(u.map(r => r.id), [],
      `${u.length} circuit(s) place drawn geometry outside the viewBox. schematic-svg.js sizes `
      + 'the SVG from projection.width/height, so anything beyond it is ink the reader never '
      + 'sees — a DROPPED connection that leaves no trace in any geometric class, because the '
      + 'pins are there, the wire joins them, and the page stops before it.');
  });

  test('V/W: the text ratchets hold, and the glyph model has not moved', () => {
    assert.equal(TEXT_MODEL.advance, 0.6,
      'the glyph advance changed, so every V and W figure below is measuring a different '
      + 'drawing than the one they were ratcheted against. Re-measure and re-ratchet '
      + 'deliberately; do not adjust the numbers to match.');
    const runs = rows.reduce((n, r) => n + r.textRuns, 0);
    console.log(`\n  ${runs} text runs inspected — no class before this one read any of them`);
    assert.ok(runs > 40000, `only ${runs} text runs seen — the text classes are vacuous`);

    const v = report('V two pin NAMES overlapping', r => r.pinNameCollisions);
    const w = report('W net label TEXT on foreign copper', r => r.labelTextOnCopper);
    const vTotal = totalOf(r => r.pinNameCollisions);
    const wTotal = totalOf(r => r.labelTextOnCopper);
    assert.equal(vTotal, 0,
      `${vTotal} overlapping pin-name pairs. A labelled box is 52px wide and its names are drawn `
      + 'inward from ±22, so two long names on opposite sides collide and NEITHER can be read — '
      + 'the reader loses the one thing the labelled box exists to provide. The projection '
      + 'shrinks each symbol\'s pin-name font (pinNameSize) until its widest row fits, never '
      + 'below PIN_NAME_MIN. A non-zero here means a part needs MORE than the floor allows, and '
      + 'the answer is to widen that box, not to raise the ratchet.');
    assert.equal(wTotal, 0,
      `${wTotal} net-label texts lying on a foreign net's conductor. Class P forbids the label's `
      + 'LEADER from touching foreign copper; the text is the other four fifths of the same mark '
      + 'and is the half a reader actually reads — "same text = same net" is the whole contract '
      + 'when routing falls back to labels. labelPin searches the pin\'s own side, then the '
      + 'other three sides around the pin, at seven leader lengths and five nudges; any '
      + 'direction that is not the pin\'s own must also clear every symbol BODY, so a label can '
      + 'never escape a wire by landing on a chip.');
    if (vTotal < TEXT_RATCHET.pinNameCollisions || wTotal < TEXT_RATCHET.labelTextOnCopper) {
      assert.fail(`the drawing improved (V ${vTotal}/${TEXT_RATCHET.pinNameCollisions}, `
        + `W ${wTotal}/${TEXT_RATCHET.labelTextOnCopper}) — lower TEXT_RATCHET to lock it in. `
        + 'A ratchet left above the measurement stops being a ratchet.');
    }
  });


  test('Y: no polar part is drawn backwards', () => {
    const y = report('Y polar part drawn backwards', r => r.polarityReversed);
    assert.deepEqual(y.map(r => r.id), [],
      `${y.length} circuit(s) draw ${totalOf(r => r.polarityReversed)} polar pin(s) on the wrong end `
      + 'of their art: an LED\'s anode wire meets the bar. Turned parts must be drawn mirrored '
      + '(placedShape) and carry `flipped`.');
  });

  test('MUTATION: a turned LED that loses its mirror flag turns class Y red', () => {
    const { proj, id } = findProjection(p => p.symbols.some(s => s.kind === 'led' && s.flipped),
      'an LED the placement turned end for end');
    console.log(`  class Y mutation fixture: ${id}`);
    assert.equal(polarityReversedOf(proj).length, 0, 'fixture must be clean before mutation');
    const led = proj.symbols.find(s => s.kind === 'led' && s.flipped);
    delete led.flipped;                // pins stay where they are, the art now points the other way
    assert.ok(polarityReversedOf(proj).length > 0,
      `an LED drawn unmirrored over swapped pins in ${id} was NOT caught`);
    led.flipped = true;
    assert.equal(polarityReversedOf(proj).length, 0, 'restored');
  });

  test('X: the label placer never escapes a wire by landing on a chip', () => {
    const x = report('X net label TEXT over a symbol body', r => r.labelTextOnBody);
    const byKind = new Map();
    for (const r of x) for (const o of r.labelTextOnBody) byKind.set(o.kind, (byKind.get(o.kind) || 0) + 1);
    for (const [kind, n] of byKind) {
      assert.ok(KNOWN_LABEL_ON_BODY.has(kind),
        `${kind} draws ${n} net-label text(s) over its body and is not in KNOWN_LABEL_ON_BODY. `
        + 'This is the trade W could be "fixed" by making: a label that escapes another net\'s '
        + 'wire by landing on a chip is not an improvement. Any direction other than the pin\'s '
        + 'own must clear every symbol body — see labelPin.');
      assert.equal(n, KNOWN_LABEL_ON_BODY.get(kind),
        `${kind} now has ${n} label texts over its body, recorded as ${KNOWN_LABEL_ON_BODY.get(kind)}`);
    }
    for (const kind of KNOWN_LABEL_ON_BODY.keys()) {
      assert.ok(byKind.has(kind), `${kind} no longer draws a label over its body — delete the entry`);
    }
  });

  test('ANTI-VACUITY: the corpus actually exercises a non-primary label direction', () => {
    const dirs = rows.reduce((acc, r) => {
      acc.primary += r.labelDirections.primary;
      acc.flipped += r.labelDirections.flipped;
      acc.perpendicular += r.labelDirections.perpendicular;
      return acc;
    }, {primary: 0, flipped: 0, perpendicular: 0});
    console.log(`\n  label directions: ${dirs.primary} primary, ${dirs.flipped} flipped, `
      + `${dirs.perpendicular} perpendicular`);
    assert.ok(dirs.primary > 10000, `only ${dirs.primary} labels on their pin's own side`);
    assert.ok(dirs.flipped + dirs.perpendicular > 0,
      'NO label in the whole corpus uses a direction other than its pin\'s own side. Then the '
      + 'side search in labelPin is dead code, and W being zero says nothing about it — the '
      + 'eight cases it was written for would be passing for some other reason.');
  });

  // ── Mutation proofs for the detector this gate exists for ────────────

  /** Project a real corpus circuit, so a mutation acts on real geometry. */
  function projectOne(idFragment) {
    const f = files.find(x => x.id.includes(idFragment));
    assert.ok(f, `fixture ${idFragment} not in corpus`);
    resetIds();
    const loaded = Circuit.fromJSON(JSON.parse(readFileSync(f.path, 'utf-8')));
    return { proj: projectSchematic(loaded.parts, loaded.resolvedNets || []), path: f.path, loaded };
  }

  /**
   * A REAL proper crossing between two different nets, with the live segment
   * objects, so an L/M mutation can shorten a conductor until it TOUCHES the
   * one it used to cross — turning a legitimate crossing into a false
   * connection without inventing a single coordinate.
   */
  function findForeignCrossing() {
    const near = (a, b) => Math.abs(a - b) < 0.75;
    const inside = (v, p, q) => v > Math.min(p, q) + 0.75 && v < Math.max(p, q) - 0.75;
    for (const f of files) {
      try {
        resetIds();
        const loaded = Circuit.fromJSON(JSON.parse(readFileSync(f.path, 'utf-8')));
        const proj = projectSchematic(loaded.parts, loaded.resolvedNets || []);
        // Mutations move these refs, so both must be STORED geometry: a
        // trunk's ref is synthesised from x/y1/y2 and moving it moves nothing.
        const stored = new Set((proj.wires || []).flatMap(w => (w.segments || w.stubs || []).map(([a]) => a)));
        const segs = segmentRefsOf(proj).filter(x => stored.has(x.a));
        const hs = segs.filter(x => near(x.a.y, x.b.y) && !near(x.a.x, x.b.x));
        const vs = segs.filter(x => near(x.a.x, x.b.x) && !near(x.a.y, x.b.y));
        for (const h of hs) {
          for (const v of vs) {
            if (h.netId === v.netId) continue;
            if (inside(v.a.x, h.a.x, h.b.x) && inside(h.a.y, v.a.y, v.b.y)) {
              return { proj, id: f.id, h, v };
            }
          }
        }
      } catch { /* another gate's problem */ }
    }
    assert.fail('no circuit in the corpus has two different nets properly crossing — the L/M '
      + 'detectors are never exercised, so their zero means nothing');
  }

  test('MUTATION: shortening one net onto another turns class L red', () => {
    const { proj, id, h, v } = findForeignCrossing();
    console.log(`\n  class L mutation fixture: ${id}`);
    assert.equal(foreignContactOf(proj).tees.length, 0, 'fixture must be clean before mutation');
    // The crossing is interior to h. Pull h's far end back to the crossing and
    // the X becomes a T: h now ENDS on v, which reads as h tapping into v.
    const savedX = h.b.x;
    h.b.x = v.a.x;
    assert.ok(foreignContactOf(proj).tees.length > 0,
      `ending one net's conductor on another net's was NOT caught in ${id} — the detector cannot `
      + 'tell a branch from a crossing, which is the one distinction a schematic exists to make');
    h.b.x = savedX;
    assert.equal(foreignContactOf(proj).tees.length, 0, 'restoring the conductor returns it to clean');
  });

  test('MUTATION: two nets meeting at one vertex turns class M red', () => {
    const { proj, id, h, v } = findForeignCrossing();
    console.log(`  class M mutation fixture: ${id}`);
    assert.equal(foreignContactOf(proj).corners.length, 0, 'fixture must be clean before mutation');
    const saved = { hx: h.b.x, vy: v.b.y };
    h.b.x = v.a.x;   // both conductors now END at (v.a.x, h.a.y)
    v.b.y = h.a.y;
    assert.ok(foreignContactOf(proj).corners.length > 0,
      `two nets ending at the same vertex was NOT caught in ${id} — a reader sees one wire `
      + 'turning a corner');
    h.b.x = saved.hx; v.b.y = saved.vy;
    assert.equal(foreignContactOf(proj).corners.length, 0, 'restored');
  });

  test('MUTATION: sliding one net onto another\'s x turns class N red', () => {
    const near = (a, b) => Math.abs(a - b) < 0.75;
    // The segment that MOVES must be a stored one: a trunk's ref is
    // synthesised from x/y1/y2, and moving it moves nothing. Hub placement
    // (stage 4) made the first matching circuit's movable pair a trunk.
    const stored = (p, x) => (p.wires || []).some(w => (w.segments || w.stubs || []).some(([q]) => q === x.a));
    const { proj, id } = findProjection(p => {
      const vs = segmentRefsOf(p).filter(x => near(x.a.x, x.b.x) && Math.abs(x.a.y - x.b.y) > 20);
      return vs.some(a => vs.some(b => b.netId !== a.netId && stored(p, b) &&
        Math.min(Math.max(a.a.y, a.b.y), Math.max(b.a.y, b.b.y)) -
        Math.max(Math.min(a.a.y, a.b.y), Math.min(b.a.y, b.b.y)) > 8));
    }, 'two different nets running vertically over a shared span');
    console.log(`  class N mutation fixture: ${id}`);
    assert.equal(parallelMergeOf(proj).length, 0, 'fixture must be clean before mutation');
    const vs = segmentRefsOf(proj).filter(x => near(x.a.x, x.b.x) && Math.abs(x.a.y - x.b.y) > 20);
    const a = vs.find(x => vs.some(y => y.netId !== x.netId && stored(proj, y) &&
      Math.min(Math.max(x.a.y, x.b.y), Math.max(y.a.y, y.b.y)) -
      Math.max(Math.min(x.a.y, x.b.y), Math.min(y.a.y, y.b.y)) > 8));
    const b = vs.find(y => y.netId !== a.netId && stored(proj, y) &&
      Math.min(Math.max(a.a.y, a.b.y), Math.max(y.a.y, y.b.y)) -
      Math.max(Math.min(a.a.y, a.b.y), Math.min(y.a.y, y.b.y)) > 8);
    const saved = { x1: b.a.x, x2: b.b.x };
    b.a.x = a.a.x; b.b.x = a.a.x;      // two nets, one line
    assert.ok(parallelMergeOf(proj).length > 0,
      `two nets slid onto the same x over a shared span were NOT caught in ${id} — they render `
      + 'as a single wire and the reader has no way to know there are two');
    b.a.x = saved.x1; b.b.x = saved.x2;
    assert.equal(parallelMergeOf(proj).length, 0, 'restored');
  });

  test('MUTATION: stretching a label leader onto a foreign net turns class P red', () => {
    const near = (a, b) => Math.abs(a - b) < 0.75;
    // A circuit that has BOTH labels and copper — a drawing that is all labels
    // has no foreign conductor for a leader to reach, so it proves nothing.
    const { proj, id } = findProjection(
      p => (p.netLabels || []).length > 0 && (p.wires || []).length > 0,
      'a drawing carrying both net labels and drawn copper');
    console.log(`  class P mutation fixture: ${id}`);
    assert.equal(labelLeaderContactOf(proj).length, 0, 'fixture must be clean before mutation');
    // Stretch one leader until its far end lands on a foreign conductor.
    const segs = segmentRefsOf(proj).filter(x => near(x.a.x, x.b.x));
    let caught = false, victim = null, saved = null;
    for (const l of proj.netLabels) {
      if (!near(l.y1, l.y2)) continue;
      const target = segs.find(v => v.netId !== l.netId &&
        l.y1 >= Math.min(v.a.y, v.b.y) && l.y1 <= Math.max(v.a.y, v.b.y));
      if (!target) continue;
      victim = l; saved = l.x2;
      l.x2 = target.a.x;                       // the leader now ENDS on that net
      caught = labelLeaderContactOf(proj).length > 0;
      if (caught) break;
      l.x2 = saved; victim = null;
    }
    assert.ok(caught,
      `no leader in ${id} could be stretched onto a foreign conductor, so class P was never `
      + 'exercised — its zero would mean nothing');
    victim.x2 = saved;
    assert.equal(labelLeaderContactOf(proj).length, 0, 'restoring the leader returns it to clean');
  });

  test('MUTATION: deleting a connected pin turns class O red', () => {
    const { proj, loaded, path: fixture } = projectOne('01-blink/circuit.attiny88.json');
    const nets = loaded.resolvedNets || [];
    assert.equal(missingPinsOf(proj, nets, loaded.parts).length, 0,
      `${fixture} must be clean before mutation`);
    // Drop one drawn pin whose net the solver shares with another drawn pin —
    // exactly what the declared-terminals-only projection used to do to the
    // MCU's vcc, avcc and gnd.
    const sym = proj.symbols.find(s => s.pins.length > 1 && s.pins.some(p => p.netId));
    const idx = sym.pins.findIndex(p => p.netId);
    const [dropped] = sym.pins.splice(idx, 1);
    const hits = missingPinsOf(proj, nets, loaded.parts);
    assert.ok(hits.length > 0,
      `deleting the drawn pin for ${sym.id}:${dropped.name} was NOT caught — the detector is `
      + 'reading the projection back to itself instead of comparing it against the solver');
    sym.pins.splice(idx, 0, dropped);
    assert.equal(missingPinsOf(proj, nets, loaded.parts).length, 0, 'restored');
  });

  test('MUTATION: dragging a trunk onto a foreign pin turns class I red', () => {
    const { proj } = projectOne('46-port-overcurrent/circuit.json');
    const before = analyse(files.find(x => x.id.includes('46-port-overcurrent/circuit.json')).path);
    assert.equal(before.wireThroughPin.length, 0, 'fixture must be clean before mutation');

    // Move one trunk onto a pin of another net — the exact defect the router
    // used to produce, re-created on real geometry.
    const victim = proj.symbols.flatMap(s => s.pins).find(p => p.netId);
    const trunkWire = proj.wires.find(w => w.trunk && w.netId !== victim.netId);
    assert.ok(victim && trunkWire, 'fixture must have a pin and a foreign trunk to work with');
    const saved = { x: trunkWire.trunk.x, y1: trunkWire.trunk.y1, y2: trunkWire.trunk.y2 };
    trunkWire.trunk.x = victim.x;
    trunkWire.trunk.y1 = victim.y - 20;
    trunkWire.trunk.y2 = victim.y + 20;

    const hits = wireThroughForeignPinOf(proj);
    assert.ok(hits.length > 0,
      'moving a trunk onto a foreign pin was NOT caught — the detector is not reading geometry');

    trunkWire.trunk.x = saved.x; trunkWire.trunk.y1 = saved.y1; trunkWire.trunk.y2 = saved.y2;
    assert.equal(wireThroughForeignPinOf(proj).length, 0, 'restoring the trunk returns the drawing to clean');
  });

  /**
   * Find a corpus circuit whose projection satisfies `want`. Searching beats a
   * hard-coded fixture here: a mutation applied to geometry that has no
   * crossing (or no junction dot) proves nothing, and 01-blink — the obvious
   * fixture — has neither. Failing to find ANY such circuit is itself a
   * failure, because then the detector has never been exercised.
   */
  // Every corpus projection satisfying `want`, lazily. A mutation proof
  // walks these until one carries the material it needs: a fixed first match
  // goes stale when the drawing changes (power ports took the GND trunk, and
  // with it the junction dots, out of 43-rc-timing), and a stale fixture
  // reads as a weak detector when it is only a used-up example.
  function* projections(want) {
    for (const f of files) {
      let proj;
      try {
        resetIds();
        const loaded = Circuit.fromJSON(JSON.parse(readFileSync(f.path, 'utf-8')));
        proj = projectSchematic(loaded.parts, loaded.resolvedNets || []);
      } catch { continue; /* another gate's problem */ }
      if (want(proj)) yield { proj, id: f.id };
    }
  }

  function findProjection(want, what) {
    for (const f of files) {
      try {
        resetIds();
        const loaded = Circuit.fromJSON(JSON.parse(readFileSync(f.path, 'utf-8')));
        const proj = projectSchematic(loaded.parts, loaded.resolvedNets || []);
        if (want(proj)) return { proj, id: f.id };
      } catch { /* another gate's problem */ }
    }
    assert.fail(`no circuit in the corpus has ${what} — the detector is never exercised, `
      + 'so its zero means nothing');
  }

  test('MUTATION: a junction dot on a foreign crossing turns class F red', () => {
    const { proj, id } = findProjection(
      p => crossingsOf(p).anyForeignCrossing, 'a crossing between two different nets');
    console.log(`\n  class F mutation fixture: ${id}`);
    assert.equal(crossingsOf(proj).foreignCrossWithDot.length, 0, 'fixture must be clean');
    const spot = crossingsOf(proj).anyForeignCrossing;
    proj.junctions.push({ x: spot.x, y: spot.y, netId: spot.a });
    assert.ok(crossingsOf(proj).foreignCrossWithDot.length > 0,
      'a junction dot placed on a crossing between two DIFFERENT nets was NOT caught — the '
      + 'detector cannot tell "connected here" from "passing over"');
    proj.junctions.pop();
    assert.equal(crossingsOf(proj).foreignCrossWithDot.length, 0, 'removing the dot returns it to clean');
  });

  test('MUTATION: moving a pin off its symbol\'s copper turns class Q red', () => {
    // A symbol with ART, not the generic box: the box draws a lead to wherever
    // the pin is, so moving a pin on one proves nothing about the class.
    const { proj, id } = findProjection(
      p => p.symbols.some(s => !s.generic && (s.pins || []).length > 0),
      'a symbol drawn with its own artwork');
    console.log(`\n  class Q mutation fixture: ${id}`);
    assert.equal(orphanPinsOf(proj).length, 0, 'fixture must be clean before mutation');
    const sym = proj.symbols.find(s => !s.generic && (s.pins || []).length > 0);
    const pin = sym.pins[0];
    const saved = pin.y;
    pin.y += 23;                       // one PIN_PITCH-ish off the lead
    assert.ok(orphanPinsOf(proj).length > 0,
      `sliding ${sym.kind}:${pin.name} off its own lead in ${id} was NOT caught — the detector `
      + 'is not reading the symbol\'s artwork, and the 403 pins this class found would have '
      + 'stayed invisible');
    pin.y = saved;
    assert.equal(orphanPinsOf(proj).length, 0, 'restored');
  });

  test('MUTATION: a symbol whose art cannot host its pins must fall back to the box', () => {
    // The FIX, proved on the corpus rather than asserted: the seven-segment
    // digit outline has two whiskers at y=0 and the part has eight terminals,
    // so no placement of eight pins can land on it and the projection must
    // choose the labelled box. If it ever chooses the art again, class Q
    // returns — this catches that at the decision instead of at the geometry.
    const { proj, id } = findProjection(
      p => p.symbols.some(s => /^seven_seg/.test(s.kind) && (s.pins || []).length > 2),
      'a seven-segment display with more than two connected terminals');
    console.log(`  seven-segment fallback fixture: ${id}`);
    const sym = proj.symbols.find(s => /^seven_seg/.test(s.kind) && (s.pins || []).length > 2);
    assert.equal(sym.generic, true,
      `${id} draws ${sym.kind} with ${sym.pins.length} pins using its artwork, which reaches `
      + 'only (±30, 0). Every other pin lands in blank space.');
    // And the box really does reach them all.
    assert.equal(orphanPinsOf(proj).length, 0, 'the box must reach every pin it draws');
  });

  test('MUTATION: REINTRODUCING a bad symbol turns class Q red', () => {
    // The other class-Q proof slides a pin off its lead. This one re-creates
    // the DEFECT ITSELF: give a kind artwork that cannot host its terminals,
    // which is what fourteen kinds shipped with, and confirm the drawing goes
    // wrong. A pin-slide proves the detector reads geometry; only this proves
    // the artwork DECISION is what keeps the corpus clean.
    //
    // The bad symbol is the real one: `seven_segment`'s own drawing, two
    // whiskers at (±30, 0), forced back on by overriding the projection's
    // ruling. That is precisely the state `disp-sevenseg` shipped in.
    const { proj, id } = findProjection(
      p => p.symbols.some(s => s.generic && (s.pins || []).length > 3),
      'a symbol the projection ruled cannot host its pins');
    console.log(`  class Q reintroduction fixture: ${id}`);
    assert.equal(orphanPinsOf(proj).length, 0, 'fixture must be clean before mutation');

    const victim = proj.symbols.find(s => s.generic && (s.pins || []).length > 3);
    const savedKind = victim.kind;
    victim.generic = false;
    victim.kind = 'seven_segment';        // art with exactly two lead ends
    const hits = orphanPinsOf(proj);
    assert.ok(hits.length >= victim.pins.length - 2,
      `forcing ${victim.pins.length}-pin ${savedKind} to draw as a two-lead seven-segment left `
      + `only ${hits.length} pin(s) unreached. Every pin but the two at y=0 must land in blank `
      + 'space — if this passes, the projection is no longer choosing the box on the artwork\'s '
      + 'ability to reach the pins, and the 403 comes back.');
    victim.generic = true;
    victim.kind = savedKind;
    assert.equal(orphanPinsOf(proj).length, 0, 'restoring the ruling returns the drawing to clean');
  });

  test('MUTATION: fattening a junction dot onto foreign copper turns class R red', () => {
    const { proj, id } = findProjection(
      p => (p.junctions || []).length > 0 && segmentRefsOf(p).some(v => v.netId !== p.junctions[0].netId
        && Math.abs(v.a.x - v.b.x) < 0.75 && Math.abs(v.a.y - v.b.y) > 10),
      'a drawing with junction dots and another net\'s vertical run');
    console.log(`  class R mutation fixture: ${id}`);
    assert.equal(fatJunctionsOf(proj).length, 0, 'fixture must be clean before mutation');
    // Move one dot to 2px off a foreign conductor: inside the drawn r=2.4 disc
    // and outside the 0.75px contact tolerance, which is exactly the gap
    // between "class F is silent" and "the reader sees a blob on that wire".
    const dot = proj.junctions[0];
    const own = new Set(proj.wires.filter(w => (w.segments || []).some(
      ([a, b]) => Math.abs(a.x - dot.x) < 1 && Math.abs(a.y - dot.y) < 1)).map(w => w.netId));
    // A dot on a TRUNK or a detour-tree pin has no `segments` vertex there;
    // its own net is the one it carries.
    if (dot.netId) own.add(dot.netId);
    // A real vertical run: a trunk whose pins share a row is a zero-length
    // "vertical" that has no side for a dot to sit beside.
    const target = segmentRefsOf(proj).find(v => !own.has(v.netId) && Math.abs(v.a.x - v.b.x) < 0.75
      && Math.abs(v.a.y - v.b.y) > 10);
    assert.ok(target, `${id} has no foreign vertical conductor to move a dot beside`);
    const saved = { x: dot.x, y: dot.y };
    dot.x = target.a.x + 2;
    // Not at a spot where the target's own stub leaves it: a dot ON that
    // stub reads as the target net's own junction, correctly.
    const lo = Math.min(target.a.y, target.b.y), hi = Math.max(target.a.y, target.b.y);
    const clearOfStubs = (y) => !segmentRefsOf(proj).some(v => v !== target && v.netId === target.netId
      && Math.abs(v.a.y - v.b.y) < 0.75 && Math.abs(v.a.y - y) < 3);
    dot.y = [0.5, 0.35, 0.65, 0.2, 0.8].map(f => lo + f * (hi - lo)).find(clearOfStubs) ?? (lo + hi) / 2;
    assert.ok(fatJunctionsOf(proj).length > 0,
      `a junction dot placed 2px from a foreign conductor in ${id} was NOT caught — class F only `
      + 'looks for an exact coincidence, and the dot is drawn three times wider than that');
    dot.x = saved.x; dot.y = saved.y;
    assert.equal(fatJunctionsOf(proj).length, 0, 'restored');
  });

  test('MUTATION: ending a wire on a foreign symbol\'s lead turns class S red', () => {
    const { proj, id } = findProjection(
      p => p.symbols.some(s => (s.pins || []).length > 0) && (p.wires || []).some(w => w.segments),
      'a drawing with symbols and detour-routed copper');
    console.log(`  class S mutation fixture: ${id}`);
    assert.equal(symbolContactOf(proj).length, 0, 'fixture must be clean before mutation');
    // End one net's conductor exactly on ANOTHER symbol's pin-lead — the
    // 74-ammeter shape, re-created on real geometry.
    const wire = proj.wires.find(w => w.segments && w.segments.length);
    const victim = proj.symbols.find(s => (s.pins || []).length &&
      !s.pins.some(p => p.netId === wire.netId));
    assert.ok(victim, `${id} has no symbol foreign to a routed net`);
    const pin = victim.pins[0];
    const seg = wire.segments[wire.segments.length - 1];
    const saved = { x: seg[1].x, y: seg[1].y };
    // 2px inboard of the pin, ON the lead and NOT on the pin, so this proves
    // class S and not class I.
    seg[1].x = pin.x + (pin.side === 'left' ? 2 : -2);
    seg[1].y = pin.y;
    assert.ok(symbolContactOf(proj).length > 0,
      `ending a conductor on ${victim.kind}:${pin.name}'s own lead in ${id} was NOT caught — a `
      + 'symbol\'s strokes never appear in projection.wires, so every class up to P is blind to '
      + 'them, and 7 shipped circuits did exactly this');
    seg[1].x = saved.x; seg[1].y = saved.y;
    assert.equal(symbolContactOf(proj).length, 0, 'restored');
  });

  test('MUTATION: pushing a pin past the page edge turns class U red', () => {
    const { proj, id } = findProjection(p => (p.symbols || []).some(s => (s.pins || []).length),
      'a drawing with any pin at all');
    console.log(`  class U mutation fixture: ${id}`);
    assert.equal(offPageOf(proj).length, 0, 'fixture must be clean before mutation');
    const pin = proj.symbols.find(s => (s.pins || []).length).pins[0];
    const saved = pin.x;
    pin.x = (proj.width || 0) + 40;          // drawn, and off the page
    assert.ok(offPageOf(proj).length > 0,
      `moving a pin 40px past the right edge of ${id} was NOT caught — geometry outside the `
      + 'viewBox is invisible to the reader and to every other class at once');
    pin.x = saved;
    assert.equal(offPageOf(proj).length, 0, 'restored');
  });

  test('MUTATION: a long pin name turns class V red, and text is really being read', () => {
    const { proj, id } = findProjection(p => (p.symbols || []).some(
      s => s.generic && (s.pins || []).some(pin => pin.side === 'left') &&
        (s.pins || []).some(pin => pin.side === 'right')),
      'a labelled box with pins on both sides');
    console.log(`  class V mutation fixture: ${id}`);
    const before = pinNameCollisionsOf(proj).length;
    const sym = proj.symbols.find(s => s.generic &&
      s.pins.some(p => p.side === 'left') && s.pins.some(p => p.side === 'right'));
    const left = sym.pins.find(p => p.side === 'left');
    const right = sym.pins.find(p => p.side === 'right');
    right.y = left.y;                                   // same row, facing each other
    const savedL = left.name, savedR = right.name;
    left.name = 'AVERYLONGPINNAME';
    right.name = 'ANOTHERLONGNAME';
    assert.ok(pinNameCollisionsOf(proj).length > before,
      `two fifteen-character pin names facing each other across a 52px box in ${id} did NOT `
      + 'collide. Then the text boxes are not being computed from the strings at all, and the '
      + 'V ratchet is measuring nothing.');
    left.name = savedL; right.name = savedR;
  });

  test('MUTATION: widening a net label onto foreign copper turns class W red', () => {
    // Lengthen one label's text until its box reaches a foreign conductor.
    // The text box is derived from the STRING, so this proves the class reads
    // the drawn text and not some stored rectangle.
    let caught = false; let victim = null; let saved = null; let proj = null; let id = null;
    for (const cand of projections(p => (p.netLabels || []).length > 0 && (p.wires || []).length > 0)) {
      ({ proj, id } = cand);
      const before = labelTextOnForeignCopperOf(proj).length;
      for (const l of proj.netLabels) {
        victim = l; saved = l.text;
        l.text = saved + 'X'.repeat(60);
        if (labelTextOnForeignCopperOf(proj).length > before) { caught = true; break; }
        l.text = saved; victim = null;
      }
      if (caught) { cand.before = before; var wBefore = before; break; }
    }
    console.log(`  class W mutation fixture: ${id}`);
    const before = wBefore;
    assert.ok(caught,
      `no label in ${id} could be widened onto a foreign conductor, so class W was never `
      + 'exercised and its ratchet means nothing');
    victim.text = saved;
    assert.equal(labelTextOnForeignCopperOf(proj).length, before, 'restored');
  });

  test('MUTATION: relabelling a pin\'s net turns class T red', () => {
    const { proj, loaded, path: fixture } = projectOne('46-port-overcurrent/circuit.json');
    const nets = loaded.resolvedNets || [];
    assert.equal(pinNetDisagreementOf(proj, nets).length, 0,
      `${fixture} must be clean before mutation`);
    const sym = proj.symbols.find(s => (s.pins || []).some(p => p.netId));
    const pin = sym.pins.find(p => p.netId);
    const saved = pin.netId;
    pin.netId = 'not-a-net';
    assert.ok(pinNetDisagreementOf(proj, nets).length > 0,
      'a drawn pin carrying a net the solver does not put that terminal on was NOT caught — '
      + 'then every class that compares one projection netId with another is comparing the '
      + 'projection with itself');
    pin.netId = saved;
    assert.equal(pinNetDisagreementOf(proj, nets).length, 0, 'restored');
  });

  test('MUTATION: removing a junction dot from a real tee turns class G red', () => {
    // Remove dots one at a time: not every dot sits on a T (the two extreme
    // pins of a trunk are corners), so the proof must find one that does.
    let caught = false; let proj = null; let id = null;
    for (const cand of projections(p => p.junctions.length > 0 && crossingsOf(p).sameNetTeeNoDot.length === 0)) {
      ({ proj, id } = cand);
      for (let i = 0; i < proj.junctions.length && !caught; i++) {
        const [dropped] = proj.junctions.splice(i, 1);
        caught = crossingsOf(proj).sameNetTeeNoDot.length > 0;
        proj.junctions.splice(i, 0, dropped);
      }
      if (caught) break;
    }
    console.log(`  class G mutation fixture: ${id}`);
    assert.ok(caught,
      `removing any single junction dot from ${id} left class G silent — a branch with no dot `
      + 'reads as two wires passing over each other, and the detector must say so');
    assert.equal(crossingsOf(proj).sameNetTeeNoDot.length, 0,
      'every dot restored, the drawing is clean again');
  });
});
