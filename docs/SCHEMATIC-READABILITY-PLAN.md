# Schematic readability — plan

Filed 2026-12-18. Companion to `docs/SCHEMATIC-AUDIT.md`.

## Why the audit did not catch this

The audit gates electrical TRUTH: no invented, dropped or merged connection,
sixteen classes, all 0 / 2,098. That is necessary and it is done. But the owner
keeps saying the drawings are bad, and they are, because a truthful drawing can
still be a useless explanation. **No gate measures readability**, so every
layout change so far was judged only by "did truth stay at 0".

Examples, rendered from the Crispwright (formerly brickwright) corpus (`overlay/scratch-gui/examples`):

- `10-motor-speed/circuit.pico` — motor, flyback diode and driver transistor
  are one physical loop, drawn as three islands joined by the label `N04`.
- `74-ammeter/circuit` — **zero copper**. Eight symbols stacked in one column,
  every connection a label (`N01`, `N02`, `N04`, `VCC`, `GND`). It is a parts
  list, not a schematic. It has 5 nets, so it is not the >18-net "dense"
  fallback: every route was blocked by the one-column stack and fell to labels.
- every circuit — the VCC and GND parts sit alone in corners, each connected to
  nothing but its own label; the "ground" is at the top of the sheet.
- generic boxes cut kind names to 9 chars (`char_lcd_`, `arduino_n`); part
  names sit on wires (`pot`, `load1`, `pico1`).

## Measured baseline

`scripts/schematic-readability.mjs` (new) counts nameable defects, so a change
becomes a number. bw-circuit-ui `origin/master` e57ae507, Crispwright examples
at lite-work `origin/main`, 2,902 circuits:

| metric | circuits | total | meaning |
|---|---|---|---|
| islands | 1,471 | 10,688 | non-power symbol with no copper at all, only labels |
| lonePower | 2,642 | 4,641 | VCC/GND symbol whose only connection is its own label |
| brokenPairs | 444 | 4,013 | two-pin net drawn as two labels instead of one wire |
| railLabels | 2,642 | 24,782 | supply/ground drawn as labels instead of power ports |
| autoNames | 1,639 | 26,332 | `N04`-style labels a reader cannot interpret |
| crossings | 1,137 | 5,828 | X crossings between nets |
| textOnCopper | 1,592 | 2,691 | part name or label sitting on a wire |
| truncated | 1,342 | 1,662 | kind name cut to 9 characters |
| gndHigh | 2,186 | 2,186 | ground symbol in the upper half of the sheet |
| **defect-free** | **11 / 2,902** | | |

The detectors were checked against drawings inspected by eye.
`10-motor-speed` reports islands 2 (diode, motor), autoNames 3 (`N04`×3) and
textOnCopper 3, all of which match the image. `74-ammeter` reports islands 6,
which looked wrong against the old checked-in baseline PNG. The cause was the
baseline: the corpus circuit has since gained I²C pull-ups, and a fresh render
showed 6 islands and no copper.

## Root cause: a hypothesis that was wrong, and the actual one

**Disproved:** "VCC/GND rails put every part at BFS rank 1, so the grid is
flat." Excluding the rails from the rank BFS makes it worse: rank-1-dominated
circuits go from 11% to 38%, and mean distinct ranks are ~2 either way
(2,365 circuits with ≥3 non-power parts).

**Actual:** the placement model is wrong for this corpus. The layout is
"rank columns from the sources, rows by barycenter", which suits a signal
chain. Brickwright circuits are mostly **stars**: one MCU, every peripheral one
hop away. A star has two ranks, so everything stacks into one wrapped column
around the MCU. Then routing can't find clear paths and falls back to labels.
Labels are hiding a placement failure, not solving density.

## Oracles

Each one catches what the others cannot. Only O1 is a hard zero gate.

| | oracle | answers | status |
|---|---|---|---|
| O1 | electrical correspondence (audit classes A–S) | is it true? | exists, keep at 0 |
| O2 | readability defect counts (this script) | is it legible? | **new**; ratchet: per-metric totals may only shrink |
| O3 | human-drawn references | does it look like what a person would draw? | to build |
| O4 | pairwise visual judgement | is B better than A? | to build; calibrates O2 |
| O5 | competitor layout (netlistsvg / ELK layered) on the same netlist, scored by O2 | do we at least beat a generic tool? | to build |

