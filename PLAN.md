# bw-circuit-ui — plan

## Breadboard computers and experiment controls

The [editor roadmap](docs/BREADBOARD-ROADMAP.md) defines UI-01 through UI-20.
Start with DIP-16 seating and the missing stack lessons, then expose the
decoded map used by the W65C02 and Z80 builds. Each step needs an edited
circuit, a visible result and a wiring fault with recovery. Preserve the
instrument campaign and its independent measurements.

## What this is

The circuit designer panel for Brickwright: drag parts onto a board, wire them,
turn a potentiometer and watch an LED dim, probe nodes with a virtual multimeter.

**UI only.** Every electrical value comes from `bw-board` (sibling repo, boundary B).
No fabricated numbers, no placeholders that survive past the commit they appear in.

**Current campaign: [five ordered circuit/instrument tasks](docs/CIRCUIT-INSTRUMENT-NEXT.md).**
The LM741 precision CLI audit and landing are complete. Next: coordinated Lite
adoption, current-pinned stratified regressions, cause-level repairs, and a bounded
instrument-realism closure, then a user review. `ROADMAP.md` retains the detailed
engineering backlog; its older scopes are not a fresh list of unimplemented work.

The current real-parts campaign is `ROADMAP.md` X1.7. It ranks candidates from
all 8,280 fixed LTspice rows and requires each promoted name to arrive as one
engine + physical face + exact importer + package-honest UI slice. OP07, OP27,
ADP151, LT1006, LT1014, ADTL082, OP747, LT1007, AD711, LT1678, AD8541,
AD8602 and ADA4522-1 are complete. LT1014 is a genuine shared-rail
four-channel package rather than four aliased single amplifiers; its official
five-terminal source symbols remain package-neutral LT1013 macro-model
substitutions. ADTL082 similarly separates the real shared-rail dual SOIC-8
from the official package-neutral five-terminal channel and retains its
`ADI.lib` substitution blocker. OP747 adds the same honest separation for an
unusually pinned shared-rail quad SOIC-14; its nine-row fixed-corpus replay is
structural reach only because the official channel still delegates to `ADI.lib`.
LT1007 adds a truthful N8 PDIP face and a bounded precision-amplifier card, while
the official five-terminal LTspice symbols remain package-neutral channels and
retain their `LTC.lib` / `LT1007` substitution blocker. AD711 adds a truthful
J-grade N-8 PDIP face and a bounded asymmetric JFET-input amplifier card. Its
official five-terminal LTspice symbol is package-neutral and actually delegates
to AD712 in `ADI1.lib`, so that substitution remains an explicit blocker. LT1678 adds a truthful
production SOIC-8 dual and a separate five-terminal logical channel; the latter retains the official
`LTC2.lib` / `LT1678` substitution blocker. AD8541 adds the production R-8
SOIC face and bounded rail-to-rail single-amplifier card while keeping its
five-terminal source identity package-neutral and blocked on `AD8541.lib`.
AD8602 adds a truthful production R-8 dual SOIC and bounded shared-rail engine
card. Its official five-terminal symbol identifies neither channel nor package,
so it remains a separate logical channel blocked on `AD8602.lib` and cannot be
bound to the whole dual. ADA4522-1 adds a production R-8 SOIC face and a
bounded high-voltage zero-drift amplifier card. Its official five-pin source
symbol remains package-neutral, blocked on `ADA4522-1.sub`, and can acquire the
R-8 face only through an explicit `ADA4522-1ARZ` selection; RM-8 stays distinct.
Every later choice is re-ranked after the preceding exact
fixed-corpus replay. Generic op-amp/switch/behavioral-source
symbols stay a separate abstraction lane and never receive fake purchasable faces.
The first such abstraction is now bounded: official LTspice UniversalOpamp2 Level 2
maps its deterministic parameters to a package-neutral native model, while nonzero
noise and unresolved/unknown attributes refuse by name. The first ROADMAP X2.7
instrument slice now gives the scope an explicit shared reference plus ideal/debug,
10x and 1x electrical probes; finite presets load the simulated circuit rather than
decorating the trace. Precision batch/finite CLI capture has separate bounded
passive, ADP7118 startup and explicit LM741 linear-pole domains. Current task 5
audits the actual instrument surface before selecting a bounded realism repair;
the remaining front-end, ADC and triggered-burst backlog is detailed in X2.7.
The official OP07 symbol actually netlists LT1001, the official OP27 symbol
delegates to `OP27` in `ADI.lib`, every accepted ADP151 fixed-output symbol
delegates to the proprietary `ADP151-x.x.sub`, and LT1006 delegates to
`LT1006` in `LTC.lib`; all retain named
source-model-substitution blockers instead of becoming false numerical passes.

