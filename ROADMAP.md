# bw-circuit-ui — roadmap (scoped 2026-08-23)

## Breadboard editor and lesson progression

Use the [breadboard task list](docs/BREADBOARD-ROADMAP.md) for the next
[logic ladder](docs/LADDERS.md) examples, interchangeable modules,
signal displays, processor kits and trace comparisons. It defines
per-task acceptance for editing, saving, reopening and detecting wiring
faults. Use the X2 instrument work below where the needed views already exist.

## Current circuit and instrument campaign — 2026-10-15

The execution order and acceptance gates are in
[CIRCUIT-INSTRUMENT-NEXT](docs/CIRCUIT-INSTRUMENT-NEXT.md): audited LM741
landing complete; coordinated consumer adoption; at least 300 current-pinned
stratified circuit cases; repairs classified by actual cause; demonstrated
instrument-realism closure; then ask the user before further work. The corpus
denominator and historical comparison counts are kept there with their limits.
Historical item scopes below are not evidence that those items remain open.

Actionable items from the 2026-08-23 format-surface and instrument audit. Each item
names files, scope, and acceptance. House rules apply: every electrical value comes
from bw-board; no fabricated numbers; importers never silently drop or silently
approximate; **no competitor names in committed content** — file formats are named
only where the user must recognise their own file (nominative use), closed tools are
never named, and the line-oriented applet format is referred to by its extension
(`.circuitjs.txt`) only.

Engine-side prerequisites live in `../bw-board/ROADMAP.md` (items E*); they are
referenced where a UI item depends on one.

---

## X0 — Fix the exporters we ship (days; do these first)

**Status 2026-08-30 — X0.1, X0.2, X0.3, X0.5, X0.6, X0.7 LANDED.** Every claim
below was re-measured against the code as it stood at `77ab613` before anything
was touched; the measurements are in the commit messages and in the header of
each gate. **X0.4 landed 2026-08-30** (`e4046d0`), so X0 is complete.

| item | verdict | landed | gate |
|---|---|---|---|
| X0.1 SPICE decks unsimulatable | confirmed, fixed | `ee0d108` | `scripts/spice-oracle.mjs` (CI job `spice-oracle`, ngspice 42) + `test/spice-deck.test.js` |
| X0.2 mega/milli suffix | confirmed, fixed | `ee0d108` | `test/spice-deck.test.js` (incl. a corpus sweep property) |
| X0.3 dead exporters | confirmed — and **seven**, not three | `1397493` | `test/export-reachability.test.js` |
| X0.4 schematic as a document | landed | `e4046d0` | `test/schematic-document.test.js` + gate scenario `schematic-svg-save` |
| X0.5 dead import-menu entry | confirmed, fixed | `1397493` | `test/import-reachability.test.js` |
| X0.6 silent part substitutions | confirmed, fixed | `1397493` | `test/import-reachability.test.js` |
| X0.7 console-only instructions | confirmed, and worse than scoped | `1397493` | `test/transfer-report.test.js` |
| X1.1 SPICE netlist importer | landed (X0 was clean) | see below | `test/spice-import.test.js`, `test/spice-corpus.test.js`, the oracle's foreign phase |

Numbers worth keeping:

- The VCC/GND rename in `netlist.js` tested `net.id` for the substrings
  `vcc`/`gnd`. Real engine ids are `net-lgc-2`, `n-bb1-row-12`, `net-7` and can
  contain neither, so it fired on **zero** circuits. Nets are named by rail
  **part membership** now.
- `formatSi` writes 1 MOhm as `1M`; SPICE reads a bare `M` as milli.
  **19 values** in the shipped corpus (5124 electrical values scanned across
  `gallery/`, `test/fixtures/` and `../sb3-creator/examples/`) sat at or above
  1e6 and exported 10^9x too small — all 1 MOhm resistors, in five distinct
  examples (`arduino-06-knock` across 14 device variants, `pc50-two-stage-rc`,
  `pc51-series-capacitors`, `pc66-555-langzeit`).
- Dead writers found by walking `src/` for call sites: `toKicadSch`,
  `exportWokwi`, `exportSvgAsPng`, `toEagleSch`, `exportGerbers`,
  `exportKicadPcb`, `exportEasyEdaPcb` — **seven of eleven**. Two whole
  components, `ExportNetlistMenu.jsx` and `ImportCircuitMenu.jsx`, were
  imported and never rendered; both are deleted.
- The oracle's own blind spot, found by mutation: ngspice aliases a node named
  `gnd` to node 0 as a courtesy, so **removing the ground->0 mapping still
  passed every numeric comparison**. That is now a structural assertion about
  the deck rather than a question about what one simulator tolerates.

### X0.1 SPICE decks are structurally unsimulatable — `src/model/exporters/spice.js`, `src/model/netlist.js`

**LANDED `ee0d108`.** All five scope points done. The deck maps ground to node
`0` (falling back to the first vsource's negative net, the rule the engine
itself falls back to), synthesizes `V…_SUPPLY <rail> 0 DC <circuit.vcc>` per
rail, emits `.op` plus a `.tran` template sized from the lowest declared source
frequency (10 ms otherwise), names rails by rail-part membership, and splits the
potentiometer into the two resistors the engine stamps. Each junction gets its
own `.model` derived from that part's Vf with bw-board's Shockley calibration,
so the deck carries the same device equations the engine solves.
`scripts/spice-oracle.mjs` runs six decks through ngspice and compares node by
node: **6/6, largest disagreement 0.057 %** on a two-junction string. The
PWL-vs-Shockley gap the deck cannot express is printed every run rather than
hidden in a tolerance: 2.970 mA vs 3.120 mA on the canonical bench, 4.804 %.
`extractNetlist` strips `vcc`/`gnd` parts (`POWER_RAILS`, netlist.js:22,100), so the
deck has **no node 0, no ground, no source, and no analysis directive** — it loads
and cannot run. Scope:
- Map the ground net to node `0` (all gnd-bearing nets, after the same merge the
  engine performs).
- Synthesize `VDD <vccnet> 0 DC <circuit.vcc>` for each distinct rail.
- Emit a default `.op` plus a commented `.tran` template sized from the circuit
  (10 periods of the lowest source frequency, else 10 ms).
- Fix net naming: the VCC/GND rename tests strings that engine net ids
  (`net-N`/`n-<strip>`) can never match — rename by *rail part membership*, not id
  substring.
- Potentiometer: export as two resistors about the wiper (a/wiper, wiper/b), not one
  2-node R with the full value.
Acceptance: the exported deck for the canonical 5 V / 1 kΩ / LED bench runs in the
CI oracle simulator and its `.op` LED current matches `branchCurrent` within model
tolerance; a deck with no rail parts still exports with a warning naming what is
missing.

### X0.2 Mega/milli suffix bug — `src/model/si.js`, netlist value path

**LANDED `ee0d108`.** `formatSpiceValue` lives beside `formatSi`; display
formatting still says `M` for mega and only the deck path uses the new one.
`netlist.js` carries `valueNumber` so a serializer never re-parses a
human-formatted string. Corpus impact measured, not assumed: 19 of 5124.
`formatSi` emits `M` for 1e6; SPICE reads `M` as milli — a silent 10⁹× error on any
part ≥ 1 MΩ/1 MH. Emit `MEG` in the SPICE value path (display formatting elsewhere
keeps `M`). Acceptance: 1 MΩ exports as `1MEG`; 1 mΩ as `1m`; round-trip through the
oracle simulator's parser confirms magnitudes.