**O3 is the key one, and the parts already exist.** `src/importers/kicad-sch.js`
and `ltspice-asc.js` turn a human-drawn schematic into (parts, nets). So:
import a human file → `projectSchematic` on its nets → compare **structural
relations**, not pixels, against the human placement:

- for each pair of directly connected parts, does left/right/above/below agree?
- per net: copper vs label agreement with the human drawing;
- supply drawn as power ports? two-terminal parts in a series chain collinear?
- rotation: vertical between rail and node, as people draw pull-ups and LEDs?

**O4** is rendered A/B pairs (old vs new layout) for the panel below, judged by
the owner, or by an LLM with a fixed rubric checked against the owner on a
sample, and stored as receipts. If O2 says "better" and the judges say
"worse", **the metric is wrong**. This is the same discipline the audit's
second pass applied to its detectors.

## Corpora

| | corpus | size | use |
|---|---|---|---|
| C1 | Crispwright examples (+ sb3-creator) | 2,902 | O1 hard gate, O2 ratchet |
| C2 | **quality panel**: stratified sample with a reviewed golden reference each | ~40 | O3, O4, visual baselines |
| C3 | foreign human-drawn files: KiCad demos, open-hardware `.kicad_sch`, LTspice examples | 100s | O3 at scale |
| C4 | synthetic topologies with a known ideal shape (series chain of N, star of N, divider, bridge, ladder, H-bridge, pull-up bank) | generated | one property test per layout rule |

C2 strata, chosen by topology rather than at random, because the defects
follow topology: two-terminal analog loops; MCU + 1–3 peripherals; MCU + LED or
segment banks; I²C/SPI modules with pull-ups; discrete logic; dense bus
machines (6502/Z80). Goldens are drawn once in KiCad and committed as
`.kicad_sch`. Our importer reads them, so the golden is also an O1 fixture.