### Physical SMD use: PCB land patterns and breadboard carriers

Bare SOIC and TSOT packages never snap into 0.1-inch breadboard holes. The
physical part may instead carry an explicit persisted `carrier` assembly:
SOIC-8→DIP-8, SOIC-14→DIP-14, or TSOT-5→a five-pin 0.1-inch breakout. The
carrier preserves physical pin order one-to-one, contributes its own BOM row,
renders as a PCB beneath the package, and supplies the breadboard footprint;
removing it unseats the part. Package-neutral imported channels cannot acquire
a carrier because their source does not establish a package.

An imported package-neutral single-channel device can become a physical part
only through the explicit reviewed-order-code action described in ROADMAP X1.8.
That user choice is stored separately from the source identity, expands only
the chosen package's real terminals, and reaches the BOM and fabrication
placement data. Five schematic pins, a family name, or a compatible carrier
never constitute package or procurement authority; multi-channel symbols and
unreviewed variants continue to fail closed.

For fabricated boards the bare packages use native SMD land patterns. The PCB
projection, renderer, DRC and KiCad/EasyEDA/Gerber exporters therefore handle
the same promoted parts without introducing an adapter. Initial families are
SOIC-8 (`lt1006`, `adtl082`, `adp7118`, `lt1763`), SOIC-14 (`op747`) and
TSOT-5 (`adp151`). Follow-on usability work is the manufacturing loop in
`ROADMAP.md` X1.8, not new solver physics.

## Architecture

```
┌──────────────────────────────────────────────────┐
│  circuit-designer (React 18, function components) │
│                                                    │
│  ┌─────────────┐  ┌────────────┐  ┌────────────┐ │
│  │ BoardCanvas  │  │ PartPalette│  │ Multimeter │ │
│  │ (SVG)        │  │            │  │            │ │
│  └──────┬───────┘  └────────────┘  └────────────┘ │
│         │                                          │
│  ┌──────┴───────┐                                  │
│  │ circuit-model│  (netlist ↔ layout mapping)      │
│  └──────┬───────┘                                  │
│         │ boundary B                               │
│  ┌──────┴───────┐                                  │
│  │  bw-board    │  (imported directly, ESM)        │
│  │  BoardImpl   │                                  │
│  └──────────────┘                                  │
└──────────────────────────────────────────────────┘
```

## Part visuals: wokwi-elements

**Decision:** use `wokwi/wokwi-elements` (MIT) for component visuals.

- Provides LED, resistor, potentiometer, buzzer, 7-segment, pushbutton — exactly what
  we need.
- Tree-shakeable via per-element ESM imports. ~30–40 KB gzipped for our subset + Lit.
- React 18 passes props as string attributes; Lit elements read JS properties. Use
  `@lit/react` (MIT, ~1 KB) to wrap each element cleanly.
- If too heavy for the final brickwright-lite bundle, individual elements can be replaced
  with hand-drawn SVGs — the wrapper layer makes that a local swap.

## Phases (in order — each committed before the next starts)