### X0.3 Wire up the three dead exporters

**LANDED `1397493` — there were seven, not three.** Fixed at the layer that
makes it un-reopenable rather than by adding menu entries:
`src/model/exporters/registry.js` is the one list, menus render from it
(`BoardCanvas` for circuit writers, `BoardPanel` for the three board writers,
which had no save affordance at all), and it is exported from the package
barrel so a host cannot hand-maintain a second list either.
`test/export-reachability.test.js` enumerates the writer modules from the
FILESYSTEM, so a new file cannot slip past a hand-written list.
`exportWokwi` no longer invents type names: unmapped kinds are skipped and
named, a kind whose only spelling is approximate exports and says so, and
wires onto skipped parts are dropped rather than left dangling.
`toKicadSch` (`model/exporters/kicad-sch.js` — the only writer producing an openable
schematic, with lib_symbols, per-rail power symbols, deterministic UUIDs),
`exportWokwi` (`importers/wokwi.js:208`), and `exportSvgAsPng`
(`model/export-png.js`) have **zero call sites**. Scope: add all three to
`ExportNetlistMenu.jsx` and the `BoardCanvas.jsx` FileMenu; export them from the
package barrel (`index.js`); `exportWokwi` must stop inventing type names for
unmapped kinds — unmapped kinds go to a `skipped[]` list surfaced in the UI, matching
the import-side refusal policy. Acceptance: each menu entry downloads a file; the
schematic export re-imports through our own importer with an identical net partition
(the existing partition-oracle pattern); a golden-file test per exporter.

### X0.4 Schematic as a document — **LANDED `e4046d0`**

Both saves are in the panel and both are registry entries, so the file menu offers
them and the reachability gate covers them. What they save is NOT the panel's own
element: that one carries a camera, so serializing it would hand the user whatever
happened to be in the viewport. Both go through `renderSchematicSvg` at the
projection's own bounds, and `test/schematic-document.test.js` asserts that every
symbol is drawn at the projection's own coordinates — the document path cannot
become a drifting second renderer.

The standalone claim is asserted on the BYTES, not trusted: the namespace is there,
nothing references a stylesheet, a class, a font, an image or a script, every `<text>`
names its own fill/font-family/font-size, only generic font families appear, the
symbol count equals the projection's and every label is in the file.

Both faults named in the original scope were real. The style inlining the comment
promised never happened — the loop only cleared `pointerEvents` — and it matters
because a rasterised SVG is loaded through `new Image()` from a blob URL, which sees
none of the page's stylesheets; the presentation properties are now copied from
`getComputedStyle` of the live element. The hardcoded `#16213e` background put a dark
slab under every light-theme export; it comes from the element's own computed
background now, and the schematic document paints its own and asks for none.

Also landed beyond the scope: the report names what the drawing could NOT do —
parts it could only box, and any geometric invariant it had to break. A picture that
quietly omits its compromises is the multimeter that lies in another medium.

Browser gate scenario `schematic-svg-save` clicks Save SVG, takes the download,
parses it with the browser's own SVG parser and requires the symbol count in the FILE
to equal the count on SCREEN — the check a well-formed but empty SVG, or an SVG of the
camera's view, would fail. Measured in CI at `e4046d0`: 5268 bytes, 7 symbols against
7 on screen, 21 labels, zero CSS-dependent nodes. NOT done: the PDF print stylesheet,
and the 246-example batch smoke test (the geometry corpus already sweeps the
projection those drawings come from).

Original scope, for the record:

### X0.4 Schematic as a document — `components/SchematicPanel.jsx`, `model/schematic-svg.js`
`renderSchematicSvg()` already produces a complete schematic SVG headlessly; the
panel offers no save. Scope: **Save SVG** (serialize, download) and **Save PNG**
(via the fixed `exportSvgAsPng`; replace the hardcoded dark background with the
current theme background and actually inline the computed styles its comment
promises). PDF: a print stylesheet on the schematic view is sufficient for v1 — no
new dependency. Acceptance: saved SVG opens standalone with all symbols/labels
intact (no CSS-dependent invisibility); PNG matches at 2× scale; both work for the
246-example corpus via a batch smoke test.

### X0.5 Import-menu dead entry — `components/BoardCanvas.jsx:2748`

**LANDED `1397493`.** The submenu renders from `IMPORT_FORMATS` in
`importers/index.js`, whose ids are checked against `IMPORTERS` by
`test/import-reachability.test.js`; every registered importer is either offered
or listed in `NOT_OFFERED` with a reason. An unrecognised file, a library
picked without its schematic, and an import that mapped nothing are all named
refusals in the report now. The KiCad 4/5 `.sch` + `-cache.lib` pairing, which
only ever existed in the never-rendered `ImportCircuitMenu`, works from the
real menu.
The "Diagram (.json)" entry forces `pendingFormat='json'`, which is not a key in
`IMPORTERS` — the click silently does nothing. Fix: route the entry through
`detectFormat` (it resolves the placement-preserving diagram JSON vs the vendor JSON
correctly), and surface "unrecognised file" as a visible message, never a silent
no-op. Acceptance: importing a diagram JSON via the explicit menu entry works; a
garbage `.json` shows the message.

### X0.6 Silent part substitutions in the diagram-JSON importer — `importers/wokwi.js:24-63`

**LANDED `1397493`.** All four approximations carry a `_note` naming both
sides plus `_substituted` (the original type), and each raises a warning the
report shows. A faithful mapping carries no note, so the notice means
something. The gate reads the `APPROXIMATIONS` table out of the source and
requires every entry in it to produce a note — a new one cannot be added
silently.
Deliberate approximations (RTC chip, humidity sensor, slide pot, stepper variant)
carry no `_note`/warning, violating the policy every other importer follows. Add
`_note` params and warnings for every approximating map entry. Acceptance: importing
a file containing each substituted type yields a visible warning naming both sides.

### X0.7 Instructions that never reach the user — `model/exporters/easyeda.js`, `ExportNetlistMenu.jsx:86`

**LANDED `1397493`.** Worse than scoped: besides the EasyEDA instructions,
SPICE's skipped-part list, EAGLE's warnings and the native-EasyEDA omissions
all went to the console, and `BoardCanvas`'s own handler did not even
destructure `instructions`. `components/TransferReport.jsx` draws all of it
over the canvas — deliberately outside the `⋯` popover, which unmounts the
menu the moment an action runs. `test/transfer-report.test.js` forbids
`console.log`/`console.warn` anywhere under `src/importers/` or
`src/model/exporters/`, which is the grep-able acceptance the item asked for.
The via-netlist export's import instructions go to `console.log`. Show them in the
UI (post-export dialog or expandable note). Acceptance: instructions render; no
console-only user guidance remains in the export paths (grep-able).

---

## X1 — New interchange formats (ranked by feasibility × audience fit)

Clean-room rule for every importer/exporter below: implement from official format
documentation and from inspecting files we generate ourselves; **never read GPL
implementations** of these formats. New format knowledge sources get a row in
`THIRD-PARTY.md` in the same commit.