**C3 already exists, collected for the simulation oracle.**
[`circuit-oracle-corpora`](https://github.com/CrispStrobe/circuit-oracle-corpora)
(private; payload on the VPS at `/mnt/storage/circuit-oracle-corpora`; sweep
results in the HF dataset `cstr/circuit-oracle-sweep-results`) was built to
compare our engine with ngspice. Those *verdicts* say nothing about
drawings. But several of its *inputs* are human-drawn schematics, which is
exactly what O3 needs:

| source in its index | items | why it matters here |
|---|---|---|
| Si7li LTspice no-augmentation | 8,280 ASC/SPICE pairs | human `.asc` placement plus the netlist; import with `ltspice-asc.js` |
| Si7li LTspice full | 55,790 pairs | includes augmented variants; use only to check robustness, never as goldens |
| reconstructed schematic set | 92 schematics | small and curated: an early O3 panel |
| original `kicad-refs.tgz` | 26 schematics | `.kicad_sch`, via `kicad-sch.js` |
| EAGLE archive | 254 unique | needs an EAGLE importer; licences `NOASSERTION` |

Its rules carry over unchanged: oracle input only; nothing from tier 2/3 is
ever copied into this repo, Crispwright or sb3-creator; measurements run on
the VPS and only counts and verdicts come back. One caveat: those corpora are
mostly analog and SPICE-flavoured, unlike our MCU-star circuits. So they test
signal-chain layout (O3 for strata 1 and 5), and C2 goldens still have to
cover the MCU strata.

**Licensing for C3.** LTspice examples are Analog Devices copyright: fetch
them locally for measurement, never commit them. KiCad demos and
open-hardware designs vary (GPL, CC-BY-SA, CERN-OHL): commit only CC0/CC-BY or
self-drawn files, fetch the rest at test time with a pinned sha (the way the
sb3 corpus is already pinned).

## Fix, staged so each stage is measured

Each stage must keep O1 at 0, move named O2 metrics down, and win O4 on the panel.

1. **Power ports** — draw a local GND/VCC symbol at every rail pin and stop
   drawing the standalone vcc/gnd parts with label stubs. Targets railLabels,
   lonePower and gndHigh, about 31k of the counts. This is the conventional
   way to draw supplies, and the cheapest large win.
2. **Names that mean something** — derive net names from pins (`SDA`, `A0`,
   `D3`, `OUT`) and use `N04` only as a last resort. Show the full kind name
   under the part name instead of a cut caption. Place text with collision
   avoidance. Targets autoNames, truncated and textOnCopper.
3. **Copper before labels (3a, done) and motif recognition (3b)** — 3a:
   short pairs in dense sheets and collided nets become detours instead of
   labels (see the Ledger). 3b: series chains (nets of exactly two pins between
   two-terminal parts) become one straight string. Templates for LED+R,
   pull-up, divider, flyback diode across a load, and decoupling caps. Targets
   brokenPairs and islands.
4. **Placement by topology (done for hubs; see Ledger)** — hub-and-spoke for MCU-centric circuits: each
   peripheral string sits on the side and in the order of the MCU pin it
   connects to, which removes most crossings by construction. Layered
   left-to-right for signal chains with no hub. Supply at the top, ground at
   the bottom, and two-terminal parts rotated vertically between rail and
   node. Targets islands and crossings.
5. **Routing last** — once placement is sane, orthogonal routing is the easy
   part. Labels become a deliberate choice for real buses (`D0..D7` from pin
   names), not a fallback.

## Ledger

Each stage records its measured effect at the pinned corpus (sb3-creator
`de3c53c8`, 2,547 circuits), with the SAME scorer run on the tree before and
after. A rise is allowed only when it is written down here with its cause.

### Stage 1, power ports

| metric | before | after | |
|---|---|---|---|
| defect-free drawings | 11 | **254** | |
| railLabels | 19,983 | 364 | the rest are labels on battery nets, which are not ports |
| lonePower | 4,011 | 127 | the rest are batteries whose connections are all labels |
| gndHigh | 1,862 | 0 | the ground glyph always points down |
| crossings | 5,237 | 4,012 | |
| textOnCopper | 2,232 | 1,962 | |
| islands | 6,727 | 6,714 | |
| **brokenPairs** | 3,004 | **3,244** | **+240, a trade** |
| **autoNames** | 17,472 | **17,538** | **+66, a trade** |

The two rises have one cause. Taking the VCC/GND symbols out of the rank
grid re-packs its columns, and the grid router (unchanged) then collides
differently: a few hundred two-pin nets that used to route now fall back to
`N0x` labels. Example: `disp-sevenseg/circuit.pico`, 3 more labelled pairs.
Stage 4 replaces this placement. Not fixed here, because a local nudge
would only move the churn somewhere else.

**Truth (O1) stayed at 0.** Two contract changes went with it, both
mutation-proved:
- class D: a `vcc`/`gnd` part counts as drawn when a port of its OWN kind sits
  on its net. Drawing ground with a supply glyph turns D red: 2,427 hits.
- correspondence: the same rule on the drawing side. The same mutation gives
  2,402 red circuits.

**New ink the audit could not see.** A port glyph is drawn ink, and no
detector read it. The audit's class P now treats any foreign conductor
meeting a glyph, crossings included, as contact. Its first run found **137
real hits in 65 circuits**: routes committed before the port reserved its
box. Placing ports before any routing brings that to 0. While fixing it,
`labelPin`'s fallback was found to keep a leader that touched copper
(classes P and W, 1 + 2 cases exposed by the moved symbols). It now gives up
text clearance before leader clearance, and leader clearance never.

Two mutation proofs in `schematic-geometry-corpus` (W, G) used the first
matching corpus circuit as their fixture, and that circuit lost its material
when the GND trunk became ports. They now walk the corpus until a circuit has
the material. A used-up example is not a weak detector, but it fails like one.

### Stage 2, names that mean something

| metric | stage 1 | stage 2 | |
|---|---|---|---|
| defect-free drawings | 254 | **831** | |
| autoNames | 17,538 | 3,372 | the rest are nets with only lead names (`a`, `anode`) |
| textOnCopper | 1,962 | 31 | |
| truncated | 1,306 | 0 | |
| crossings | 4,012 | 4,001 | |
| **textOnText** | 0 | **13** | **a trade**: 10 of them in `pc114-alu-flags` |
| **islands** | 6,714 | **6,721** | **+7, a trade** |
| **brokenPairs** | 3,244 | **3,246** | **+2, a trade** |

What changed:
- **Net names from pins.** Protocol/function names (`SDA`, `CLK`, `Q3`)
  first, then port names (`D13`, `P1.0`), then single letters. Lead names
  (`a`, `anode`, `collector`) are never used. A name two nets would share is
  qualified by its part (`xor_hi.2Y`), not suffixed into what looks like a
  different pin (`2Y2`).
- **Net labels avoid other labels' text and symbols' own text.** Longer names
  first produced 122 text-on-text overlaps. Checking text against text brings
  that to 13, all in dense label sheets with columns 150 px apart.
- **Routes do not avoid part names.** Tried and reverted: it cost 773 islands
  and 743 broken pairs, losing wires to save words. Instead, part names move
  **after** routing to the first clear spot (above, sideways, below, beside),
  carried as `symbol.labelAt` and drawn by both renderers.
- **Full kind captions.** Shrunk to fit the box, wrapped once below 4.5 px,
  never cut (`kindCaption`, shared by both renderers). The scorer checks the
  width independently instead of trusting the helper.

The rises: longer label texts reserve bigger boxes, so a few later routes
fall back to labels (islands, brokenPairs). Qualified names in dense sheets
are long enough to meet across a column gap (textOnText). Both live in the
grid placement that stage 4 replaces. Truth (O1) unchanged: every class 0,
Q2 at its ratchet.

### Stage 3a, copper before labels

Measured first: the 151 circuits that switch to all-label routing (more than
18 nets; median only 18 parts) held **77% of brokenPairs and half the
islands**. And in the other 2,396 circuits, 2,460 nets became labels because
one straight trunk hit a body. Both are routing, not placement, so this went
ahead of the motif templates (now 3b).

| metric | stage 2 | stage 3a | |
|---|---|---|---|
| defect-free drawings | 831 | **1,014** | |
| islands | 6,721 | 4,654 | |
| brokenPairs | 3,246 | 2,736 | |
| autoNames | 3,372 | 2,165 | fewer nets drawn as labels at all |
| railLabels | 364 | 243 | |
| lonePower | 127 | 93 | |
| crossings | 4,001 | 3,958 | |
| textOnCopper | 31 | 2 | |
| leaderEndNear (new) | 131 | 30 | |
| **textOnText** | 13 | **14** | **+1, a trade**: a label pushed one tier down by a reserved slot |

What changed:
- **Dense sheets keep short pairs as wires.** A two-pin net whose pins are
  within 300 px is routed as a detour before any label is placed, and only if
  the detour crosses nothing. Allowing crossings added 366 of them for 800
  fewer broken pairs; refusing them keeps the pairs that read well.
- **A collided net becomes a detour tree, not labels.** Up to 6 pins, joined
  nearest-first by detours that cross nothing and meet their own tree only at
  a pin (which gets a junction dot). All or nothing, so class K holds.
- **Collided nets go last.** Every clean trunk is on the sheet first, so a
  detour sees it and pays for crossing it. A crossing costs 400 px of extra
  length (60 and 150 measured worse on every count).
- **Labels of collided nets go after all copper**, and search further
  (nudges ±27, leaders to 52 px) before they give anything up. Without the
  longer search five 555 sheets put `THRESHOLD` on a trunk (class W).
- **Leader ends stay clear.** A wire passing 2 px beyond a label leader's free
  end reads as that leader continuing into it (`76-multimeter`: `dp`'s detour
  past `COM0`). The scorer had no metric for it, so `leaderEndNear` is new:
  131 on the stage-2 tree, **286** with the new detours before this rule, 30
  after. Detours keep 6 px from foreign leader ends; labels avoid ending
  beside foreign copper, giving that up first in their fallback tiers.
- **Reserved label slots.** In a dense sheet, pins of nets that will surely
  be labelled keep their default leader-and-text slot free of other nets'
  detours. Without it `COM0` was pushed onto `COM1`.

Truth (O1) unchanged: every class 0, Q2 at its ratchet. The panel goldens
still pass 12/12. Placement is untouched, which is why the remaining
drawings still show long loops (`disp-sevenseg`: seven resistors stacked in
one column): that is stage 4.

### Stage 4, placement around a hub

| metric | stage 3a | stage 4 | |
|---|---|---|---|
| defect-free drawings | 1,014 | **1,793** | of 2,547 |
| crossings | 3,958 | 461 | |
| islands | 4,654 | 1,644 | |
| brokenPairs | 2,736 | 1,136 | |
| autoNames | 2,165 | 1,033 | |
| railLabels | 243 | 240 | |
| lonePower | 93 | 86 | |
| leaderEndNear | 30 | 29 | |
| textOnText | 14 | 7 | |
| textOnCopper | 2 | 2 | |

No metric rose. What changed:
- **Hub and spokes.** The most-connected part sits in the middle. Every
  other part reached from it is placed by BFS depth: depth 1 beside the hub
  pin it connects to, at that pin's height; deeper parts one column further
  out, in line with their parent. Parts the hub does not reach keep the rank
  grid's order in columns to the right. Thresholds measured at 6/3, 4/2,
  4/1, 3/1 and 2/1 (pins/neighbours); every step down improved the corpus
  (defect-free 1,236 → 1,801), so the rank grid is now only the fallback.
- **Non-polar two-terminal parts turn** (resistor, capacitor, inductor,
  fuse, switch, button, crystal, ldr, ntc) so the lead facing the hub points
  at it. A resistor fan into an MCU no longer loops round itself. Polar parts
  never turn: an LED drawn backwards would be false. The symbol carries
  `flipped`; `golden-check` reads it as a 180° turn.
- **Slot order inside a gap** is chosen from nine orders by counting
  stub-over-trunk crossings (crossings 1,832 → 1,212 at the time). It applies
  to every sheet, hub or not.
- **Dense hub sheets keep clean copper.** A dense sheet (more than 18 nets)
  placed around a hub no longer labels every net. A trunk or detour is kept
  only if it crosses nothing; anything else is labelled. Islands 3,247 →
  2,195 for no added crossings.
- **Sources keep the textbook convention.** When the hub is a source (a
  battery loop), the source wins ties and everything goes to its right.
  Measured cost against no source rule: 8 fewer defect-free drawings, 14
  more crossings. Kept, because the measure cannot see the convention and a
  reader can; the projection test asserts it.
- **Tried and dropped: one side per sub-circuit.** Putting a whole
  sub-circuit on the side with more of its hub pins (a display behind seven
  resistors) cost 63 crossings and 6 text overlaps. The real fix is to
  reorder the hub's own pins, which moves pin geometry that the goldens pin,
  so that is left for a separate step.

Truth (O1) unchanged: every class 0, Q2 at its ratchet. Goldens 12/12. The
readability ratchet test was not registered in any npm script, so CI never
ran it; `test-registration` caught that and it is now in `npm test`.

### Stage 4b, a scorer correction and two placement fixes

**Scorer correction first, measured on the unchanged stage-4 tree.** An
island was "a symbol whose every connection is a label", and power ports
counted as labels. So a lone MCU whose only joined pins were `gnd` and
`gnd2` (both ports) scored as an island: a port IS the conventional
connection. Pins on port nets no longer count. On the stage-4 tree: islands
1,644 → 1,549, lonePower 86 → 59, defect-free 1,793 → 1,843. Nothing in
the drawing changed; the ratchet moved because the ruler did.

Then, with the corrected scorer:

| metric | stage 4 (corrected scorer) | stage 4b | |
|---|---|---|---|
| defect-free drawings | 1,843 | **1,970** | |
| islands | 1,549 | 1,131 | |
| brokenPairs | 1,136 | 1,126 | |
| autoNames | 1,033 | 1,022 | |
| **crossings** | 461 | **514** | **+53, a trade** |
| **leaderEndNear** | 29 | **31** | **+2, a trade** |
| **textOnText** | 7 | **8** | **+1, a trade** |

- **The turned lead is the one on the SIGNAL net.** An LDR from VCC to
  `PB2` meets the hub on both leads (its `vcc` too), and the first match
  turned the VCC lead toward the hub. The PB2 net then could not be routed
  and became labels (`arduino-05-switch-case`, all three parts islands).
- **Hub tie-break by declared terminals.** An I2C display and an Arduino
  wired to the same four nets tied, and `LCD` sorted before `uno1`. The
  part declaring more terminals now wins.

The trades have one cause: about 400 more parts are now joined by copper
instead of labels, and a few of those wires cross. The largest single rise
is 3 (`lab-counter-timer`). Polar parts still cannot turn, so an
active-low LED (cathode to the MCU) still loops round itself; mirroring a
polar symbol needs all three renderers, a separate step.

The class N mutation proof chose its fixture as the first corpus circuit
with two nets running vertically over a shared span. After hub placement
the segment it moved there was a trunk, whose ref is synthesised, so the
mutation moved nothing. It now picks a stored segment.

### Stage 4c, polar parts turn too, and a polarity class

| metric | stage 4b | stage 4c | |
|---|---|---|---|
| defect-free drawings | 1,970 | **2,027** | |
| islands | 1,131 | 1,007 | |
| brokenPairs | 1,126 | 1,051 | |
| autoNames | 1,022 | 819 | |
| railLabels | 240 | 212 | |
| crossings | 514 | 426 | |
| lonePower | 59 | 50 | |
| leaderEndNear | 31 | 18 | |
| textOnCopper | 2 | 1 | |
| bends | 19,830 | 15,705 | (reported only) |
| **textOnText** | 8 | **10** | **+2, a trade** |

LEDs, diodes, zeners, electrolytics, buzzers, piezos and motors may now turn
end for end like resistors. A polar one is drawn **mirrored**: the symbol
carries `flipped`, and `placedShape(sym)` (schematic-symbols.js) mirrors its
paths, circles, text positions and anchors about x = 0. Both renderers draw
through it; circuitikz needs nothing, it already draws `to[led]` from
`pins[0]` (the anode) to `pins[1]`. An active-low LED (cathode to the MCU)
is now one straight run instead of a loop.

**New truth class Y: a polar part drawn backwards.** Turning a polar part
made a defect possible that no class could see: an anode pin on the bar end
is on copper (Q), on the right net (T), and every wire still meets it.
Y reads the positive end from the symbol table as written and applies
`flipped` itself; the audit mirrors strokes with its own code, not the fix's
`mirrorShape`. Corpus: 0. Mutation: a turned LED that loses its flag is red.
Unit tests: every table path mirrors back to itself, the mirrored LED's bar
moves to the other lead, and both renderers call `placedShape`.

Two mutation proofs lost their material to the new layout and now search
for it: class R needed another net's real vertical run (the first fixture's
"vertical" was a zero-length trunk, two pins on one row) and the dot's own
net taken from the junction, not from `segments`.