### Phase 1: dev harness + static render ✓
- `npm init`, install wokwi-elements + @lit/react + react 18 + a dev bundler (vite)
- Hand-written netlist (the active-low LED circuit from bw-board's tests)
- Render parts on an SVG canvas with wokwi-elements, draw wires between terminals
- No interaction, no engine — just a picture
- **Commit checkpoint**

### Phase 2: wire to real Board ✓
- Import `BoardImpl` from `../bw-board/src/index.js` (relative path, no npm publish)
- Drive with the scripted-MCU fixture (same trace as bw-board's led-active-low test)
- LED brightness on screen comes from `board.ledBrightness()` — not invented
- Node voltages shown as labels, updated from `board.nodeVoltage()`
- **Commit checkpoint**

### Phase 3: interaction ✓
- Drag parts from palette onto canvas
- Draw wires by clicking terminals
- Delete parts/wires
- Turn potentiometer → `board.setControl()`
- Press button → `board.setControl()`
- LED brightness rendered from engine (opacity/glow keyed to 0…1 value)
- Buzzer tone → Web Audio oscillator from `board.buzzerTone()`
- **Commit checkpoint**

### Phase 4: inferNetlist (boundary C) ✓
- Import `inferNetlist` from bw-board
- Board starts populated from `project.stc.pins`
- Reverse warnings shown in UI as teaching ("pin P1.2 is driven but nothing is wired to it")
- User can redraw/override the inferred circuit
- **Commit checkpoint**

### Phase 5: multimeter ✓
- Two probes, placed on nodes
- V / A / Ω modes
- Resistance returns `'requires-power-off'` on a live board → UI prompts user to
  switch power off (not an error toast — the meter is behaving correctly)
- **Commit checkpoint**

## Dev harness

Vite dev server + a single `index.html`. No test framework beyond `node --test` for
logic modules. The iteration loop must stay under 2 seconds hot-reload.

## Dependencies (all permissive)

| Package | Licence | Why |
|---|---|---|
| react, react-dom | MIT | target runtime |
| @anthropic-ai/sdk | — | NOT used |
| wokwi-elements | MIT | part visuals |
| @lit/react | BSD-3-Clause | React 18 ↔ web-component bridge |
| lit | BSD-3-Clause | wokwi-elements runtime dependency |
| vite | MIT | dev bundler only |
| @vitejs/plugin-react | MIT | JSX transform |

bw-board is imported by path, not installed — it is dependency-free ESM.

## What I will NOT do

- Fabricate any electrical value
- Edit anything outside this repo's working directory
- Create a GitHub repo (will ask)
- Add AI attribution to commits

---

## Schematic audit — open items (2026-08-23)

*Re-verified at bw-circuit-ui `0a3ec00e…`, bw-board `a7338cdcdd5d54122bdc5be44c02908bdb6a4fd6`,
sb3-creator `3c4973b08034a25f1e1e7edda64e600282459804` (2,098 circuit files).
All eleven classes still measure as `docs/SCHEMATIC-AUDIT.md` records; the
corpus lost nine files upstream, none of them among the ten worst.*

The end-to-end audit is in `docs/SCHEMATIC-AUDIT.md`. Class I (a conductor
drawn through a pin on another net, 799 of 2,107 circuits) is FIXED here. Three
things it turned up are NOT fixed here, each with what blocks it:

**1. `pico01-blink` ships an unwired circuit.** `circuit.json` has three parts
and zero wires; `circuit-flat.json` has two and zero. The schematic draws two
symbols and no connections, which is the honest rendering of an empty netlist —
the defect is upstream in the corpus, not in the viewer. **Blocked on
sb3-creator**: authoring the wiring is a content decision (which Pico pin, which
resistor), not a mechanical repair, and inventing it would be fabricating a
circuit. Recorded in `KNOWN_UNCONNECTED_PINS` so it cannot grow quietly.

**2. `eater6502-full-build` seats `kbd` d0/d1 and `bargraph` a0/k0 on empty
breadboard columns.** Six dangling pins across two variants. Same disposition:
the drawing is faithful, the circuit is incomplete. **Blocked on sb3-creator**
for the same reason — someone has to decide where those data lines go.

**3. brickwright-lite's vendored copy is behind.** Lite renders its schematic
baselines from `overlay/scratch-gui/src/lib/bw-circuit-ui/`, a vendored copy of
this repo, and holds four reviewed SVGs in `docs/schematic-baselines/`. Its
copy still has the pre-fix router, so its four baselines still show conductors
running through foreign pins. **Blocked on a vendor sync** from this repo at the
sha carrying the fix; the four baselines must then be re-rendered and LOOKED at,
not accepted blind. Lite's own `test/schematic-projection.test.mjs` and
`test/schematic-visual-baselines.test.mjs` should also take the corpus-discovery
widening, or lite will keep measuring half the gallery.

**Not a defect, worth knowing:** the projection falls back to net labels for
dense drawings (`>18 nets` or `>52 pins`) and for any route it cannot draw
without crossing a symbol. After the class-I fix, 33 more label stubs and 15
fewer trunk routes across the corpus. That is a legitimate schematic convention
and the rendered-netlist gate treats repeated labels as connectivity, but it
does mean a denser drawing shows fewer wires. If the owner would rather see
copper there, the lever is the routing band (`COL_W` / `PIN_HALF`), not the
pin-clearance rule.

---

## Schematic audit, second pass — open items (2026-08-24)

*Rig: bw-circuit-ui branch point `1b854032a7c38159bea3b919e5341e233b6d1e6f`,
bw-board `a7338cdcdd5d54122bdc5be44c02908bdb6a4fd6`, sb3-creator
`4a0826ae492d4b6b4f00d90528074e31c510c16d` (2,098 circuit files).*

The second pass audited the DETECTORS rather than the drawing, on the grounds
that ten classes reporting zero from detectors written by the same hand is an
untested claim. Five more real classes came out of it (L, M, N, O, P in
`docs/SCHEMATIC-AUDIT.md`), all fixed here and all mutation-proved. What is NOT
fixed here:

**1. The engine pin in this repo's local rig is older than the palette.**
`test/palette-engine-coverage.test.js` fails at bw-board
`a7338cdcdd5d54122bdc5be44c02908bdb6a4fd6` because `ay8912` — added to the
designer in bw-circuit-ui `410f8ce` — has no engine device at that sha. CI is
unaffected: it clones bw-board's main, which has it. This is a rig-pinning
artefact and not a defect, but it means **a local `npm test` is only meaningful
against a bw-board new enough for the palette**. Worth a `vendor-pins.json`-style
floor so the mismatch fails loudly instead of looking like a viewer defect.

**2. Label text can overlap a conductor.** The leader LINE is now gated
(class P), but the label's rendered TEXT is not: in
`arduino-05-arrays/circuit.pico.json` a `GND` glyph sits across a wire. This is
a legibility defect, not a correctness one — the text is anchored to the right
pin and the leader touches nothing — so it is deliberately not gated as a false
connection. **Blocked on a text-metrics decision**: measuring glyph boxes needs
a font metric the projection does not currently carry, and guessing one would
produce a gate that fires on the wrong things. Fix is either a label-placement
pass that tries the other side, or accepting it.

**3. The label fallback grew.** Refusing to let two nets touch costs 1,385 more
label stubs and 551 fewer drawn segments corpus-wide (§8 of the audit). That is
standard schematic practice and the rendered-netlist gate treats repeated labels
as connectivity, but a denser drawing now shows fewer wires than before. If the
owner would rather see copper, the lever is the routing band (`COL_W`,
`PIN_HALF`, the `>18 nets` / `>52 pins` label threshold) — **not** the contact
rule, because loosening that buys wires by drawing shorts.

**4. brickwright-lite's vendored copy is now two fixes behind**, not one. It
still has the pre-class-I router AND the pre-L/M/N/O/P projection, so its four
reviewed baselines show both defect families. **Blocked on a vendor sync** from
this repo at the sha carrying these commits; the baselines must then be
re-rendered and LOOKED at.

**5. Items 1 and 2 from the first pass still stand** — `pico01-blink` ships a
circuit with zero wires and `eater6502-full-build` seats four leads on empty
columns. Both blocked on sb3-creator; both are corpus facts the viewer renders
honestly, and both are held by the class-C ratchet.

---

## attiny88 footprint — fixed, and what is NOT fixed (2026-08-24)

*Rig: bw-circuit-ui `9461c7f7caa2390f40ecab8df814170c9af481d4` (branch point),
bw-board `1dac64c7ac38ea030b2760a8b221ef4cce4f5bd5`, sb3-creator
`4a0826ae492d4b6b4f00d90528074e31c510c16d`.*

### Fixed here

The ATtiny88 PDIP-28 top row ran in the wrong order. At column c the bottom row
is pin c+1 and the top row is pin 28-c, so the top row must read

```
PC5 PC4 PC3 PC2 PC1 PC0 [pin 22] PC7 AVCC PB5 PB4 PB3 PB2 PB1
```

Corrected in BOTH places that carry it, which is the first finding worth
recording: **there were two.** `src/model/footprints.js`'s `BUILTIN_FOOTPRINTS`
(14 of 14 columns wrong — it ran the row backwards) and
`src/parts-data/attiny88.json` (8 of 14 wrong, and mirrored relative to the
built-in). They now agree, and `refTerminal` moved to `pc5` because
`test/footprints.test.js` requires the reference lead to sit at offset (0,0) and
the old `pb1` only sat there because the row was backwards.

**`FOOTPRINTS` is a Proxy that returns the BUILT-IN whenever a kind is built in,
and consults the sidecar only as a fallback.** So for attiny88 — and for 53
other kinds — the sidecar footprint was never read by seating. Fixing only the
JSON, which is what this task originally described, would have changed nothing.

### FIXED 2026-08-25: pin 22 is `gnd2` (was `pa0`)

The PDIP-28 does not bond out port A; pin 22 is a SECOND GND. It keeps the wrong
name because **bw-board is the authority for terminal names** — `circuit.js`'s
`terminalsForKind` calls `engineTerminals(kind)` first, and the canvas then looks
terminal POSITIONS up by name out of the sidecar. Renaming here alone would leave
the engine's `pa0` with no position and render it at the part origin.

Landed in the recorded order, which could not be shortened:

1. **bw-board `e1bda3f`** — `ATTINY88_TERMINALS`: `'pa0'` → `'gnd2'`. CI green.
2. **bw-circuit-ui `be6361d`** — sidecar, footprint, the alias, and the
   migration below.
3. **bw-parts `6eb8706`** — same rename, and it turned out to be a REGRESSION
   TRAP: this repo's `src/parts-data/` is vendored from there, and bw-parts
   still carried the pre-audit attiny88 (9 terminal coordinates from the old
   top-row order, and a sidecar footprint whose rows were swapped against it —
   all 28 leads). `npm run sync:parts` would have silently undone `d422426`.
4. **sb3-creator** — the re-seat, still outstanding. Measured below.

**The migration nobody had written.** A `leadMap` key is a terminal name, so a
rename is a data migration there exactly as it is for a wire endpoint — and
only the wire path had one. 70 of the 135 attiny88 circuits seat the chip and
every one names pin 22 in `seat.leadMap`; without migration the hole stays
occupied and the strip conducts while the leg belongs to a terminal the part no
longer declares. It resolves against the PACKAGE's terminal list, not the
part's DECLARED one: a seated MCU commonly declares only the pin an explicit
wire names (`01-blink/circuit.attiny88.json` declares `["pb0"]` and seats 28
legs), and `resolveTerminal` only accepts an alias whose target is in the list
it is given — passing the declared list migrated 50 of 70 and left 20 holding
`pa0`.

**The rename is electrically NEUTRAL**, measured either side over all 135
attiny88 circuits: 135 solved, 0 refused, 2,430 resolved nets, identical.
Ground comes from a `gnd` PART kind, not a terminal name, so pin 22 does not
become a reference node — the leg sits in the same hole and joins the same
strip, correctly named. That is why this could land ahead of the re-seat.

`gnd2` is the name to use: `arduino_uno`, `arduino_nano` and `arduino_mega`
already spell a primary `gnd` plus numbered extras exactly that way. (`l293d`
uses `gnd1..gnd4` with no bare `gnd`; `pi_pico` uses `gnd_1..gnd_7`. The arduino
form is the one that fits "one primary, one extra".)

### NOT done: the corpus re-seat — and here is its size

Measured 2026-08-25 against the audited footprint, holding one lead fixed and
asking where the corrected table puts the rest:

| anchor | circuits needing a re-seat | legs |
|---|---|---|
| pin 1 (`pc6`) | **70 of 70 seated** | 980 (14 per circuit) |
| the footprint's own `refTerminal` (`pc5`) | 70 of 70 | 1,890 (27 per circuit) |

Both are correct at their anchor, and the anchor is the whole difference — the
earlier note's "13 of 28 legs, the whole top row" was the pin-1 figure. Quote
one without the other and the number means nothing.

`scripts/gen-device-benches.mjs seat` in sb3-creator seats only UNSEATED
benches, so these 70 need their seats dropped first. That is sb3-creator's
corpus to regenerate, per rule 5, and it is now a number rather than a debt.

135 shipped circuits seat an attiny88. Correcting the column order moves **13 of
28 legs** — the whole top row — into different breadboard columns, which changes
which strips they join and therefore the netlist. Measured on
`01-blink/circuit.attiny88.json`, holding pin 1 at its current hole (refHole e3):

```
pc5  e15 -> e3     pc0  e10 -> e8      pb4  e6 -> e13
pc4  e14 -> e4     pc7  e16 -> e10     pb3  e5 -> e14
pc3  e13 -> e5     avcc e8  -> e11     pb2  e4 -> e15
pc2  e12 -> e6     pb5  e7  -> e12     pb1  e3 -> e16
pc1  e11 -> e7
```

`node scripts/gen-device-benches.mjs batch --only <id>` then `seat` then `index`,
**in sb3-creator**. Not run here: this repo's standing rule is that everything
under `/mnt/volume1/code/` outside bw-circuit-ui is a read-only reference mirror,
and re-seating rewrites 135 files in a sibling that has several active branches.
**Wants an explicit go-ahead**, and it should happen AFTER the rename above so
the corpus is regenerated once rather than twice. `assert-physics` and
`kcl-residual` must be measured either side of it; a move in either is a finding,
not something to absorb.

Until it runs, the shipped circuits keep their old leg positions (their saved
`leadMap` is authoritative for an already-seated part) and only NEWLY seated
attiny88s get the corrected geometry. That is a knowingly inconsistent state and
it is why this entry exists.

### The survey, with denominators

`test/footprint-chirality.test.js` is the gate. Chirality is the invariant the
three withdrawn designs were reaching for: a DIP may legitimately be seated
rotated 180°, but never MIRRORED, and the sign of the cross product spanned by
any three non-collinear leads is invariant under rotation and flips under
reflection.

| | count |
|---|---|
| built-in footprints | 78 |
| of those, multi-row (have a handedness at all) | 25 |
| single-row (no handedness — 2-pin passives) | 53 |
| kinds with BOTH a built-in and a sidecar footprint | 54 |
| of those, chirality-comparable | 17 |
| **MIRRORED between the two** | **14** |

The 14: `62256 w65c02 z80 28c256 w65c22 w65c51 mc6850 74hc00 74hc595 attiny85
attiny2313 attiny13 at24c64 mcu`. They are latent, not active — the sidecar is
inert for a built-in kind — so they are a ratchet that may only shrink, not a
build break. attiny88 was the 15th until this commit.

**Second-supply candidates for datasheet review** (mechanical criterion: a
multi-row footprint with exactly ONE ground-ish lead — 17 of the 25). This is a
candidate list, not a defect list: most of these genuinely have one ground.
`w65c02` is the one worth checking first, since the 65C02 DIP-40 is commonly
documented with VSS on two pins. **Not asserted here** — no datasheet was
available on this machine, and the attiny88 case is exactly what guessing from
memory produces.

## Next wave: Instruments, PinViewer HUD, canvas ergonomics & `cw-*` rename

- **SCOPE-VCD-DEC — Logic-analyzer protocol decoders & VCD export in `ScopePanel`:** Add a Digital/Bus decode lane (UART, I2C, SPI, 1-Wire) over engine sample/edge data and an **Export `.vcd`** action alongside CSV export.
  *Done when:* a circuit running an I2C/UART exchange displays decoded hex frames/ACKs in `ScopePanel` and downloads a valid IEEE-1364 `.vcd` file accepted by `bw-board`'s VCD parser test.
- **HUD-PINVIEW — Live `PinViewer` HUD & functional pin-alias overlay:** Add a toggleable compact pin-matrix HUD showing live direction, voltage, PWM duty, and functional pin aliases (`SDA`, `TX1`, `SCK`) for the active MCU/board.
  *Done when:* stepping or running a board updates pin mode/duty live in the HUD and shows correct aliases for Uno, Pico, STM32F103, and ESP32-C3.
- **UI-ANNOTATE — Canvas note card & parameterized multi-gang parts:** Add a non-electrical `note_card` canvas annotation part (text + safe link) and N-element bank sizing (`N = 1..8`) for LEDs, switches, buttons, and pots.
  *Done when:* `circuit.json` round-trips note cards and N-gang parts cleanly through save/load, schematic exclusion, and DRC.
- **UI-MAKER-PARTS — Physical faces & footprints for `mcp23017`, `pcd8544`, `adxl345`, `sht3x`, `ds1621`, `w5500`, `blue_pill`, `esp32_devkit`, `esp32_c3`:** Author SVG art, terminal coordinates, breadboard footprints, and BOM entries for the newly modeled `bw-board` parts.
  *Done when:* every new part passes seat/footprint/DRC tests and wires cleanly onto a breadboard.
- **RENAME-CW — Final repository & package prefix rename (`bw-*` → `cw-*`):** Rename `bw-circuit-ui` → `cw-circuit-ui` and update sibling pins/imports atomically in the coordinated rename wave.

## Next wave: Live Energy Canvas, GPU Scope, Tolerance Bands, Calculators & Portable Reports

- **UI-ENERGY-CANVAS — Perceptual live voltage/current rendering & Energy/Power-Flow overlay:** Implement a fixed logarithmic voltage color scale (1 mV–1 kV) with compact legend, current-proportional wire dashes, live over-rating pulse indicators, and a toggleable Energy overlay displaying wire power bands plus a live source/load/loss efficiency ledger synced to scope scrubbing.
  *Done when:* toggling Energy view renders balanced source/load/loss totals matching `cw-board` branch power and flags over-rated parts visually.
- **UI-SCOPE-GPU — WebGL2 min/max scope, smart offset axes & solver-notes chip:** Add WebGL2 pixel-column min/max trace rendering (with Canvas2D fallback), incremental live-scope column updates, offset-base axis formatting (showing large DC biases once in the corner and ticks as small deltas), a 3–9 significant-digit selector, and a deduplicated solver-notes legend chip.
  *Done when:* 1M-point transient traces pan/zoom smoothly at 60 fps and small ripples on large DC biases render with legible delta ticks.
- **UI-SIGNALS-SPECTRUM — All-Signals drawer, waveform math & Spectrum/THD tab:** Build a filterable signal browser (hover-to-highlight net on canvas, drag-to-pane, dashed reference-run overlays), waveform math expressions, one-click empty-scope probe suggestions, and an FFT/THD/SNR/SINAD/SFDR/ENOB spectrum tab.
  *Done when:* users can drag signals onto panes, compare against a pinned reference run, evaluate math traces, and read accurate THD/SNR/ENOB on a sine test fixture.
- **UI-TOLERANCE-BANDS — Live tolerance-band envelope shading:** Add an optional live tolerance-band toggle that runs background corner workers behind the active schematic and shades min/max trace envelopes in real time as component values are edited.
  *Done when:* toggling tolerance bands renders bounded min/max envelopes around active scope traces without blocking UI interaction.
- **UI-INSPECTOR-CALC — Grouped inspector ergonomics, curve editor & engineering calculators:** Group inspector parameters with reset-to-default, `Alt+Wheel` E24/E96 value stepping, non-destructive Open/Short bypass toggle, an inline datasheet curve table/plot editor (with CSV paste), and keyboard-invoked bidirectional engineering calculators (divider, RC/LC filter, op-amp, buck/boost, LED, thermal, IPC-2152 trace) that stamp circuits + `.measure` limits onto the canvas in one undo step.
  *Done when:* calculator stamping creates a valid simulatable circuit + pass/fail `.measure` limits undoable in a single step and E24/E96 stepping snaps cleanly.
- **UI-REPORTS-SHARE — Self-contained HTML verification reports & zero-backend sharing:** Add a selectable-section HTML design report generator (schematic SVG, derating table, analyses, tolerance yield, pass/fail verdicts, diagnostics) with progress/cancel, plus URL-fragment share links and single-file interactive HTML export.
  *Done when:* generated HTML reports open offline with zero external dependencies and URL-fragment links round-trip a circuit losslessly.