### X1.1 SPICE netlist importer — new `importers/spice.js`

**LANDED.** `src/importers/spice.js`, registered as the `spice` format and
detected in `detect.js` (last among the content rules — a deck has no magic
first line, since line one is free text by definition).

Scope delivered: title line, `+` continuations, `*`/`$`/`;` comments;
R C L V I D Q M mapped, E and G mapped as `vcvs`/`vccs`; `.model` cards mapped
onto part params with a diode's Vf RECOVERED at the rated 20 mA (the exact
inverse of the exporter's calibration, which is what makes the round trip
close); `.subckt`/`.ends` flattened one level with dotted refdes and per-instance
internal nets; node `0`/`gnd`/`GND` to a single `gnd` part; analyses recognised
and reported, never executed; star wiring, no placement.

**Two re-measurements changed the plan.** The ROADMAP said E/F/G/H import as
`unmapped[]` until bw-board E3.5 lands. Measured at bw-board `6571648`: E3.5a
(vcvs/vccs) IS landed, so E and G map for real; E3.5b (cccs/ccvs) is deferred by
ruling, so F and H are refused by name and cite the deferral. And the SPICE
MOSFET has four terminals to the engine's three, so `M` maps with its bulk node
dropped and named.

Acceptance, all three parts:
- Round trip: `test/spice-import.test.js` compares NET PARTITIONS over four
  circuits. It is netlist -> deck -> netlist, not circuit -> deck -> circuit,
  because `extractNetlist` deliberately reassigns refdes (LED1 becomes D1).
- Corpus: the ngspice package installs **410** published decks; they are read in
  place and never committed (`test/spice-corpus.test.js`). Zero silent drops is
  asserted as an ACCOUNTING — every card becomes a part, a named refusal, an
  ignored card or a reported analysis. That gate found a real bug on its first
  run: subcircuit bodies and `.control` script lines were being dropped
  unrecorded, in **86 of 410** decks. Fixed; 408/410 balance and the last two
  were a duplicate `.model` redeclaration, also fixed. 180/410 map with zero
  refusals.
- The duplicate-suffix trap has its own test, with ngspice's semantics measured
  rather than assumed: `1M` = 1e-3, `1MEG` = 1e6, `1MIL` = 2.54e-5, `1F` = 1e-15.