### Stage 4d, the hub's pins face their parts

| metric | stage 4c | stage 4d | |
|---|---|---|---|
| defect-free drawings | 2,027 | **2,081** | |
| islands | 1,007 | 991 | |
| brokenPairs | 1,051 | 1,002 | |
| autoNames | 819 | 731 | |
| railLabels | 212 | 201 | |
| crossings | 426 | 409 | |
| lonePower | 50 | 47 | |
| leaderEndNear | 18 | 9 | |
| **textOnCopper** | 1 | **5** | **+4, a trade** |
| **textOnText** | 10 | **19** | **+9, a trade**: 12 of them in `60-retro-console` and `61-console-pong` |

- **Pin sides chosen for the hub** (generic box only, never a source). The
  hub's signal pins are grouped by the sub-circuit they lead to (parts joined
  by signal nets, not through the hub); groups go largest first onto the
  emptier side, in terminal order within a side. Supply pins go to the top
  (VCC, and a battery's +) or the bottom (GND, a battery's −) of the emptier
  side, where the port glyph points away from the box. Measured first without
  the battery rule: rail labels rose 212 → 233 because a battery's + pin was
  grouped as a signal; with it, 201.
- **Facing pin names that cannot share a row** (more than 16 characters at
  the smallest pin-name size, 555 `threshold` + `discharge`) move the right
  one down a row. The first run put that pair face to face (class V, 1).