**The oracle grew a third phase, because the second one had a blind spot.**
Round-tripping our exporter through our importer cannot see a SYMMETRIC error:
reintroducing X0.2's mega/milli bug on the READ side left all six self
round-trips green, since our exporter never writes a bare `M` for mega and so
never asks the question. `test/fixtures/spice/*.cir` are hand-written in
spellings our exporter does not emit; each is simulated as authored, read by our
importer, written back out, and simulated again. That phase fails 2/4 under the
same mutation. 16 decks now run in the oracle: 6 exports, 6 self round-trips,
4 foreign.
The universal bridge: the closed schematic tools all export SPICE netlists even
though their native formats are closed or undocumented — one importer covers them
all without naming any of them. Scope (v1): title line, continuation `+` lines,
comments; elements R C L V I D Q M and E/F/G/H (engine support: bw-board E3.5;
until it lands, E/F/G/H parts import as `unmapped[]` with a note); `.model` cards
mapped onto part params (Vf/Is/n from D models, beta from Q); `.subckt`/`.ends`
flattened one level with dotted refdes; node `0`/`GND` → a `gnd` part;
`.tran`/`.ac`/`.op`/`.end` recognised and reported (analyses noted, not executed);
value suffixes incl. `MEG` vs `M`-as-milli (the inverse of X0.2). No placement —
star wiring like the other netlist-shaped importers, `x:0,y:0`. Detection: add to
`importers/detect.js` (title-line + element-letter heuristic, after all structured
formats). Acceptance: our own X0.1 exporter's output re-imports with an identical
net partition (round-trip property test, the precedent set by the XML-schematic
importer's symmetry test); a corpus of ≥ 20
published decks imports with zero silent drops (`unmapped[]`/`ignored[]` accounting
asserted); the duplicate-suffix trap (1M vs 1MEG) has an explicit test.

### X1.2 Breadboard-format import/export (`.fzz`/`.fz`) — new `importers/fritzing.js`, `model/exporters/fritzing.js`
The single most conspicuous absence: it is the breadboard-first interchange format,
and our model (hole seating via `seat.leadMap`, `holeWires` jumpers,
`BreadboardModel`) maps to it nearly one-to-one. The desktop app is GPL — **format
docs only, no code reading**; its stock part graphics are CC-BY-SA — **never ship
them**, map onto our own parts-data. Scope: `.fzz` = ZIP of XML (use the zip code
path already available in the host bundle, or a tiny permissive inflate; no new
heavy dependency); import reads instances + breadboard view geometry → parts with
seats, buses → `holeWires`; parts we don't know → `unmapped[]` with their label;
export writes our breadboard view (schematic/PCB views omitted — stated in the
file, the honesty-label precedent from the netlist-only exporter). Acceptance:
round-trip property test (export→import preserves parts, seats, net partition);
import of ≥ 10 published starter-kit files lands every seated part on the right
strip (assert via net partition against the file's own netlist section).

### X1.3 Applet text format import/export (`.circuitjs.txt`) — new `importers/circuitjstxt.js`
The classroom lingua franca for analog toys; line-oriented (`$` header line, one
element per line: type code, coords, flags, params). The reference implementation is
GPL — **clean-room from the format's shape and community format notes; do not read
the source**. Scope (v1): R, C, L, wire, ground, voltage/current source (dc + sine),
diode, LED, BJT, MOSFET, switch, pot, op-amp → our kinds; coords → placement
(this format carries geometry — keep it, like the diagram-JSON importer does);
everything else → `unmapped[]` with the type code. Export the same subset; parts
outside it are listed as skipped in the UI. Acceptance: round-trip property test on
the supported subset; 10 hand-authored fixture files covering every mapped type
code; net partition asserted against hand-derived nets.

### X1.4 LaTeX schematic export (circuitikz) — new `model/exporters/circuitikz.js`
Pure text generation — bundles nothing regardless of any package's licence. The
publishable-document story for teachers. Scope: emit a `\begin{circuitikz}` picture
from `model/schematic-projection.js` geometry (positions exist; the projection
already routes 2,126 nets in the corpus): bipoles (R, C, L, diode/LED, sources,
switch) on `to[...]` paths, multi-pin parts as labelled `node`s with stub pins,
net labels where the schematic shows them. v1 targets *readable*, not *beautiful* —
state it in the file header. Acceptance: output compiles under `latexmk` with the
package installed (CI-side check, tectonic or a docker latex — dev-side only, not
bundled); golden files for 5 representative examples; every part kind either
renders or is listed in the emitted comment header as unsupported (no silent drops).

### X1.5 OLE-compound schematic read (`.SchDoc`) — later, behind demand
A professional on-ramp. An MIT-licensed browser parser (incl. a minimal OLE/CFB
reader) exists and may be adapted with attribution; the ASCII variant is easier and
should come first. Read-only; write is unmapped territory and out of scope. Do not
start before X1.1–X1.3 have shipped. Acceptance when built: nets-only import with
the standard `unmapped[]`/`ignored[]` accounting and a partition self-audit warning.

### X1.6 Native-format hygiene — `model/circuit.js`, `importers/detect.js`
- Add `"format": "bw-circuit", "version": 1` to `toJSON`; `fromJSON` accepts
  versionless legacy (the existing shape-sniffing funnel becomes the v0 reader).
- Register the native format in `detectFormat` (top-level `parts` array +
  no `editorVersion`) so the generic import path recognises our own files — the
  guard the current comment defers to lives in an unvendored CLI.
- Unify the two disjoint KiCad symbol vocabularies: `importers/kicad-netlist.js`'s
  private `KICAD_KIND_MAP` merges into `importers/kicad-common.js`'s rule table
  (one format, one table); fix the `74ls273` pinMap duplicate keys
  (`'12'`/`'13'` restated — a 20-pin part crammed onto a 16-pin map) while there.
Acceptance: old saves load (fixture per legacy dialect); new saves carry the
version; netlist importer behaviour unchanged on its fixture corpus after the merge
(partition equality before/after).

---

## X2 — Instruments and post-processing

### X2.1 True AC sweep UI — **LANDED `a05967e`+`a3b5f81` (the path), `1b1bf5d` (what it says)**

`runBode` reaches `BoardImpl.runAc` on an offline board, and the correlation path
stays. What the second half of this item turned out to be is not "add a toggle" but
three things the toggle by itself made worse, because the analytical path became the
DEFAULT while nothing in the panel said so.

**It is not a speed setting.** The control was one checkbox reading "measure like a
scope would (slower)": it named one side, left the default unlabelled, and described
the difference as speed. They are two different measurements — one linearises the
circuit around its DC operating point and solves the complex network per frequency,
the other drives a real sine into the real nonlinear circuit and correlates the
response. A learner told only "slower" picks the fast one and never finds out that
the two disagree exactly where the interesting circuits live. Both are named for what
they are now, both carry a sentence saying it, and the status line names which one
produced the numbers.

**fab-cond's region honesty reaches the screen.** bw-board reports `outOfLinear` per
point (`spec-updates/ac-operating-region.md`); the panel had one aggregate banner of
region codes. Every ROW carries its own verdict as a sentence now — "not in its linear
region at this point: U1 (output sitting at the positive rail) — the small-signal
number here is not the stage's gain" — the row is coloured, the point is ringed on the
curve, and the curve BREAKS there rather than being drawn through a number nothing
measured. Which surfaced a defect: a railed output's transfer is exactly zero, so its
dB is −Infinity, and that was setting the plot's lower bound — every plotted y NaN and
an axis label reading "-Infinity dB". Such a point no longer sets the scale.

**Progress and Stop were theatre.** `createSweepRun` computed the whole analytical
sweep in one synchronous `runAc` and then handed out rows that already existed: the
freeze X2.6 removed, moved one function inwards. It is one frequency per engine call
now, and `runBode` takes the same route, so the synchronous and the chunked answers
are equal by construction rather than by assertion. The engine's batched call is
faster (it reuses one factorization across a sweep, `ac.js`) and is NOT bit-identical
to asking point by point — two of nine points differ by one ulp on an RC bench — so
the product has ONE route and the residual is measured and bounded in the test rather
than assumed small.

Acceptance, hand-computed (`test/sweep-small-signal.test.js`):

| bench | oracle | measured |
|---|---|---|
| RC 10 kΩ/100 nF at 1/(2πRC) = 159.15494309189535 Hz | −3.0102999566398125 dB = 20 log₁₀(1/√2), −45.000° | within 4.3e-8 dB — the solver's 1e-12 gmin against this node's 1e-4 S, a 1e-8 relative perturbation |
| the decade above it | 10 log₁₀(10001/101) = 19.95722 dB — NOT the slogan's 20 | within 1e-6 dB |
| op-amp open loop, 1 µV bias | 20 log₁₀(1e6) = 120.000 dB, no flag at all | within 1e-6 dB |
| the same op-amp, 1 V bias | railed high; transfer exactly zero; flagged by name | −∞ dB, `U1:high` |

Browser gate scenarios `sweep-ac-method` and `sweep-ac-region`, on a railed op-amp
bench injected through the harness's real `circuitData` door. NOT measured: the
"50-net board in < 200 ms" budget — point-at-a-time re-solves the operating point per
point and trades exactly that number for a Stop button that works, so the old figure
would be measuring a path the product no longer takes.

Original scope, for the record:

### X2.1 True AC sweep UI — `components/SweepPanel.jsx`, `model/sweep-runner.js`
When bw-board E2.1 lands, `runBode` switches to the engine's `runAc` (offline board,
same pattern as today). The time-domain correlation path stays available behind a
"measure like a scope would" toggle — it is now the *demonstration* that the two
agree, which is itself a lesson. Acceptance: RC corner reads −3 dB/−45° at the
analytic frequency; sweep of a 50-net board completes < 200 ms end-to-end.

### X2.2 FFT / THD / trace export — **SHIPPED 2026-08-29** (`model/fft.js`, `ScopePanel`)
This item's first line was wrong, and finding out was the work. It said "pure
post-processing over the existing scope ring buffers"; the existing ring buffers are
a (min, max) ENVELOPE, whose two numbers are two different instants reported as one,
so a transform over them describes a waveform that never existed — and it would look
plausible. So the engine grew a second capture mode (`addScopeChannel({capture:
'sample'})`, bw-board `9441e4f` + `825b019`) whose sample instants are SOLVE POINTS,
and the spectrum view is a second tap rather than a redrawing of the first.
`seriesFromScopeData` refuses an envelope buffer BY NAME.

Two things also differ from the acceptance below, both because it was written before
anyone measured:

- **"> 40 dB to the next bin" is a rectangular-window, bin-aligned claim.** A Hann
  mainlobe is four bins wide by construction, so the bin next to the peak is
  supposed to be about −6 dB. The measurable form of the same requirement is the
  distance to everything OUTSIDE the mainlobe, and that is what the test asserts.
- **Amplitudes come from the lobe's ENERGY, not its tallest bin.** A tone off bin
  centre loses up to 1.42 dB to scalloping: reading the peak bin gave a square wave's
  harmonics as 0.322/0.180/0.127 against the series' 0.333/0.200/0.143 and THD as
  40.46 % against 42.88 %. The energy in the lobe is invariant to sub-bin offset and
  reproduces all of them to four decimals.

The spectrum tap carries its own capture rate, labelled by the bandwidth it buys,
because a sample-series channel puts a solve point on every sample instant: 10 kHz
costs nothing (100 µs is the floor the integrator already used), 100 kHz makes the
whole simulation ~5× slower — measured in a real browser, the page stopped answering
clicks for 30 s. The default is 10 kHz.

Original scope, for the record:

### X2.2 FFT / THD / trace export — new `model/fft.js`, `components/ScopePanel.jsx`
Pure post-processing over the existing scope ring buffers (the curriculum already
promises FFT lessons). Scope: radix-2 real FFT (own implementation, ~100 lines —
no dependency), Hann window, magnitude display with the existing scope styling;
THD readout from the fundamental bin; **Save CSV** of the visible trace window
(t, min, max per bucket — the decimation envelope is exported honestly, stated in
the header row). NaN gaps excluded from the FFT window with a visible "trace
incomplete" refusal — never transformed silently (the multimeter-that-lies rule).
Acceptance: FFT of the engine's own 1 kHz sine source peaks in the right bin with
> 40 dB to the next bin; square wave shows odd harmonics at 1/n; CSV re-plots to
the same envelope.

### X2.3 Tolerance / Monte-Carlo runner — new `model/montecarlo-runner.js`, panel
Teaches "real resistors are ±5 %" — absent from every browser education tool.
Scope: per-part `tolerance` param editable in the inspector (engine passthrough,
bw-board E2.3); runner builds N offline boards (sweep-runner pattern) with values
perturbed uniformly within tolerance, runs the chosen measurement (node voltage /
branch current / DC sweep), renders the envelope (min/median/max) in the sweep
panel's plot style. **Runs in a Web Worker** (bw-board E1.5 is the prerequisite);
N default 100, cancellable, progress shown. Acceptance: a divider with two ±5 %
resistors shows the hand-computed worst-case bounds (±~4.9 % of nominal at the
extremes); UI stays responsive during a 1000-run sweep (no main-thread solve).

### X2.4 Parameter stepping — `components/SweepPanel.jsx`
Family-of-curves: step one part parameter (resistance, source amplitude, beta)
across K values, overlay the K sweep traces with a legend. Offline-board pattern;
worker-hosted with X2.3's harness. Acceptance: LED I-V family across 3 series
resistors matches 3 individual sweeps.

### X2.5 Logic-analyzer panel — after bw-board E4.2
Digital channels (transition-list capture) rendered as timing lanes under the
scope; shares timebase and cursors with `model/scope-tools.js`. Blocked on the
engine's scheduled-events work; do not fake it with sampled analog channels.

### X2.6 Sweeps off the main thread — **SHIPPED 2026-08-29** (`model/sweep-protocol.js`, `model/sweep-session.js`, `SweepPanel`)
The sweep ran synchronously inside a `setTimeout(…, 20)` whose only job was to let
the button repaint BEFORE the freeze. Both acceptance criteria hold: the rows are
`assert.equal`-identical to the synchronous path (not close — `runDcSweep` and
`runAcSweep` are loops over points against one board with monotonic time, so one
point per call in the same order is the same sequence of operations), and the canvas
drags while a sweep runs.

**It could not be a worker alone, and the reason is structural.** The engine reaches
this library through `setEngine` as LIVE JS OBJECTS, and a class is not
structured-cloneable — only the host knows where its engine module is, so only the
host can build the worker. So: `sweep-protocol.js` sends a NETLIST across the
boundary and exports `sweepWorkerHandler` for the worker side;
`setEngine({createSweepWorker})` is the optional hook; `dev/sweep-worker.js` is
the reference implementation and the dev harness wires it. Without the hook the same
points run chunked on the main thread, one per macrotask — worse (one slow POINT
still blocks) but real, and the panel's status line says WHICH path produced the
numbers rather than leaving it a guess.

While wiring it: the dev harness never injected `runDcSweep`/`runAcSweep`/`logSpace`
at all, so `SweepPanel` refused every run there and no browser scenario could reach
it. Fixed in `main.jsx` — an export nobody calls is a bug, and so is a panel nobody
can reach.

Still open, and NOT this item: the D9 engine half — a Bode point costs 10/f seconds
of simulated time (6 settle + 4 measure cycles). Moving the cost off the main thread
is not removing it; `runAcSweep`'s semantics are bw-board's to change.

Original scope, for the record:

### X2.6 Sweeps off the main thread — `components/SweepPanel.jsx:113-127`
Today's sweep runs synchronously inside a `setTimeout(…, 20)` so the button can
repaint. Fold into the X2.3 worker harness (one worker protocol for sweep / AC /
Monte Carlo / stepping). Acceptance: a deliberately heavy sweep leaves the canvas
interactive; results identical to the synchronous path on fixtures.

### X2.7 A scope that behaves like an instrument, not a chart

The existing scope is already evidence-based: its traces come from Board's ring,
envelope and true-sample capture are distinct, each channel has its own scale,
and edge trigger/cursors/FFT/CSV operate on recorded values. Its fastest offered
GUI acquisition is nevertheless capped at 100 kS/s (50 kHz Nyquist), while the
CLI separately permits up to 2 MHz in its bounded domains. The GUI offers ideal,
10x and 1x electrical probes with an explicit shared reference; it is no longer
correct to describe every probe as ideal. Remaining analogue-front-end and ADC
work must be audited as distinct contracts. The GUI rate cannot honestly show
the sub-microsecond edge of a 10 MHz op amp.

Implement the remaining realism as separate switchable contracts, in this order:

1. **PARTIAL — Probe loading and reference lead (Board + CUI).** Ideal/debug, 10x and
   1x probes. Non-ideal probes stamp an explicit reviewed R||C between tip and a
   selected reference, distinguish isolated from earth-referenced instruments,
   and expose the loading in circuit state. Acceptance: the 1x/10x probes move a
   high-impedance RC node by the predicted amount while ideal mode is bit-identical
   to today's observer; a wrong ground clip can change or short the circuit rather
   than remaining a cosmetic selector. The R||C presets and explicit shared
   floating reference are complete; explicit earth-bonded reference safety is
   still a separate Board contract and must not be implied by this UI.
2. **Analogue front end.** Add DC/AC/GND coupling and a selectable single-pole
   bandwidth limit as deterministic post-acquisition transforms with stated units.
   Acceptance: DC is removed only in AC mode, the measured -3 dB point matches the
   selected bandwidth, and GND displays zero without rewriting captured circuit data.
3. **Acquisition/ADC.** Couple volts/div and vertical offset to an explicit full
   scale, clipping, finite ADC bits and quantization; state sample rate, record
   length and Nyquist bandwidth on screen. Anti-alias refusal/warning must precede
   any frequency claim. Keep an ideal floating-point mode for solver diagnosis.
4. **Bounded high-speed triggered burst.** Do not impose tens of millions of solve
   points on every run. A single/normal trigger may arm a finite true-sample record
   (initial target: 8,192 samples at up to 50 MS/s = 163.84 us), advance Board in
   bounded work slices, stop, and decimate only for drawing. Benchmark this mode in
   hosted CI before exposing its higher rates. It is the path that should make an
   authored UniversalOpamp2 slew/settling edge visible.
5. **Trigger and phosphor behavior.** Add auto/normal/single, trigger source,
   pre-trigger position, hysteresis and holdoff, followed by intensity/persistence.
   Persistence accumulates measured records only; it never synthesizes samples.
6. **Noise, calibration and deskew last.** Instrument noise needs a documented RMS
   density/bandwidth/range contract and deterministic test seed, separate from
   circuit/device noise. Add channel gain/offset/deskew calibration. Only after a
   circuit-noise analysis exists may LTspice `en/enk/in/ink` parameters become
   executable; until then they remain named import blockers, not decorative fuzz.

---

## Sequencing

1. **X0 (all)** — shipped wrong answers and dead features; days of work.
2. **X1.6** native-format hygiene (small, de-risks everything else), then **X1.1
   SPICE import** (pairs with the X0.1 exporter fix; round-trip property test),
   then **X1.2** breadboard format, **X1.3** applet text, **X1.4** LaTeX.
3. **X2.2 FFT/CSV** (no engine dependency) any time; **X2.6/X2.3/X2.4/X2.7** once
   bw-board E1.5 confirms worker-safety; **X2.1** when E2.1 lands; **X2.5** last.
   X0.4, X2.2, X2.6 and X2.1 have all landed; X2.3/X2.4/X2.5 remain.

Cross-repo: engine items in `../bw-board/ROADMAP.md`; brickwright-lite re-vendors
via `sync:circuitui` after each landing and carries the attribution/disclaimer
items listed in its own ROADMAP §3.5.

## X1.7 — Real-part promotion from the fixed LTspice corpus

The selection unit is a complete vertical slice, not a spelling alias: a named,
orderable component needs a manufacturer-backed `bw-board` behaviour card, a
package-specific `bw-parts` face, exact importer provenance, package-honest
rendering/BOM treatment, and focused circuit consequences. An ASC symbol that
does not identify a package remains `sourcePackage: 'unspecified'`; it must not
borrow the palette's DIP/SOIC face. Mapping reach is not a numerical-oracle pass.

Fixed measurement: `hf-si7li-ltspice-no-aug` revision
`557298bf21f0668eaad97f84b9f6d55bad7f821e`, 8,280 rows and 110,388 raw symbol
instances. `target-only` means no other unmapped symbol remains; `clean after`
also requires no independent projection loss. This ranks real parts across the
whole source rather than choosing from one small residual subset.

| priority | real part | instances / rows | target-only | clean after | decision |
|---|---:|---:|---:|---:|---|
| P1 | OP07 | 126 / 79 | 63 | 0 | Build first: highest real-part reach and OP/AC/DC/transient diversity. The official symbol netlists LT1001, so the native OP07 projection stays numerically blocked. |
| P2 | OP27 | 45 / 24 safely mapped (48 / 25 target) | 18 | 0 | **Done.** The three instances in one unsafe `lib\\…\\OP27` path remain refused. The official symbol delegates to `OP27` in `ADI.lib`, so all 45 safe projections retain a model-substitution blocker rather than claiming macro-model identity. |
| P3 | ADP151 family | 11 / 11 safely mapped (12 / 12 target) | 10 | 0 | **Done.** Ten internally consistent fixed-output symbol variants map; the corrupt 2.85-V symbol remains refused. Every mapped symbol delegates to the proprietary `ADP151-x.x.sub`, so none is a native numerical claim. |
| P4 | LT1006 | 45 / 28 | 20 | 0 | **Done.** Plain LT1006/LT1006A remain package-unspecified; LT1006S8 alone receives the truthful SOIC-8 face. All variants retain the official `LTC.lib` / `LT1006` substitution blocker, so structural reach is not mislabeled as a numerical pass. |
| P5 | LT1014 | 32 / 14 | 12 | 0 | **Done.** The physical palette part is one shared-rail/four-channel PDIP-14. Official LT1014/A/D symbols expose one five-terminal channel without package/unit identity and netlist `LT1013` from `LT1013.sub`, so they map to the hidden logical-channel contract and all 14 rows retain a source-model-substitution blocker. The former five-row clean estimate is retired by the exact replay. |
| P6 | ADTL082 | 22 / 12 | 9 | 0 | **Done.** One truthful production R-8 SOIC face and one shared-rail dual engine card remain distinct from the official five-terminal logical source symbol. All 12 rows retain the exact `ADI.lib` / `ADTL082` source-model-substitution blocker. |
| P7 | OP747 | 24 / 9 | 6 | 0 | **Done.** One truthful production R-14 SOIC face and one nonstandard-pin shared-rail quad engine card remain distinct from the official five-terminal logical source symbol. All nine rows retain the exact `ADI.lib` / `OP747` source-model-substitution blocker. |
| P8 | LT1007 | 19 / 10 | 8 | 0 | **Done.** One truthful N8 PDIP face and one bounded physical precision-amplifier card remain distinct from the official five-terminal logical source symbols. LT1007CS truthfully records its SOIC-8 source package without borrowing the N8 face. All ten rows retain the exact `LTC.lib` / `LT1007` source-model-substitution blocker. |
| P9 | AD711 | 16 / 9 | 5 | 0 | **Done.** One truthful J-grade N-8 PDIP face and one bounded physical JFET-input precision-amplifier card remain distinct from the official package-neutral five-terminal source symbol. The symbol delegates to `AD712` in `ADI1.lib`; all nine rows retain that exact substitution blocker. |
| P10 | LT1678 | 15 / 8 | 4 | 0 | **Done.** One truthful production SOIC-8 dual and one bounded shared-rail engine card remain distinct from the official five-terminal logical source symbol. All eight rows retain the exact `LTC2.lib` / `LT1678` model-substitution blocker. |
| P11 | AD8541 | 19 / 7 | 4 | 0 | **Done.** One truthful production R-8 SOIC face and one bounded rail-to-rail single-amplifier card remain distinct from the official five-terminal source symbol. The source symbol can be explicitly bound to exact `AD8541ARZ`, but never silently acquires R-8 instead of RJ-5/KS-5. All seven rows retain the exact `AD8541.lib` / `AD8541` model-substitution blocker. |
| P12 | AD8602 | 16 / 7 | 4 | 0 | **Done.** One truthful production R-8 SOIC face and one bounded shared-rail dual engine card remain distinct from the official five-terminal logical source symbol. The symbol identifies neither channel nor package and therefore cannot bind to the whole dual; all seven rows retain its exact `AD8602.lib` / `AD8602` substitution blocker. |
| P13 | ADA4522-1 | 21 / 5 | 1 | 0 | **Done.** One truthful production R-8 SOIC face and one bounded high-voltage zero-drift engine card remain distinct from the official five-terminal logical source symbol. Exact `ADA4522-1ARZ` selection may bind the package; RM-8 cannot. All five rows retain the exact `ADA4522-1.sub` / `ADA4522-1` substitution blocker. |

The larger residuals `opamp2` (443 instances), `universalopamp2` (320), generic
`opamp` (292), `bv` (902), and `sw` (761) are simulation abstractions, not
orderable parts. They deserve separate behavioral-import lanes and schematic
symbols, but no purchasable face or BOM identity. Exact-name real-part work must
not be used to smuggle those abstractions in as fake packages.

**UniversalOpamp2 deterministic Level-2 slice implemented 2026-09-27.** The
current official five-pin symbol now maps to a package-neutral native engine
model with finite Avol/GBW, slew, output-current and rail limits, offset and
effective differential input resistance. `Rin` is translated through the source
subcircuit's four `2*Rin` rail-return legs; it is not copied as though it were
already the differential resistance. On the exact fixed corpus, all 332 instances
across 159 rows are structurally mapped; 321 instances across 148 rows are
deterministically executable. The 11 blocked instances remain explicit: nonzero
noise parameters, three identity-changing `Value` records, repeated parameters,
and two unresolved constants. Under the directly stated predicate
`unmapped.length === 0 && losses.length === 0`, whole documents rise 127 -> 151
(+24); zero-unmapped documents rise 2,041 -> 2,155 (+114). These current numbers
supersede the earlier approximate 320-instance label but do not rewrite older
harness-specific historical counters. Levels 1/3/4, generic `opamp`/`opamp2`,
noise execution and transistor/macromodel equivalence remain separate work.

P1–P13 are complete. On the current importer, exact replays of the same 8,280
rows map all 15 LT1678 instances across eight rows, all 19 AD8541 instances
across seven rows, all 16 AD8602 instances across seven rows, and all 21
ADA4522-1 instances across five rows. The final slice makes one additional
document free of unmapped symbols; after P13 the current document-pin counter
is 2,373, while the stricter zero-loss total remains 119
because every mapped channel truthfully retains its external macro-model
dependency. These
current counters are not substituted into older historical campaign counters whose importer and
accounting surfaces differed.

The already-real LT1001, ADP7118 and LT1763
bridge precedes it and deliberately refuses LT1001S8 and contradictory/unknown
fixed-output names. LTspice 26.0.2's official `OP07.asy` visibly says OP07 but
its `SpiceModel LTC.lib` / `Value2 LT1001` pair changes the generated netlist.
The importer therefore retains the editable OP07 identity and pins while adding
a named source-model-substitution blocker to every such instance: structural
reach improves, but none of these rows becomes a numerical OP07 oracle merely
because Brickwright now has a more faithful physical OP07 card. After every
landed slice, rerun this same fixed report and
record both structural deltas and the smaller subset that becomes numerically
judgeable; the measurements, not this initial ordering, choose the next part.

## X1.8 — SMD physical workflow and PCB usability

**First slice implemented 2026-09-27.** Explicit SOIC-8→DIP-8,
SOIC-14→DIP-14 and TSOT-5→0.1-inch carriers make the promoted physical SMD
parts usable on breadboards without pretending their bare leads fit the hole
lattice. Carrier selection, pin-preserving seating, persistence, rendering and
BOM expansion share one contract; package-neutral source channels remain
ineligible. Native SOIC-8/SOIC-14/TSOT-5 land patterns make the same bare parts
placeable in the existing PCB projection.

Remaining work, in order:

1. **Implemented 2026-09-27.** The real browser now mounts, drags and seats
   one SOIC-8, SOIC-14 and TSOT-5 carrier through user gestures, then places a
   separate supply post and proves a named header pin shares its destination
   breadboard strip. No direct model seating substitutes for the UI path.
2. **Implemented 2026-09-27.** Board view now exposes its BOM directly.
   Each mounted carrier family contributes vendor-neutral input-package and
   input/header-pitch fields to the BOM and CSV, plus a deterministic printable
   top-view SVG whose numbered pins use the physical sidecar order. The browser
   gate downloads the real LT1006 legend and verifies its pin 1/pin 8 labels;
   no manufacturer, orderable part, pad dimensions or board outline is invented.
3. **Implemented 2026-09-27.** All six promoted physical kinds (four
   SOIC-8, one SOIC-14 and one TSOT-5) project into fully routed generic-header
   fixtures with zero native DRC. Their exact pad/net partitions and clean DRC
   verdicts survive both KiCad and EasyEDA export/re-import. The hosted KiCad
   8+ oracle now independently runs `pcb drc` on the same six fixtures in
   addition to its existing chain/keypad controls.
4. **Implemented 2026-09-27.** Every registered pad now carries an explicit
   solder-mask expansion and solder-paste policy; SMT patterns additionally
   declare assembly technology, default side and pin-1 orientation where
   applicable. Projection preserves that contract. Native fabrication export
   now includes deterministic top/bottom paste Gerbers and a vendor-neutral
   assembly-position CSV alongside copper, mask, silk, outline and drill;
   KiCad receives the same mask/paste margins and SMT classification. THT pads
   are proved paste-free, and missing SMD policy fails the registry gate.
5. **Implemented 2026-09-27.** Every Board-view export now opens a
   deterministic fabrication preflight before it can download. The shared
   report blocks open outlines, any danger DRC and projected or imported
   unfinished nets; discloses round drills, slots, plated/unplated totals,
   copper-layer stack and generator/source/export provenance; and keeps the
   download disabled until the exact ready board is explicitly acknowledged.
   The real browser proves the button is disabled before acknowledgement and
   then downloads and parses the shipping EasyEDA board file.
6. **Implemented 2026-09-27.** A selected package-neutral device now offers an
   explicit reviewed order-code choice; no package is inferred from its
   schematic pins. The initial allow-list is `LT1001CN8`, `OP07CPZ`,
   `OP27EPZ`, `LT1007CN8#PBF`, `AD711JNZ`, `ADP151AUJZ-3.3-R7`,
   `ADP7118ARDZ-5.0-R7` and `LT1763CS8-5#PBF`. Binding expands the physical
   terminals, retains source-model blockers and existing wires, and persists
   the exact user-selected order code through save/load, BOM CSV, board
   projection, EasyEDA board round-trip and the assembly-position CSV. Exact
   output voltage is part of the fixed-LDO authority. Multi-channel logical
   symbols, other voltage grades, LT1006 without a reviewed exact procurement
   identity, already-physical palette parts and forged stored metadata remain
   ineligible by name.

Acceptance is an end-to-end saved circuit and generated board that reopen with
identical terminal partition, carrier choice and package variant, pass native
DRC and the independent KiCad oracle, and export a complete deterministic fab
set. A pretty board image alone is not acceptance.

Exact post-implementation replay at CUI `005815ec` confirms all 126 OP07
instances across 79 rows mapped and all 126 received that blocker. Sixty-three
rows have no other unmapped symbol, while zero are newly clean. Whole-document
pin completeness rises 2,195 -> 2,262 (+67); lossless projections stay 119,
numeric eligibility stays 76, and declared-analysis eligibility stays 83.
Paired completeness/components/net partitions fall 68/51/67 because paired
SPICE still names LT1001 where the ASC requests OP07. Those declines are the
expected representation mismatch and must not be smoothed into a match.

Exact post-implementation OP27 replay at CUI `f1da46a` confirms the distinction
between target reach and safe reach. The source has 48 apparent OP27 instances
across 25 rows, but three instances in one row arrive through the unsafe
`lib\\lib\\sym\\ZZZ\\OpAmps\\OP27` library path and remain refused. All 45
instances under the verified `opamps/op27` identity map across the other 24
rows; 18 of those rows then have no other unmapped symbol. Six would otherwise
be projection-clean, but every mapped instance correctly retains the official
symbol's `SpiceModel ADI.lib` / `Value2 OP27` substitution blocker, so zero rows
become numerically eligible. Whole-document pin completeness rises 2,262 ->
2,280 (+18); lossless projections remain 119, numeric eligibility remains 76,
and declared-analysis eligibility remains 83. The result is useful editable
identity and a real palette model, not a false claim to execute ADI's macro-model.

The next-source preflight already found a load-bearing refusal: LTspice 26.0.2's
`ADP151-2.85.asy` is byte-identical to `ADP151-1.1.asy` (SHA-256
`552c7d43e0e1940a680018c37d766dd963a7b5351f53bf48de4bd275ff15718a`)
and declares `Value ADP151-1.1` / `T=100K`. A 2.85 V importer must not infer
voltage from that filename or silently accept the corrupted built-in default.
The other audited ADP151 fixed-output symbols use a non-contiguous 1/2/3/5
subcircuit interface and their own exact value-selection parameter. Package
authority remains a separate data-sheet/part-number decision; four electrical
symbol pins are not evidence for a four-lead purchasable face.

Exact post-implementation ADP151 replay at CUI `2798d9e` maps 11 safe
instances across 11 rows (ten distinct internally consistent fixed-output
symbols) and deliberately leaves the corrupt 2.85-V row refused. Ten mapped
rows have no other unmapped symbol. All 11 retain the exact
`ADP151-x.x.sub` / voltage-selector dependency as a source-model-substitution
blocker, so zero rows become lossless or numerically eligible. Whole-document
pin completeness rises 2,280 -> 2,290 (+10); lossless projection stays 119,
numeric eligibility stays 76, and declared-analysis eligibility stays 83.
Paired completeness/components/net partitions each fall by 11 because the ASC
now names Brickwright's native ADP151 while the paired SPICE deck still invokes
the external macro-model. That is an exposed representation mismatch, not a
regression to smooth away. The physical palette part is separately constrained
to Analog Devices' AUJZ TSOT-5 order codes; LFCSP/WLCSP parts do not borrow it.

Exact post-implementation LT1006 replay at CUI `ee8b8407` maps all 45
instances across 28 rows. Twenty rows then have no other unmapped source
symbol; three of the remaining rows still depend on LTZ1000A, `bi`, or 4N25.
Every mapped instance retains the exact official `LTC.lib` / `LT1006`
source-model-substitution blocker, so zero rows become lossless or numerically
eligible. Whole-document pin completeness rises 2,290 -> 2,315 (+25), while
lossless projection, numeric eligibility, and declared-analysis eligibility
remain 119/76/83. Paired completeness/components/net partitions fall
23/12/23 because the ASC now names Brickwright's bounded native LT1006 while
the paired SPICE deck still invokes the external macro-model. That honest
representation mismatch is not a solver regression or a numerical match.
Plain LT1006/LT1006A symbols remain package-unspecified; only the audited S8
symbol carries the full SOIC-8 physical terminal set, including the unmodelled
supply-current-set pin 8.

Exact post-implementation ADTL082 replay at CUI `67dcb103` maps all 22
instances across 12 rows. Nine rows then have no other unmapped source symbol,
and ten documents become fully pinned. Every mapped instance retains the exact
official `ADI.lib` / `ADTL082` source-model-substitution blocker, so zero rows
become lossless or numerically eligible. Whole-document pin completeness rises
2,328 -> 2,338 (+10), while lossless projection, numeric eligibility, and
declared-analysis eligibility remain 119/76/83. Paired completeness/components/
net partitions fall 8/6/8 because paired SPICE still invokes the external ADI
macro-model while ASC now exposes Brickwright's bounded logical channel. This
is an honest representation mismatch, not numerical equivalence. The palette
part is separately the real shared-rail R-8 SOIC dual; the source symbol remains
package-neutral and cannot borrow that face.

Exact post-implementation OP747 replay at CUI `2448e6b` maps all 24 instances
across nine rows. Six rows then have no other unmapped source symbol, and eight
documents become fully pinned. Every mapped instance retains the official
`ADI.lib` / `OP747` source-model-substitution blocker, so zero rows become
lossless or numerically eligible. Whole-document pin completeness rises 2,338
-> 2,346 (+8), while lossless projection, numeric eligibility, and
declared-analysis eligibility remain 119/76/83. Paired completeness/components/
net partitions fall 6/4/6 because paired SPICE still invokes the external ADI
macro-model while ASC now exposes Brickwright's bounded logical channel. This
is an honest representation mismatch, not numerical equivalence. The palette
part is separately the production R-14 SOIC quad with the data-sheet's unusual
channel order; the package-neutral source symbol cannot borrow that face.

Exact post-implementation LT1007 replay at CUI `8ea8e33` maps all 19
instances across ten rows. Eight rows have no other unmapped source symbol and
nine documents become fully pinned. Every mapped instance retains the official
`LTC.lib` / `LT1007` source-model-substitution blocker, so zero rows become
lossless or numerically eligible. Whole-document pin completeness rises 2,346
-> 2,355 (+9), while lossless projection, numeric eligibility, and
declared-analysis eligibility remain 119/76/83. Paired completeness/components/
net partitions fall 8/5/8 because paired SPICE still invokes the external LTC
macro-model while ASC now exposes Brickwright's bounded logical channel. This
is an honest representation mismatch, not numerical equivalence. The palette
part is separately the production N8 PDIP; LT1007CS records SOIC-8 provenance
without borrowing that face, and the plain/A symbols remain package-neutral.

Exact post-implementation AD711 replay at CUI `49fe759` maps all 16 instances
across nine rows. Five documents become fully pinned. Every mapped instance
retains the official symbol's `SpiceModel ADI1.lib` / `Value2 AD712`
source-model-substitution blocker, so zero rows become lossless or numerically
eligible. Whole-document pin completeness rises 2,355 -> 2,360 (+5), while
lossless projection, numeric eligibility, and declared-analysis eligibility
remain 119/76/83. Paired completeness/components/net partitions fall 4/3/4:
the old counts received false credit by omitting AD711, while the ASC projection
now truthfully exposes a bounded native AD711 channel and the paired SPICE deck
still invokes AD712. This is an exposed representation mismatch, not numerical
equivalence. The palette part is separately constrained to the production JNZ
N-8 PDIP and the historical JN/KN N-8 names; RN-8, Q-8, and H-08A packages do
not borrow its face.

Exact post-implementation AD8602 replay at CUI `b2e3d31` maps all 16 instances
across seven rows and makes four more documents fully pinned
(2,368 -> 2,372). Every mapped instance retains the official symbol's
`SpiceModel AD8602.lib` / `Value2 AD8602` source-model-substitution blocker, so
projection lossless, numerical eligibility, and declared-analysis eligibility
remain 119/76/83. Paired completeness/components/net partitions each fall by
four (6,394/4,751/6,368 -> 6,390/4,747/6,364): the old counts omitted AD8602,
while the ASC projection now exposes a bounded logical channel and the paired
SPICE deck still invokes the external macro-model. That is an exposed
representation mismatch, not numerical equivalence. The palette part is
separately constrained to reviewed R-8 production order codes; RM-8 does not
borrow its face, and the package-neutral source channel cannot invent A/B
identity or bind to the whole dual.

Exact post-implementation ADA4522-1 replay at CUI `0e4cbb7` maps all 21
instances across five rows and makes one more document fully pinned
(2,372 -> 2,373). Every mapped instance retains the official symbol's
`SpiceModel ADA4522-1.sub` / `Value2 ADA4522-1` source-model-substitution
blocker, so projection lossless, numerical eligibility, and declared-analysis
eligibility remain 119/76/83. Paired completeness/components/net partitions
each fall by one (6,390/4,747/6,364 -> 6,389/4,746/6,363): the old counts
omitted ADA4522-1, while the ASC projection now exposes a bounded native
logical channel and the paired SPICE deck still invokes the external model.
That is an exposed representation mismatch, not numerical equivalence. The
palette part is separately constrained to reviewed `ADA4522-1ARZ` R-8 order
codes; RM-8 does not borrow its face, and the source symbol gains the package
only through an explicit user selection.