- **Labels search further** (nudges to ±45, leaders to 74 px). Three labels
  fell through to a body (class X) in dense chip sheets without it.
- **Label text keeps 1.5 px from foreign copper**, not 0.75: a label 0.3 px
  from a bus trunk (`pc118`) reads as on it.

The trades: two console sheets put a column of long labels (`dis2.COL5`) on
the MCU's left face, opposite the displays' own labels, in a 90 px gap that
cannot hold both. The goldens draw their own `pinLayout`, so they still pass
unchanged (12/12) and did not need redrawing. The L, M mutation fixtures now
only use stored segments.

### Stage 4e, fewer nets drawn as labels

| metric | stage 4d | stage 4e | |
|---|---|---|---|
| defect-free drawings | 2,081 | **2,117** | |
| islands | 991 | 748 | |
| brokenPairs | 1,002 | 820 | |
| autoNames | 731 | 616 | |
| railLabels | 201 | 172 | |
| lonePower | 47 | 39 | |
| textOnCopper | 5 | 4 | |
| textOnText | 19 | 17 | |
| **crossings** | 409 | **547** | **+138, a trade**: labels became wires that cross one other wire |
| **leaderEndNear** | 9 | **12** | **+3, a trade** |

Three changes, each measured alone (defect-free / islands / crossings):
- **A detour tree may cross one wire** (it crossed none before): 2,107 /
  803 / 492. Two crossings: same defect-free, text-on-text 19 → 31, so 1.
- **In a dense hub sheet a blocked two-pin net may cross one wire**: 2,124
  / 753 / 584. Allowing trunks there one crossing as well gained 50 islands
  for 78 crossings and a label over a body (class X), so trunks stay clean.
- **A part goes to the free spot nearest its target height**, above or below,
  not only under the last part in its column. In `pc109` every
  `led_addrN` / `rlaN` and `led_tN` / `rltN` pair now sits side by side and
  is drawn as one wire; before, the resistors were stacked a screen below
  and joined by labels. 2,117 / 748 / 547: crossings and every label count
  fall, autoNames rises 25 and defect-free falls 7 against the step before.

The judgement behind the crossing trade: a net drawn as copper with one
crossing is read by following a line; the same net as labels must be read
by matching text across the sheet. Both count as defects here, one each for
a crossing and one or more for labels, so the totals cannot settle it alone.

### Stage 4f, label text measured with descenders; every box faces its partners

| metric | stage 4e | stage 4f |
|---|---|---|
| defect-free drawings | 2,117 | **2,153** |
| islands | 748 | 561 |
| brokenPairs | 820 | 622 |
| autoNames | 616 | 607 |
| textOnText | 17 | **0** |
| leaderEndNear | 12 | 21 (+9, a trade) |
| crossings | 547 | 558 (+11, a trade) |
| textOnCopper | 4 | 5 (+1, a trade) |

- **Label boxes include descenders.** The projection measured net-label
  text from cap height to baseline; the scorer (and the screen) from
  0.75 em above to 0.2 em below. Labels 0.5 px apart by the first box
  touched on screen: all 17 text-on-text overlaps were this. A planned
  second pass that widens crowded gaps was built, measured and dropped:
  with true boxes it never fired.
- **Every generic box faces its partners**, not just the hub. After
  placement each pin goes to the side whose column holds its partners,
  each side sorted by the partners' heights, supply pins neutral (drawn as
  ports, so their rail's other ends say nothing) and placed top (VCC) or
  bottom (GND). A side holds at most its old count, so the box keeps its
  height and nothing around it moves. First run counted supply pins'
  partners: a DS3231's VCC and GND took the MCU-facing side and pushed SDA
  and SCL away (20 drawings lost their clean state); with supply neutral,
  1 drawing is worse and 37 better. Gains by sheet size were positive in
  every band.
- **Labels search further before covering a body** (nudges to ±72, leaders
  to 104 px, only before the last tier): pc114's XOR outputs now all face
  one gap and two labels fell onto a box (class X) without it.

### Stage 4g, a box beside the hub runs in the hub's pin order

| metric | stage 4f | stage 4g |
|---|---|---|
| defect-free drawings | 2,153 | **2,165** |
| brokenPairs | 622 | 554 |
| crossings | 558 | 468 |
| leaderEndNear | 21 | 14 |
| islands | 561 | 560 |

- **Partner height is the hub's pin row**, not the hub's centre, when the
  partner is the hub. Every pin of a box wired to an MCU sat at the same
  partner height before, so the side kept terminal order; now it follows
  the MCU's rows. 12 drawings became clean, none got worse.

Measured and dropped (kept here so they are not tried again blind):
- **Placing a part above the hub's top row.** An I2C pull-up pair below a
  two-wire bus always crosses once; above the bus, the SDA pull-up would
  not. Allowing any part above: defect-free 2,153 → 1,983. Only to dodge a
  hub-row crossing, at 60 or 300 px of cost: 2,047 or 2,117. The crossing
  cost alone, without going above: 2,152, nothing gained. The I2C sheets
  (`49-lcd-hello`, `55-oled-hello`, `i2c-scanner`, `eeprom-start-counter`,
  `disp-lcd`, `disp-mono-lcd`, `disp-oled`) keep their one crossing; they are 76 of the 125 drawings whose
  only defect is crossings.
- **Shifting a box so its pins share the hub's rows.** It fired almost
  nowhere (no free room in the column) and added 5 crossings.

### Stage 4h, transistors on the hub's left are drawn mirrored

| metric | stage 4g | stage 4h |
|---|---|---|
| defect-free drawings | 2,165 | **2,185** |
| islands | 560 | 505 |
| autoNames | 607 | 501 |
| crossings | 468 | 480 (+12, a trade) |

A part with fixed lead positions (transistor: base left; collector and
emitter right) on the hub's left side is mirrored when the lead toward its
parent is on the far side, as two-lead parts already were. The base then
faces the hub, and the motor and diode on the collector sit beyond it, wired
(`arduino-sk-p10-zoetrope`). The art is mirrored by `placedShape`, as for
LEDs; the emitter arrow keeps its direction relative to the base.

Also tried on the hub's right side, by whichever lead meets the parent:
same 2,185, but crossings 494, and half of one column of transistors
turned (`lab-transistor-two-diodes`, 1 → 9 crossings). Left side only.

### Stage 4i, a box may put every pin on the side it faces

| metric | stage 4h | stage 4i |
|---|---|---|
| defect-free drawings | 2,185 | **2,217** |
| brokenPairs | 554 | 438 |
| crossings | 480 | 464 |

A side held at most half a box's pins, so its height never changed. When
no other part in the box's column is in the way, it may now hold all of
them. `blinkenrocket-pendant`'s 8×8 matrix, every pin wired to the MCU on
its right, put its rows on the far side as six labels (`D30`–`D35`); now
all sixteen pins run to the MCU as one crossing-free staircase. 32 drawings
became clean, none got worse, and the largest sheet did not grow.

## Gate policy

- O1 stays a hard 0 (unchanged).
- O2: `docs/schematic-readability-ratchet.json` holds per-metric totals and
  `test/schematic-readability-ratchet.test.js` fails if any of them rises.
  Lowering a total is part of the PR that earns it. A rise needs a Ledger
  entry giving its cause, in the same PR.
- Panel goldens (C2) are reviewed as PNGs before any baseline update, with the
  O4 receipt linked from the PR.
- cw-circuit-ui (formerly bw-circuit-ui) and Crispwright both carry baselines; a stage that moves the
  drawing regenerates both, reviewed once.

## Reproduce

```
EXAMPLES_DIR=<lite-work>/overlay/scratch-gui/examples \
  node scripts/schematic-readability.mjs --out readability.jsonl --top 15
```
