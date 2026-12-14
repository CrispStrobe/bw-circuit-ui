## Register wired 386DX timer tests in Circuit UI CI — DONE CANDIDATE, 2026-12-14

Owner: Codex. Branch: `integrate/wired-386dx-irq-pico2`. Base: `b5b714f2`.
Scope: add the existing IRQ editor suite to the Circuit UI source-precision
command. The registration guard currently reports the suite as an orphan.
Verify the registration guard and wired lesson tests without a browser. Keep
the exact Board pin and workflow triggers fixed.

Before the registration, the orphan and unrun-test guards both named the IRQ
suite. After registration, all 32 focused Node 22 checks passed, including
the IRQ editor, registration guards and existing wired lessons. The run
used Board `fae044dcff0ceb6ae62a9545c3e10f293f4c3638`.

## Wired 386DX timer-interrupt lesson — DONE CANDIDATE, 2026-12-14

Owner: Codex. Branch: `feat/wired-386dx-irq`. Base: `f52ca57`.
Scope: authored IRQ topology, bounded lesson scheduler, and Circuit
status for waiting in HLT and resumed execution. Preserve COM1, keypad
and Pico 2. Host launch is in the Brickwright IRQ app lane.

Verified 23 focused checks with exact Board `a0197c443`. The real solver
booted a reloaded 18-part, 512-wire document through vector 8 to POST 0x86.
Grounding INTR preserved a pending PIC request and produced a bounded
fault at 512 phases. No additional hosted run for the isolated candidate.

## Preserve Pico 2 language selection in the keypad supplier — DONE CANDIDATE, 2026-12-14

Owner: Codex. Branches: `feat/keypad-pico2-supplier` and
`integrate/keypad-pico2-supplier`. Base master:
`76ccb8d8b0060a3e50af38dfb45061fbbf1811db`.
Coordination: the existing `feat/pico2-circuit-language-picker` branch is
at `6235525a380f90712abc911d732521da6e5af3c7`; no associated or open PR
exists and no conflicting active lane was found. Preserve that branch.
Scope: merge its exact ExamplesBrowser change with narrow keypad supplier
`e14d901fe8058b01e33a25c832c673b2516abcbc`, add real browser qualification
for device-specific languages, and land that combined ancestor into master.
Keep both runtime changes intact, preserve the current COM1 integration,
and do not change dependency pins or workflow policy. Brickwright owns
consumer adoption. The separate Board reconciliation lane owns the
combined c584734/88aa769 producer and engine qualification.

Claim #238 was merged before implementation. The combined narrow supplier
is `ac8a1d98774287d2abf284420059e7f02f4a38cf`, with parents e14d901 and
6235525. Its ExamplesBrowser blob is exactly the original Pico 2 change;
its keypad runtime, package specification, lockfile and sidecars are
unchanged. The remaining delta adds browser qualification through the
existing examples-filter gate, without changing CI policy.

All 11 source and registration checks pass without skips. The real
ExamplesBrowser passes 16 device/language scenarios in English desktop
and German phone layouts, plus the existing layout checks and roll-call
(23 checks total). They cover Pico 2 assembly, Pico C/C++ and MicroPython,
device-change fallback, retained valid choices, actual host callback
options, refusal with no supported language including Enter, and legacy
metadata. The same browser gate rejects the old component at the named
PICO2_AVAILABLE_LANGUAGES assertion. Combined Board compatibility and
hosted integration results are recorded on the implementation PR.

## Qualify view navigation with Plate enabled and disabled — DONE CANDIDATE, 2026-12-14

Owner: Codex. Branch: `integrate/keypad-ribbon-carrier` (PR #235).
Base: `7ade52aaeedf9ac381339d7e50e38751ddec7469`.
Scope: repair the existing view-toggle browser verifier to honor the
`bw-plate-view` feature flag, and prove available views remain reachable
with Plate both disabled and enabled across its three viewport sizes.
The pristine 7ade52a browser reproduction also exposed the overflow menu
copying hidden view children into clickable commands; source review found
the same projection in the compact menu. Own
the two BoardCanvas view-menu projections so they preserve the existing
hidden property; do not change the Plate feature flag or view runtime.
The original browser run 49235361008 passed all 84 interaction scenarios
and the part-face census, then demanded clickability from the hidden Plate
control. Keep the failed receipt and reproduce the baseline. This is an
integration-only verifier and menu projection repair; keep the narrow keypad supplier
`e14d901fe8058b01e33a25c832c673b2516abcbc`, keypad runtime, workflows, and
COM1 work unchanged.

Claims #236 and #237 were merged before these changes. Chromium reproduced
the original verifier's 21 passing and two failing checks on pristine
`7ade52aaeedf9ac381339d7e50e38751ddec7469`, with its exact standalone
Board `083b98fc1085773b1c8ae6793ff0d3d4a35d35e8` source. The repaired
verifier passes all 64 checks: both flag states in phone portrait, phone
landscape and desktop, actual Board and Plate navigation, and disabling
Plate while its surface is open. The same new verifier rejects pristine
master with 62 passes and two failures for the leaked overflow command.
The original failed hosted receipt remains
[browser run 49235361008](https://github.com/CrispStrobe/bw-circuit-ui/actions/runs/49235361008).

## Seat membrane keypads through an explicit ribbon header adapter — DONE CANDIDATE, 2026-12-14

Owner: Codex. Branch: `feat/keypad-ribbon-carrier`. Isolated checkout.
Base: `a18f9bf5852f328da4c8444486051074d383fbc9`.
Scope: an explicit `keypad-ribbon-header8` carrier for `keypad_4x4`,
preserving r0–r3 and c0–c3 on an eight-pin 2.54 mm header. Own carrier
metadata, auto-seating, connector and membrane geometry, canvas rendering,
selection, persistence, BOM and assembly guidance, and focused model/browser
qualification. Keep the bare membrane nonseatable and do not invent its
ribbon pitch. No bw-parts or Board changes, dependency pin updates, COM1
paths, or workflow policy changes. Brickwright owns downstream fixture and
pin adoption in its native-app final-gates lane (#2782).

The consumer supplier commit is `e14d901fe8058b01e33a25c832c673b2516abcbc`.
Its feature parent `f99d69f009e0bd23449d20f753e7e19ef97e1627` has the
single parent `985238f943ff79dae0ad227b0faa8f7746f74925`; the follow-up
repairs the diode test's arbitrary source window using function boundaries.
That follow-up changes no runtime source; all 25 diode, keypad and test
registration checks pass without skips on the final narrow supplier.
`integrate/keypad-ribbon-carrier` merges that narrow backport into current
master while preserving the standalone Board pin and all intervening work.
No generated sidecar or dependency specification changed in the backport.

The exact consumer Board `c584734bbe72fc962e8a089b7de97614262afad9` was
explicitly source-injected for local compatibility: 130 focused and adjacent
checks passed without skips, and the production Vite build passed. The real
Chromium journey selected the carrier from the palette, dragged it onto the
board, measured all eight contacts at their holes, reopened twice, observed
key 9 press and captured release in the engine, and removed the adapter.
Negative controls cover a bare membrane, cross-package adapter, partial and
renamed pins, a gap or gutter-crossing header, another key and released input.
The old backport base's unrelated missing ST7735R German labels reproduce on
the pristine base; current master already carries that translation repair.
Hosted integration qualification is recorded on the implementation PR.
After preserving master's qualified COM1 merge, the final integration
passes 146 focused and adjacent checks plus 16 wired-386/COM1 checks,
without skips, with exact standalone Board `083b98fc` source. The real
keypad Chromium journey also passes on that combined integration.

## Qualify Circuit Editor COM1 with the exact Board package — DONE CANDIDATE, 2026-12-14

Owner: Codex. Branch: `feat/i80386dx-com1-editor` (PR #233).
Scope: update the standalone editor's development Board pin, npm lock
and runtime provenance to the COM1 candidate `083b98fc`. Qualify the
actual saved-circuit COM1 round trip in the existing source-precision
job. Keep Brickwright's app pins and all workflow policies independent.

Verification: npm installed the exact git package and regenerated the lock.
The installed runtime digest matched the independent source checkout.
All 21 focused tests passed, including a real Circuit reload, UTF-8
echo, Stop, a severed COM1 wire, and the original POST lesson. Vite built
the standalone page. A browser-free DOM probe opened the built COM1
route, pressed Run, echoed Z and ignored X after Stop. Hosted
[test and source-precision checks](https://github.com/CrispStrobe/bw-circuit-ui/actions/runs/49222754593) passed on the exact candidate.

## Atomic COM1 terminal input — DONE CANDIDATE, 2026-12-14

Owner: Codex. Branch: `feat/i80386dx-com1-editor` (PR #233).
Scope: let the Controller queue an entire UTF-8 line atomically across
the existing COM1 scheduler and hook. Keep the byte API and queue limit.

Verification: six editor tests passed, including atomic overflow refusal
and a successful byte submission into the remaining queue space.

## Wired 386DX COM1 in the Circuit Editor — DONE CANDIDATE, 2026-12-14

Owner: Codex. Branch: `feat/i80386dx-com1-editor`. Isolated checkout.
Base: `3d6bbe45b992da3e229206edaa9cac6f5cb5fd4a`.
Scope: the wired 386DX document and scheduler, CircuitDesigner integration,
standalone lesson route and serial widget subscription cleanup. Add a COM1
document profile and host terminal bridge plus focused tests. Reuse the
Board factory and optional echo ROM factory supplied by the host. Keep
the installed Board pin, Brickwright app, and existing POST lesson fixed.

Verification: five editor contract tests passed. A headless probe used
the exact Board candidate `083b98fc` and the editor scheduler with a
serialized PGA/COM1 document. It echoed 0x41, NUL, and 0xFF; a cut UART
data wire faulted, and silent detachment dropped queued input. The stock
lesson still halted at 135 phases with POST 0x5A. Edited JSX parsed.
Full standalone browser qualification and the Brickwright host wiring
await supplier adoption.

## Repair Circuit Editor qualification for the wired 386DX — DONE CANDIDATE, 2026-12-14

Owner: Codex. Worktree: isolated sparse checkout. Base: `b466716b2ac9a4d13ae500acf1fece15a79f8985`.
Scope: Continue PR #232 at `9d1e8d7`. Fix the failed simulation and API
contracts and missing 386DX and TFT palette translations. Reconcile the
micro:bit breakout's three SPI contacts between the registered board,
local editor sidecar and the pinned bw-parts source. Exclude app pins
and unrelated hosted policy.

The hosted failures reproduced against the pinned engine and catalogue.
The BoardImpl method guard stays intact, with 386DX methods verified on the
actual lesson runner. The green-flag test now proves that ownership and the
electrical-clock restart. The two palette additions have German coverage.
The original ten breakout terminals still match bw-parts exactly. The
three V2 SPI contacts are checked against the installed engine and editor
art, and catalogue sync preserves the expanded drawing and sidecar.
All 378 focused tests and 82 board preset and geometry tests passed.
Brickwright's own evidence check accepted board run 49164469396.

## Qualify the wired 386DX in the standalone Circuit Editor — DONE CANDIDATE, 2026-12-13

Owner: Codex. Worktree: isolated sparse checkout. Base: `c823bb1d9e7cc7fc2050e0a093d93bf56d8d8640`.
Scope: Continue `ec7e779` on its branch. Advance the editor's development
Board package and runtime provenance to the exact source-qualified
`417569fcb`, add a standalone lesson entry, and verify both supplier
packaging and authored circuit execution. Exclude Brickwright dependency
pins, independent CI policy changes, and secondary machine routes.

The standalone editor can open and run the lesson at `/?lesson=386dx`.
The exact Board package passed the runtime tree provenance check. All 112
focused and registration checks passed, and Vite built the production app.
A browser-free DOM probe loaded that bundle, clicked Run, read POST 0x5A,
then loaded a circuit with the ROM wire removed and read FLOATING at H12.
Both net solvers passed the authored wire proof. A live display engine was
outside this probe.

## Execute the wired 386DX lesson from the Circuit Editor — DONE CANDIDATE, 2026-12-13

Owner: Codex. Worktree: isolated sparse checkout. Base: `e459ced0cae12dd28358bcd64c8e0767657dc08f`.
Scope: Continue `759fa6c` with an opt-in wired 386DX lesson runner in
CircuitDesigner. Own the editor Run/Stop routing, bounded run and receipt,
and focused tests. Reuse the authored-document adapter and accept the
host's board factory. Exclude host pins, arbitrary CPU circuits and unrelated
simulator clocks or Instruments defaults.

The injected runner uses the Circuit Editor's live topology on Run and
reports POST or the solver fault beside the canvas. Stop and edit replacement
cancel pending work. 102 focused tests and nine registration checks passed
with bw-board `417569fcb`. The real scheduled path halted at 135 phases
with POST 0x5A, reported 0x59 after a POST rewire, and surfaced the H12 fault.
No browser run or Brickwright host activation was performed.

## Exchange authored 386DX lesson wiring — DONE CANDIDATE, 2026-12-13

Owner: Codex. Worktree: isolated sparse checkout. Base: `b99bfd10352e69e509a114cce9cfc20522cea438`.
Scope: Continue editor PGA candidate `40160d8` on its branch. Own a
versioned wired-lesson adapter, the rendering and passthrough of its four
fixture blocks, and an opt-in headless save/load/run proof. Validate part
identity and deliver the exact authored pin-to-pin wires to the provided
Board factory. Exclude app pins, arbitrary hardware topology and launch UI.

The editable 324-wire lesson survived the Circuit JSON round-trip. Both
solvers halted after 135 phases with POST 0x5A, reported 0x59 after two
POST wires were swapped, and faulted at H12 after the ROM data wire was
cut. All 89 focused tests passed against the active Brickwright board pin.

## Intel386 DX PGA-132 editor package — DONE CANDIDATE, 2026-12-13

Owner: Codex. Worktree: isolated sparse checkout. Base: `985238f943ff79dae0ad227b0faa8f7746f74925`.
Scope: An original Intel386 DX PGA-132 wiring-only palette and canvas part
derived from the verified bw-board pin contract `8c43aa5f9`. Own the local
sidecar and generated drawing, its generator and provenance, and only the
palette, terminal-preserving engine passthrough, art registry, and focused
Circuit tests needed for placement, wiring and round-trip. No CPU execution,
PGA seating on a standard breadboard, adoption pins, or host UI changes.

The original top-side diagram exposes 124 coordinate-named terminals and
depicts eight unwireable NC pads. Placement, visual bounds, indexed art,
netlist construction and JSON round-trip passed 86 focused tests against
Brickwright's current bw-board pin `08957c5df`. The library's older
development engine separately reports the pre-existing missing ST7735R
palette model. Artifact regeneration matched the verified producer pinout,
and reviving saved NC terminals failed the new regression. No browser
or full hosted suite was run. The part is explicitly wiring-only until
the editor can launch the phase-stepped runner.

## CP1 connector qualification with the collapsed instruments panel — DONE, 2026-12-09

Owner: Codex. Base: `f4f8b3153983cb9817caacd7a87ed943e3a8b2c5`. Scope: the CP1 connector browser
journey opens Instruments explicitly before bench help and ROM interactions.
The full connector journey passed on shared Chromium 151.0.7922.34.
Hosted follow-up: distinguish the breadboard fixture and the part-to-board map
from BoardImpl receivers in source. The method-existence canary and 102
focused seating checks pass.
The upstream CARDIAC browser journey also now opens the instrument panel
when needed. Its complete shared-Chromium run passed.

## Flyback rule: series chains and coils nothing switches — DONE CANDIDATE, 2026-12-03

Owner: Circuit Check review requested by CrispStrobe. Branch:
`fix/circuit-check-remaining`. Base: `b330e9a`.
Own: Rule 3 (`missing-flyback`) in `src/model/drc.js` and its tests in
`test/drc.test.js`.
- A diode across the SERIES CHAIN a coil sits in counts (a motor drawn with its
  winding inductance as a separate inductor: pc26-motor-clamp's one diode spans
  both and both were flagged).
- A bare `inductor` is a load only when something switches its current (a
  transistor, a switch, an MCU pin, a relay contact on its chain's ends): an RL
  filter or step driven by a source (pc52, pc89) is not. A switched coil whose
  switched node carries a capacitor is a tank or choke (lab-lc-oscillator, the
  reflex and preamp radios), not a spike. An end on a supply net never counts
  as switched (lab-rf-preamp-radio's choke shares the +9 V rail with another
  stage's collector).
- Relay coils are read from `coil_a`/`coil_b` explicitly; a TIP120 or other
  driver kind on the coil's chain makes the finding `danger`, as an NPN did.
Measured over every Brickwright bench: missing-flyback 30 -> 22 findings, all
of them the deliberate 33-inductive-no-flyback lesson (11 bench files x
motor + inductor) and none new. lab-bicolor-polarity's real fault (its diode
sat across the button, not the coil) is fixed in sb3-creator.

## Circuit Check false positives on seated benches — DONE CANDIDATE, 2026-12-03

Owner: Circuit Check review requested by CrispStrobe. Branch:
`fix/circuit-check-seated-false-positives`. Base: `652b7bf`.
Own: `classifyRunPins` lead filter (`isNonGpioLead`) in
`src/model/simulation.js`; Rules 3 and 8 in `src/model/drc.js`; their tests in
`test/simulation.test.js` and `test/drc.test.js`.
1. The run arming set VCC, GND, RST, XTAL1/XTAL2 (and Arduino/Pico supply and
   reset leads) quasi-high like port pins; the no-program demo blink then
   pulled the VCC lead low ("short circuit" danger). Non-GPIO leads are never
   armed or blinked.
2. `mcu-power-pins` counted drawn wires only, so a seated chip powered through
   strips and hole jumpers was told its VCC/GND were not wired. It now reads
   the lead's net (see 4).
3. `missing-flyback` documented the L293D exemption but never applied it; a
   load on an `h_bridge`/`l293d` output with clamp diodes is now protected
   (`h_bridge` with `clampDiodes: false` still warns, as the engine models it).
4. `runDrc` built its own net map (last wire or strip wins, no union), so a
   seated part and a component wired to it landed on different nets
   (pc25-relay-isolator's own flyback diode went unseen). It now reads
   `circuit.resolvedNets`, the union the engine solves; the old map remains
   the fallback for callers without it.
Companion: bw-board `fix/idle-quasi-pins-not-driving` (the engine warning).

## Workflow checkout census scalar classification — SOURCE CANDIDATE, 2026-11-28

Owner: Brickwright CrispBASIC integration lane, requested by CrispStrobe.
Branch: `fix/ci-checkout-scalar-census-20261128`.
Base: `659431ce46a7b6d4ae472182b069ec301aee0df3`.
Scope: `scripts/ci-workflow-inputs.mjs`, its existing
`scripts/ci-sibling-pins.test.mjs` controls, and this lane record.

Brickwright's exact candidate `8918704a62ba0a5534ed12ec334456c73933a82d`
exposes a false checkout classification: a JavaScript `repository:` property
inside a workflow `run: |` heredoc is script data. Distinguish YAML block
scalar bodies from mapping fields while retaining original source lines,
strict external checkout SHA validation, unsupported-syntax refusals,
duplicate-ref controls and raw-clone checks inside executable scripts.

Qualify literal/folded scalars, modifiers, inline sequence keys, dedented real
checkouts and negative mutations, then run canonical hosted checks before
normal PR landing. Consumer adoption copies the qualified standalone tool
byte-for-byte and records its exact producer commit in the consumer lane.
This tooling repair does not move runtime package or CI sibling pins.

Implementation candidate: checkout field discovery now uses a scalar-aware
line view; full-SHA admission, duplicate-ref handling, raw-clone inspection and
transitive script inspection remain unchanged. The original scanner reproduces
the service-worker metadata failure. Seven focused in-memory tests pass after
the repair, including eighteen literal/folded/header/modifier combinations,
strict checkout negatives, raw clones inside the same scalar and the actual
Brickwright workflow. Existing canonical checkout/duplicate-ref tests are
included. Hosted qualification is pending; local probes are not hosted CI.

Review correction before adoption: the first scalar-only candidate could
misclassify a block-looking line inside a valid multiline quoted YAML value.
The revised census fails closed on unsupported multiline quoted YAML scalars,
recognizing quoted node starts in block and flow contexts, quoted keys,
anchors/tags and escapes. Ordinary apostrophes and shell quotes in plain
values remain data. Seventeen negative and fourteen positive YAML fixtures were
independently parsed with PyYAML 6.0.3; all retain a real checkout. Nine focused
tests now pass, including the exact service-worker reproduction and prior pin,
duplicate-ref, raw-clone and invoked-script controls. Canonical hosted checks
and consumer whole-workflow verification remain required before adoption.

## CARDIAC Lab — REVIEW CANDIDATE, 2026-11-26

Default-branch claim publication is pending review. Automatic approval review refused direct default-branch pushes; implementation remains isolated on the feature branch until approval.

Owner: Brickwright CARDIAC implementation lane, requested by CrispStrobe.
Isolated branch: `feat/cardiac-lab-20261126`.
Base: `ee2b4127a88f1b308f8d749cae4d7c1db1deae9e`.
Scope: Original CARDIAC plus Brickwright I/O adapter part, palette/terminals/geometry, active-Board controls, program persistence and machine handoff, night-light demo and focused source/browser verification.

Companion package boundaries: Brickwright, bw-board, bw-circuit-ui and
sb3-creator. Preserve all unrelated CP1, Microtronic, KIM and other work.
One authoritative machine and simulation clock; original CARDIAC opcode order.
Modern circuit I/O is explicitly identified as a Brickwright extension.
Independent code, lesson text and artwork; comparison implementations are
references, with license and semantic differences recorded. No historical
manual assets or incompatible emulator code are imported.

Qualify decimal overflow/shift/branch/input boundaries, source-to-memory
correspondence, actual circuit I/O, execution ownership, incomplete-source
persistence, and desktop/narrow browser operation. Upstream changes are
qualified before exact downstream adoption; local checks are not hosted CI.

Implementation candidate: original connector SVG/sidecar, English/German compact
controls, explicit manual-card versus circuit-sample actions, decimal input and
output trays, program persistence, host clock/save notifications, and a wired
potentiometer/resistor/LED night-light. CARDIAC gallery entries retain their
decimal target without an MCU bench transform. No second interpreter or clock.

Local qualification: 85 focused, adjacent CP1/Microtronic/KIM, geometry, gallery
and provenance checks pass without skips; production Vite build passes. Actual
CircuitDesigner interactions pass on Chromium 158.0.8127.0 at desktop and 390px,
including empty-input wait, manual cards, explicit voltage sampling, physical
LED output, pause/step/restart, save/load, accepted host-save notifications,
independent machines and 32 transformed terminal positions. Screenshots reviewed.

The real npm-installed Board is pinned and locked to
`0f6b38a8d6d3b15861ee7b35eda45e5db45035f2`, with runtime SHA-256
`3b5eb5ea51549df034daf2e91ed3d96668a40c8f7d0dd9560661c348ad8ff120`.
It matches the identified clean source runtime; it is not a development link.
Unrelated lock records are unchanged. The new PR browser workflow checks that
provenance before exercising the designer; hosted CI and full Brickwright
assembly/debugger/project qualification remain separate consumer gates.

## Busch Microtronic Circuits — IMPLEMENTED candidate, 2026-11-25

Owner: Brickwright Microtronic Circuits lane, requested by CrispStrobe.
Base: `e2918352c4d17ec33a6f0c7896ea74dfd8bd2666`.
Feature branch: `feat/busch-microtronic-circuits`; isolated checkout.
Own additive Microtronic palette, original connector artwork/sidecar, geometry,
Circuits controls and panel, original example, scoped tests and documentation.
Execution belongs to the bw-board behavioral device and the existing circuit
clock. The native TMS1600 firmware rewrite is deferred. No historical ROM,
manual scan, external emulator code or unrelated interface changes.
Qualify real input/output wiring, program persistence, independent instances,
run/halt/step/reset, geometry and a full CircuitDesigner browser journey.

Implementation: original connector/sidecar and 4×6 keypad, active-Board panel,
canonical program persistence, local program files, wired switches/LED/clock
example, English/German controls and scoped responsive layout. The panel reuses
the shared simulation clock and preserves an accepted RUN on Build→Sim.
Structural Build edits reset runtime; saved programs survive. Local checks:
102 focused tests pass, production Vite build passes, and the full designer
browser gate passes on Chromium 158.0.8127.0 (including desktop/390px review,
real I/O, editor rerenders, save/load, independent trainers and 88 transformed
contact checks). Board candidate tested via sibling package link; exact package
qualification followed with the published package below. Full Brickwright
qualification remains the consumer lane's work.

Installed-package qualification: Board is pinned and locked to
`5245f882709b975e0712a9517abceff6b4cd83cc`. Its runtime SHA-256 is
`2e654982952125bbc5bd7248c4b256ea633beaab78cb932688fcd19270fb66f1`,
computed from the identified clean source tree and matched against the real
npm-installed package (no symlink). All 109 focused/provenance/capability checks
pass with no skips, and the complete Microtronic browser gate passes again
against that installed package. No runtime changes were needed for qualification.

Concurrent CP1 integration: combined the published Microtronic candidate
`29aa4f0bf7cba6bdb66fe3c215e6bf9961b66e39` with master
`11532a80eee13b7dad4451e167dc6780bd546ea0`, retaining its compact machine bench,
bundled-monitor help and collapsed custom-ROM override. The CP1 browser gate
now selects the nested Build Machine action by its accessible name and checks
the new help/override interactions. All 109 focused tests and both complete
Microtronic/CP1 connector browser gates pass on the combined tree. The latter
checks 320 transformed CP1 contacts, machine handoff and synthetic custom-ROM
refusal/import; full-host bundled-monitor execution is a separate host gate.

Hosted gate follow-up (run 45686653502, candidate c1ec54d): two stale test
readers also fail on incoming master 11532a80 with its original installed
Board ddd77e4e. The status reader included unrelated rail JSX; magnetic face
checks assumed standalone kind conditions instead of the existing grouped
readbacks. Tests now isolate the actual source statements with Vite's declared
JSX parser and execute the real magnetic renderer/input callback against Board.
All transport assertions remain. Both repaired files pass 22/22 on old and
candidate engines; 140 adjacent checks pass, with no skips. Three isolated
readback/callback/status-precedence mutants each fail their intended assertion.
No runtime, engine pin, workflow or gate exclusion changed.

## Kosmos CP1 circuit and front-panel surfaces — CLAIMED, 2026-11-24

Owner: Brickwright CP1 implementation lane, requested by CrispStrobe.
Base: `4c57f3a6458a3f385b87c2d9213d02062fe0918d`.
Feature branch: `feat/kosmos-cp1-20261124`; isolated checkout.
Own additive CP1 board/terminal/declaration/palette/render/extractor integration,
new CP1 face/model modules, original circuit fixtures and scoped tests/docs.
Coordinate shared component/model behavior with the bw-board CP1 lane.
Respect supplier-generated assets and existing package/provenance/mirror gates.
No edits to unrelated controls, solver, source analysis or other owners' hunks.

GPL code is research/oracle only, with fresh independent authorship from specs;
do not copy GPL implementation, historical ROM or manual artwork. Preserve work
incrementally on remote feature branches. Qualify real electrical connections,
shared runtime ownership, input release, display segments, save/load and browser
behavior before claiming a runnable circuit. Source checkpoints remain candidates.

Continuation 2026-11-25: the connected CP5-style teaching example exposed that
ordinary `switch` faces only select parts and Build property editing is excluded
in Sim mode. Own the narrow live-control route: a new ordinary-switch control
component and pure readback helper, additive `StimulusControls` props/rendering,
its `CircuitDesigner` binding to the existing active board/handleControlChange,
and focused behavioral/component tests plus registration. Read the actual board
control on every activation; preserve all other stimulus devices, circuit time
ownership, editable parameter defaults and existing browser gates. Coordinate
the real click-to-firmware-to-LED browser case with the CP1 browser lane.
The five actual React/control behavior checks and 49 scoped source regressions
pass; the production build passes. Controls read the active board on render
and activation, and a paused CPU holds its outputs until it resumes. Local
browser launch remains unavailable; browser qualification is recorded by the
separate CP1 gate and is not inferred from these headless checks.

Browser follow-up 2026-11-25: the connected CP5 gate exposed a clipped CP1
connector after Fit all parts. Its art is 300 by 400 world units, but hit/fit
bounds still used the 48 by 48 unknown-part fallback. Own only the additive
`kosmos-cp1` footprint in `src/interaction/hittest.js`, CP1 art/bounds/rotated
selection/fit regressions in the existing integration suite, and this note.
Preserve other part footprints and the shared fit algorithm. The browser lane
will require the complete rendered CP1 face inside the fitted viewport.
Both new regressions fail against the missing footprint and pass with the
300 by 400 entry. CP1 integration, interaction/fit, board geometry and canvas
terminal geometry pass 40/40 with no skips; the production build passes.

## One autosave record per circuit (Lite I5) — CLAIMED 2026-11-11
Owner: Lite browser-shard I-task lane (I5). Base: `9724589`. Claim and change in one PR.
Scope: new `src/model/autosave-record.js`; the two `bw-circuit-autosave` writes in `CircuitDesigner.jsx` (handleLoad and the debounced autosave); new `test/one-autosave-record.test.js` and its `package.json` test listing. No other Designer behavior.
Defect: handleLoad wrote a wire-based file without nets, the debounced autosave added `resolvedNets` to every file-owned circuit, so a remount after a load rewrote the same circuit into a second, larger record. Fix: one record builder; nets only for files that carried their own nets.

## German for design-rule findings, canvas notes and the remaining designer chrome — CLAIMED 2026-11-03

Owner: Claude (Brickwright Circuit-tab German, follow-up to #134), approved by CrispStrobe. Base: the Lite pin `64351efcf2e1b0c93a9778814646bd55fe6b628a` (#134's lane head), so the Lite pin move carries only this change and not the S040 work, which keeps its own qualification.

Own: `msg`/`args` on every `runDrc` warning in `src/model/drc.js` (English `explanation`/`fix` unchanged); new `src/i18n/drc-de.js` (German per DRC message id, engine-warning German by English shape, canvas badge and panel words), `src/i18n/canvas-notes-de.js` (declared-bench notes), `src/i18n/bom-de.js` (parts list); `lang` threaded into `DrcPanel`, `DrcOverlay`, the warnings popover, `BomPanel`, `ContextMenu`, `PartTooltip`, `InlineEditor`; German for the starter and blocked-move notes, the debugger dock tooltips, the selected-part actions, the simulation status lines, the machine loader and the board view's chrome (`strings.js`, `BoardPanel.jsx`); `?lang=de` in the dev harness; `test/drc-i18n.test.js` (fails when a DRC rule or message id has no German) and its registration. English text, test ids and data attributes are unchanged. Left English: a bus extractor's own reasons and notes, an engine refusal's reason, PCB (board view) DRC findings and fabrication check labels, part-number descriptions in the parts list, and the CSV export.

## Circuit toolbar as one scrolling row + German for palette/examples/rails — CLAIMED 2026-11-02

Owner: Claude (Brickwright Circuit-tab unification, Lite PR #1633), approved by CrispStrobe. Base: the Lite pin `4b65f15485abbc039958d8e1a8a29ac3459b75f9`, so the Lite pin move carries only this change (not the S040 work above, which keeps its own qualification).

Own: the `[data-circuit-toolbar]` row in `src/components/BoardCanvas.jsx` (one non-wrapping row; controls in `[data-circuit-toolbar-scroll]`, the ⋯ menu pinned outside it; the warnings popover portalled and fixed; the cramped-width move of panel/view navigation into ⋯ is kept), German for the toolbar labels, `PartPalette.jsx` (new `src/i18n/palette-de.js`), `ExamplesBrowser.jsx` chrome and the selectors rail / view switcher / captions in `CircuitDesigner.jsx` (lang threaded to the palette and the examples browser), `test/toolbar-row-i18n.test.js` and its registration. English text and every existing test id, aria name (in English) and data attribute are unchanged. DRC finding texts and part-number names are out of scope.

2026-10-28 grouped editor menus — SOURCE CANDIDATE, Codex Circuit menu UI.
## ESP32-4848S040 physical board and live display/input consumer — IMPLEMENTED, qualification pending, 2026-11-02

Owner: ChatGPT ESP32 board lane, requested by CrispStrobe. Base: `48f0d3d5ebb7dfdd47bb50e13ee83eac5cfec14f`. Isolated implementation branch. Companion bw-parts claim: `spec-updates/009-esp32-4848s040.md`; engine models have a separate LabWired claim. Existing face/menu work keeps its own hunks.

Own additive S040 cases only in `src/components/{BoardCanvas,CircuitDesigner,PartPalette,PartThumbnail}.jsx`, new `Esp32S040Face.jsx` and `src/model/esp32-s040-face.js`, additive `src/model/{board-geometry,circuit,simulation,declarations,infer-seated,bom,drc}.js` and `src/interaction/hittest.js` integration, generated `src/parts-data/{esp32_4848s040.json,esp32_4848s040.svg,index.js}` through the supplier sync, `docs/ESP32-4848S040.md`, focused board/face source tests and browser fixture, package test registration and this section. Use verified H1 terminals and rear-header inset. Permit 5 V board power while keeping GPIO at 3.3 V; refuse internal/nonexistent pins by name. Do not enter the legacy no-program synthetic MCU blink path.

Scope extension (2026-11-01, approved task continuation): own the bounded shared `CircuitDesigner.handleLoad` file-authority repair discovered by real S040 File → Open qualification. Arm file authority only after successful parsing and before publication; preserve invalid-file state and explicit Infer/Clear release. Own focused load-precedence/interaction regressions and the S040 real File-menu browser case, plus this section and its board documentation. Preserve other Designer behavior, generated parts, pins, and emulator qualification gates. Publish this bounded claim before implementation.

Continuation (2026-11-02): the actual PR133 interaction gate exposed a saved-file reload boundary and dishonest independent starter setup. Own only saved-file restoration and inference precedence in `src/components/CircuitDesigner.jsx`, explicit `?nopins` project selection in `src/main.jsx`, independent starter-context boundaries in `scripts/verify-interaction.mjs`, and the focused file/reload/interaction controls and board documentation. Qualify valid and empty saved files, corrupt or stale saved state, ordinary inferred autosaves, explicit Infer/Clear, and the real no-MCU starter. Preserve every existing interaction scenario, assertion, timeout, program and instrument behavior; do not weaken the 83-case roll-call or replace it with the S040-only fixture. The existing source-owned S040 face browser remains required. This is a bounded repair of failures observed in run 41370780080, not permission for unrelated Designer or demo changes.

Paint lifetime repair (2026-11-02), within the claimed S040 face boundary:
the actual clean Lite production build at
`19a4e02a22b07f3806581b90012d11a7a9a24a8d` passed 36 checks and five full
480-by-480 guest framebuffer comparisons, then failed after held-contact
Stop/Run. The debugger showed the guest pattern while the placed face was dark.
Real React 16 and React 18 legacy-root component reproductions identify an
old animation callback that schedules itself after its effect cleanup runs
inside status publication. That released owner then clears the new face.
The face now fences disposed callbacks before painting and rescheduling.

The existing required S040 browser fixture retains every prior scene and adds
eight assertions plus an unmount drain check for pending-cleanup delivery,
exactly one held-contact release, restart pixels, late retired callbacks,
ordinary later frames and single-loop ownership. All scenes pass locally;
removing only the cleanup's disposal assignment fails the new no-reschedule
assertion with one pending callback instead of zero. The source is restored
byte-for-byte after that mutation. Existing `test:boards` passes 65/65 with
zero skips. Local browser evidence uses explicit Chromium 151.0.7922.34 with
locked Playwright 1.61.1 and is provisional; all three ordinary exact-head
hosted jobs remain required. No dependency, lock, package pin, workflow,
emulator gate or Lite firmware witness changes. The failed Lite result stays
a failure until normal supplier adoption and fresh consumer qualification.


Continuation 2026-11-05: at the operator’s request the Circuit integration
maintainer carries the existing PR135 repair forward with current master. Preserve
the original source and browser fixture, all unrelated lanes and the failed Lite
result. Supplier PR135 merged as `9d7a9a260d00d3c26a77e749aec55ceddbe29a52`:
all three hosted checks passed on continuation `3f154d684506ec53d0d4e7afc5d661638576dee3`,
and post-merge CI passed. The separate Lite package adoption and actual consumer
firmware journey remain required; the original failed Lite result is unchanged.

The face consumes actual supplied emulator video and sends pointer down/move/up/cancel/unmount through typed input callbacks, with explicit coordinate transform and one owning board. Until engine/supplier support qualifies, distinguish static board placement from running emulation. Preserve existing board/solver behavior and unrelated UI hunks. No synthetic firmware image, radio/SD/audio/relay or cycle-accurate claim.

Qualify exact terminals/geometry/seating/DRC/save-load, no synthetic GPIO writes, decoder/transform controls, and Chromium pointer/mouse/touch/rotation/release behavior. Add the focused browser test after the existing verify:interaction gate without dropping any existing scenarios. All applicable source/build/hosted gates stay intact. Supplier art lands first; direct engine/bw-board/Lite adoption remains a separately qualified step.

The supplier landed at `bw-parts@d38c65091aca746df8e0cfd00b81097aa5765fb9`;
the generated JSON/SVG scoped sync has zero drift. Local `test:boards` passes
65 controls, including nine new S040 controls. The focused browser fixture
passes actual React/Designer paths for host RGBA, rotations/mirror, pointer
capture, real single-contact touch, all release paths, owner isolation,
onboard-only inference and explicit file precedence. The fixture supplies
test pixels, not an emulator qualification. The local browser is isolated
Chromium 134.0.6998.35 (Playwright build 1161), because the pinned 149.0.7827.55
download mirror returned invalid archives. No dependency/lock was changed;
the normal hosted browser gate remains required. Build and registration/
palette/index controls pass; `test:a2` passes two controls. Local
`test:render` has one pre-existing corpus failure: the unchanged claim base
also reports four undrawn solver pairs in `school-miniorgan-107056/circuit.json`.
No test was waived or changed. Local source precision has 160 passes, two
failures requiring the absent source-admitted ngspice47 oracle, and 20 skips;
the existing hosted workflow installs that oracle. Broader exact-head gates
remain required before landing.

2026-10-28 grouped editor menus — DONE, Codex Circuit menu UI.
Qualified merge: PR #131 at `4b65f15485abbc039958d8e1a8a29ac3459b75f9`.
All three checks passed at reviewed `3f1a5e2`; the independent browser
readback reports 83/83 pass, no failures or skips, and all seven required
browser/touch steps succeeded. Reviewed, CI and landed tree/parents matched.
Qualification: https://github.com/CrispStrobe/bw-circuit-ui/actions/runs/40802516708
This qualifies the supplier UI; Lite adoption and production remain separate.
Exact base `373d562b741c69a5a1dd441c4f8d0ea1053b4fd3`; branch
`lane/cui-menu-ux-20261028`. Canonical claim precedes source implementation.
Own only this entry; FileMenu presentation and BoardCanvas overflow/menu action
publication in src/components/BoardCanvas.jsx; narrow CircuitDesigner prop and
history-availability wiring; new src/components/CircuitMenu.jsx and
src/components/circuit-menu-actions.js; focused test/circuit-menu-actions.test.js;
package.json only registration of that pure test; scripts/verify-interaction.mjs
and scripts/lib/verify-scope-aperture.mjs only their five existing Open-button
accessible-name selectors (decorative emoji becomes a local SVG). No browser
scenario, expected result, acquisition, threshold or assertion is removed.
Follow-up scope, 2026-10-28: the first actual menu browser run reported all
83 scenarios, with the two PMOS import/OP scenarios failing on their shared
obsolete emoji Import locator. Also own that one accessible-name selector in
scripts/verify-interaction.mjs and its focused source control. Preserve the
PMOS fixtures, topology/OP expectations, timeouts, IDs and roll-call; no
production source change or measurement retry/waiver is included.
Touch follow-up scope, 2026-10-29: actual91 menu qualification passed all83
main browser scenarios, then the phone-portrait view-toggle check could not
find the old literal ellipsis trigger. Also own the one More-button locator
in scripts/verify-view-toggle.mjs, using its actual accessible name. Preserve
all15 reachability, width, hit-testing, all-three-view and return-path checks,
viewports, waits and assertions. No view-selection or simulation code change.
Group actual file, edit
and view commands with named icon rows, switches and accessible popup behavior.
Expose optional onEditorMenuActions descriptors with stable name, label,
location, submenu, enabled, run and checked for switches, calling current real
callbacks with existing editing, selection and undo guards. Preserve file format
IDs, import/export paths, simulations and instruments. No model/history
algorithm, solver, scope/audio panel, dependency/pin/lock, workflow, Lite,
release or deployment changes. Other owners retain their existing hunks.
Local bounded pure controls and JSX parsing only; all enabled exact-head hosted
checks and affected actual consumer/browser qualification gate source landing.
No downstream adoption is included. Canonical claims e999f3f and 61e17f7
preceded the corresponding implementation. Bounded command/navigation/file-owner/
registration controls and JSX parsing pass; four isolated menu guard/state
mutations are detected. Browser behavior and all exact-head hosted checks
remain pending, and this supplier source is not merged or adopted.

2026-10-27 scope capture-select re-render race — IMPLEMENTED (claim+change, qualification pending), x86/Lite source owner.
Exact base `66e3724020e795c3442f8da9a7af149dd5f74bd9`; branch
`fix/scope-capture-select-rerender-20261027`. Lite CircuitUX gate
ADC_POINT_MODE_PUBLICATION: after the selector's `input` event set "sample",
the DOM value was already "envelope" when `change` fired, so onChange never
saw the choice. A host re-render between the two events re-syncs a controlled
`<select value>` to stale state. Own exactly LANES.md,
src/components/ScopePanel.jsx (time-capture selector only), new
test/scope-capture-select.html, new test/scope-capture-select.test.js,
package.json (test:browser registration only), test/_dev-server.js (one
reserved port) and .github/workflows/ci.yml
(one added step). No gate, threshold or assertion is relaxed; default
envelope, disable-while-attached and ADC clearing are unchanged. A test-only
commit failed on hosted CI run 40471271088 (actual envelope, expected
sample; plain-selection control passed) before the fix commit.

2026-10-26 explicit junction DC package adoption — IMPLEMENTED (qualification pending), Codex circuit/instrument owner.
Exact base `1bc233c9297e03abb9b7eb603e045b4e92b0bb40`; branch
`claim/junction-dc-package-adoption-20261026`. This is the consumer return for
owned bw-board junction DC-anchor repair #710, within reference-study task1.
Merge this claim before implementation. Adopt only the exact normally merged,
fully qualified supplier revision; the supplier target remains unresolved until
that merge. Preserve the failed first study and its original supplier identities.

Own exactly five paths: LANES.md; package.json only its bw-board devDependency;
package-lock.json only the resulting canonical dependency refresh;
scripts/board-provenance.json from the installed canonical package; and
test/operating-point-reachability.test.js for public Circuit plus actual bwc op
coverage of the explicit Shockley full bridge and differential-pair tail.
Preserve package.json test registration and all other owners' changes.

Require actual non-symlink installed-source identity, finite signed terminal
currents, independently predicted bridge/tail readings and conservation, with
unchanged Circuit state after operatingPoint. Use only the supplier's admitted
explicit diode/LED/NPN domain; preserve disconnected/unsupported refusals.
Retain existing installed-package provenance and CLI controls, and require every
enabled exact-head CI job, including affected real-browser qualification, before
matched normal merge. Hosted qualification must not silently omit ngspice.

No Board source/model law, importer/exporter, GUI, measurement transforms,
solver budgets/tolerances, workflows, corpus, other dependency, Lite file/pin,
physical-accuracy, release or deployment change. Lite adoption is a separately
claimed compatible Board+CUI package transaction after this consumer qualifies.

Claim #123 merged at178d9764046a8b0ee0708a6d5538a06f74b99b74 before this
implementation. Adopt qualified, normally merged bw-board
`dfa4be8eff4cef22462ac508a67da5f706f7d72d` from repair #710. The source runtime
fingerprint is derived from its clean, tree-identical checkout; actual installed
non-symlink package identity, public Circuit and CLI behavior, and the full real
browser suite remain required in this candidate's hosted qualification. The
supplier preserves physical junction GMIN and existing numerical bounds; its
matched ngspice reference explicitly ties zero-resistance BJT substrate to the
collector instead of accepting an unintended grounded-substrate shunt.
No current consumer, physical-accuracy or deployment claim follows from the pin.

2026-10-25 ideal ADC view of actual point captures — IMPLEMENTED (qualification required), Codex circuit/instrument owner.
Exact base `408c179a9bf5ffc28a4626e9ff5a78fc35cdc671`; branch
`claim/scope-digitizer-view-20261025`. Ordered campaign step5 follows the
bounded LM741 assessment and qualified meter-current authority repair in
owned bw-board. Merge this claim before implementation. Consumer adoption is
one later coordinated Board+CUI package wave, not part of this source claim.

Own exactly LANES.md, new src/model/scope-digitizer.js,
src/model/scope-csv.js, src/model/measurement-receipt.js,
src/components/ScopePanel.jsx, src/i18n/strings.js, bin/bwc.mjs,
new test/scope-digitizer.test.js, test/cli-measure.test.js,
scripts/verify-interaction.mjs and docs/CLI-INSTRUMENTS.md. The bounded hosted
proof repair also owns package.json only to register the new test in the
existing npm test command, and test/scope-timebase.test.js only to preserve
attachment/rate/probe/reference checks while admitting explicit timeCapture
and forbidding ADC-view settings from causing probe reattachment.
Add one opt-in deterministic ideal uniform ADC reconstruction view of genuine
voltage point samples. Expose primary time acquisition envelope (unchanged
default) or sample only while no primary channel is attached; never auto-switch
an existing capture. Keep one physical input probe per primary channel.
ADC view settings must not reattach a probe, advance time or modify raw rings.

Use explicit finite input range and 1–16 bits, endpoint levels N=2^bits-1,
nearest decision with exact half ties upward, and correctly rounded binary64
reconstructions. Exact rational comparisons or exactly upward-rounded cuts
must distinguish adjacent binary64 inputs, including offset/negative thresholds.
Refuse nonrepresentable grids; retain gaps, raw signed zero, finite code0 and
explicit below/above clipping. State the ideal reconstruction/rounding bound
without claiming hardware ADC accuracy, noise, ENOB or analog antialiasing.

One pure helper supplies modeled samples to canvas, trigger, readouts and
modeled CSV, and the same transform serves CLI batch/watch outputs. Preserve
raw values beside codes/reconstructions and bind immutable descriptor/source
clock metadata in optional receipts. Raw/default reports, CSV, meter means,
FFT/audio and solver semantics remain unchanged. Keep physical comparison
inputs distinct from an explicitly modeled display quantity.

HOLD freezes paired raw/modeled snapshots and their descriptor; disable model
edits while held. Export the held modeled snapshot, never newly acquired values
under held metadata. Board reset/restore notifications, board/channel changes,
time/count regression and actual capture refusal invalidate derived snapshots;
retain actual acquisition clock/count and do not fabricate an epoch. Validate
actual capture mode, refusing envelope/average/digital/current inputs even when
their pairs happen to match. Full scale is independent of display V/div.

Require independent integer/rational transfer controls, thresholds and adjacent
floats, representability/gap/clipping tests and named causal mutations. Actual
CLI checks must inspect raw/code/volts/CSV/receipt and unchanged no-option
behavior. Actual browser checks must select primary point capture explicitly,
exercise modeled drawing/trigger/readout/export, HOLD/reset/fault refusal,
and prove raw samples/time/probe loading are untouched by the view. Every
enabled exact-head source/browser check must succeed before matched merge.
No Board law/source, other importer, profile/budget/tolerance, source payload,
dependency/pin/lock, workflow, deployment, long-watch or physical-noise-model edit.
The package.json exception above changes test registration only, not package
versions, dependencies, peer ranges, lifecycle scripts or distribution behavior.

Claim #121 merged before implementation. Exact integer arithmetic constructs
ordered decision cuts and correctly rounded reconstruction levels; focused
controls distinguish offset/subnormal adjacent inputs, genuine code zero,
clipping, invalid grids and retained gaps. Nine source mutations are detected,
including a wrongly rounded error bound; broader independent decimal/offset
controls exposed that initial evidence gap before qualification.

CLI batch/watch outputs retain raw voltage, means and waveform comparisons,
with separately labelled codes/reconstructions. Optional CSV pairs raw and
modeled values; receipt verification requires an external expected ADC range
and resolution. The existing CLI complete-capture boundary refuses retained
gaps; a GUI-derived view may retain and explicitly export gaps. Five new actual
CLI controls and selected default paths pass. The unchanged installed-peer
provenance control is tested with its declared old package, separately from
explicit newer-engine controls; no provenance assertion or pin is weakened.

The shipping primary time view uses the same transform for drawing, trigger,
readout and CSV. It freezes the paired snapshot on HOLD and listens for actual
reset/restore notifications. Eight added browser scenarios cover an imported
bench with one loaded probe, raw/clock preservation, reconstructed triggering,
held export, reset/advance ABA, source/capture refusals and three causal served
UI mutations. Those actual browser scenarios and all enabled exact-head checks
remain mandatory; local parse and scalar controls are not browser qualification.

2026-10-25 imported measurement contract repairs — IMPLEMENTED (qualification pending), Codex circuit/instrument owner.
Exact base91d8434a79d373cef2837c137ab356356f1a3b44; branch
`lane/imported-measurement-fixes-20261025`. Claim-only merge before source edits.
This is ordered campaign step3, after the frozen current-consumer baseline and
307 distinct imported source inputs plus32 actual CLI cross-checks. Work only
in owned CrispStrobe source repositories; do not patch third-party originals.

Own exactly this ledger and these seven implementation/verification paths:
- src/importers/spice.js and test/spice-nmos-operating-point.test.js:
  admit only the existing exact Level1 PMOS model/WL domain for source-tied
  and grounded bulk as well as third-node bulk; preserve the actual fourth
  terminal/wire and remove incompatible legacy NMOS bulk flags. Preserve all
  richer-model/field/geometry refusals, source identities and current signs.
- src/model/operating-point-kcl.js and test/operating-point-kcl.test.js:
  account for a real implicit bulk current ONLY for strict Level1 NMOS with
  explicit bulkAtGround, attached to the uniquely proven physical ground net.
  Include it in both net and part sums, label derived versus physical
  observations, and retain refusal for other unknown terminals or ambiguous
  ground. Require a nonzero body-current witness and wrong-ground/omitted-body
  negatives; never hide the current to make conservation pass.
- src/model/instrument-report.js and test/cli-measure.test.js:
  validate optional authoredMaxStepSec and use the effective smaller step in
  minimum-work preflight. Preserve the default20k attempt cap, all numerical
  thresholds, sample clocks and actual integration semantics.
- scripts/verify-interaction.mjs: add named roll-call scenarios using actual
  SPICE file import and real DC-OP controls for strongly loaded source/ground
  PMOS bulk cases. Preserve every existing scenario and assert actual bulk
  connectivity plus independently predicted displayed readings.

No Board physics, dependency pins/locks/provenance, physical package face,
other importer families, workflow, solver tolerances, waveform/source rewrite,
source-payload/corpus, release or deployment changes. An explicit four-terminal
SPICE representation is not a new breadboard package or hardware-accuracy claim.
Weakly anchored cutoff/common-mode numerical witnesses are NOT grounds for
fitting ordinary model physics. The separate unsupported long passive-watch
capability needs its own bounded design and claim; no silent budget widening.
Require focused controls, load-bearing wiring/current/budget mutations, actual
CLI/ngspice exact-law checks, affected real-browser qualification, and EVERY
enabled exact-head hosted check before matched normal merge. Keep original
refusals and research limitations; no private paths or raw data in this repo.

Claim merged in #119 before implementation. Exact PMOS bulk aliases now retain
all four authored connections with incompatible implicit flags removed. Loaded
source- and ground-bulk controls agree with independent saturation/load-line
solutions and ngspice; richer-model refusals remain. A real, nonzero strict
NMOS body current is mapped only to the uniquely proven ground topology and
included in both conservation sums, with derived-versus-physical provenance.
A missing implicit-body current refuses even when its expected value is zero;
missing coverage is distinct from a present, numerically wrong current.
Authored maximum steps now tighten preflight without changing any work cap.

Focused imported-model/UI/KCL controls pass 100/100 with zero skips; three focused
budget controls include an actual CLI refusal before stream or file output.
Eleven isolated assertion mutations were detected and original source restored.
Two actual CLI imported-PMOS conservation controls pass. The interaction gate
retains its prior 73 scenarios and adds two real SPICE-chooser/DC-OP scenarios,
checking actual bulk connectivity and displayed signed values against the
independent loaded law. Its 75-scenario execution and all enabled exact-head
checks remain required before source landing. Consumer adoption remains
separate; this is no hardware, universal-corpus or deployment certificate.

2026-10-23 aperture audio and explicit spectrum acquisition — DONE (source candidate), same circuit owner.
Base f9cfae50; consumer follow-up to the normally merged Board aperture claim667.
Actual saved organ point acquisitions miss narrow pulses (5 of18 after startup)
while envelope and qualified solver history retain them. The source producer's
opt-in aperture mode integrates the actual accepted waveform, not a fitted tone.

After the Board aperture producer normally lands and is qualified, own exact dev
pin/lock/derived-provenance adoption, audio scope-handle lifecycle in ScopePanel,
finite replay/WAV and continuous transport validation in src/audio/scope-audio.js
and scope-audio-stream.js, a pure explicit aperture-series reader if needed,
matching EN/DE labels and focused controls/registration, and this claim.
Audio uses the actual interval means, validated against explicit apertureNs and
sample cadence. Preserve fixed gain/clipping/DC policy, timing/queue bounds,
reset/refusal/overrun reporting and cleanup on stop/change/unmount. Keep capture
metadata truthful; no relabelling an envelope as a point sample or deriving notes.
Allow an explicit labelled aperture acquisition choice in the spectrum UI;
retain default point acquisition and unchanged FFT math/window/scaling. Both
modes must show their own actual captured data and aperture identity. A boxcar
aperture is not an ideal brick-wall anti-alias filter. Also own an explicit
labelled output-bandwidth choice for aperture audio, implemented by a bounded
pure low-pass filter shared by replay/WAV and continuous output; preserve the
existing point-audio path and fixed gain. Retain the unfiltered diagnostic and
compare actual native rendered notes, amplitude and filter response independently.
The actual C4 aperture data recovers its period through an explicit 8 kHz native
low-pass in both Chromium and WebKit; unfiltered native playback remains
unqualified. Do not present filtering as an ideal anti-alias guarantee.
No scheduler, source/model,
tolerance/budget, hidden resynthesis, gain normalization, workflow or Lite edit.

Require old point/envelope/audio guards, new incomplete/wrong-aperture refusals,
ring/reset and lifecycle controls, actual saved organ pulse/pitch comparison,
rendered WebAudio and real browser replay/WAV/spectrum selection checks, correct
installed package identity and every enabled exact-head check. Preserve original
point-alias evidence. Merge claim before consumer implementation and adopt only
qualified canonical Board inputs; no private engine fork or loader alias.
Implementation follows normally merged claim #114 aa76d96 and qualified Board
#665 merge761153ff. Exact canonical installed dev dependency, lock and derived
runtime provenance agree. Dedicated non-loading audio interval means default to
100 kHz independently of the unchanged 10 kHz point-spectrum default. Explicit
spectrum means and audio-source/rate/bandwidth choices retain actual metadata.
A bounded second-order Butterworth runs at capture cadence before native
resampling, shared by replay, WAV and streaming; fixed gain, clipping and existing
DC/queue/refusal policies remain. Readout/HOLD work from #117 is composed and
preserved; validated scalar means receive their actual aperture identity.

Actual saved-organ captures qualify all eight keys and releases. Independent
native Chromium/WebKit rendering passes 16/16 pitch/correlation cases; actual
native WAV decoding passes 16/16. The retained unfiltered E4 control detects its
half-frequency at the same criterion. A fresh default-capture campaign passes
all eight keys, with 28,373–48,068 solver attempts versus the previous point-grid
123,735–153,874; this measures solver work, not whole-app real-time speed. Its
actual captured means also pass all 16 native browser pitch cases. No note is
synthesized or reconstructed from key names. Focused final instrument controls
pass 87/87, zero skips, including separate capture cadence and teardown guards.
The old timebase source census explicitly admits the new fourth creation site,
retaining rate/depth checks and adding non-loading mean-tap/lifecycle assertions.

The actual full component gate passed 73/73 after a causal fixture repair:
the earlier function-generator fixture retained an MCU with clock ownership,
so three analogue transport assertions could not run. Importing an explicit
three-part analogue fixture restores the intended clock owner. Original
pause, exact 50 ms step and resume assertions remain unchanged. The original
70/73 failure is retained. Final 100 kHz-default component gate passes 73/73,
with the exact roll-call and zero page errors. Every enabled exact-head hosted
check remains a landing gate. Installed Lite/physical acceptance is
separate; no physical acoustic or universal SPICE-equivalence claim is made.

2026-10-24 scope acquisition and viewport readout — DONE (source candidate), Codex circuit owner.
Base9c53ef66b519c6417948ca867f453a98e2bbab91; isolated scope-display branch.
Own only this ledger, src/components/ScopePanel.jsx, a new pure
src/model/scope-display-status.js, test/scope-display-status.test.js,
package.json test registration and the matching real-component checks in
scripts/verify-interaction.mjs. Report actual capture mode, interval, depth and
filled/displayed record, truthful sampled Nyquist and absent analog anti-alias
filter; warn about finite values outside the displayed channel viewport without
changing or clipping retained samples. Distinguish time min/max envelope from
the separate sample-series spectrum. Preserve HOLD/prefix/ring-wrap/fault
semantics and real CSV/probe/solver identities. No invented ADC resolution,
noise, filtering, hardware bandwidth or physical-accuracy claim.

The preceding fixed Lite CLI campaign40057471489 executed312 authored parameter
cases across12 topologies:264 ngspice42 and48 explicitly nominal references.
Independent original readers agree on312/312 and87488 numerical checks; all
4448 original files reconcile. This is not imported-corpus or physical-device
proof and provides no demonstrated model failure to patch. The remaining
bounded task is honest instrument presentation plus actual GUI proof.

Preserve open aperture-audio consumer claim#114: do not alter tap attachment,
capture selection, FFT/audio calculations, audio scheduling or its future mode
controls. This claim owns only additive readout/warning blocks and their pure
helper; a future aperture mode must remain explicitly identified, never silently
relabeled as point sampling. No model, engine, package pin/lock, workflow or
other product source change. Lite pin/GUI integration follows under a separate
consumer claim after this upstream source qualifies and lands. Merge this claim
before implementation. Require exact-boundary/empty/gap/zoom/wrap/held controls,
load-bearing negatives, real browser overrange/mode/limits checks and unchanged
raw CSV records, plus every enabled exact-head check. No local heavy build.

Implementation: additive EN/DE readouts take actual public capture metadata
and the exact time-trace ring window/viewport, or the separate FFT sample window.
Record origin, cadence, capacity, retained/selected finite counts and ring wrap
are explicit. Only point captures receive a Nyquist value. Overrange labels
refer to the viewport, not physical clipping. HOLD publishes its last drawn
scalar snapshot while acquisition may advance; current capture refusal still
clears the displayed metadata. No retained sample, CSV, tap or model is changed.
Sixteen pure controls pass; three isolated source mutants fail their named
boundary tests and restore exactly. JSX/browser-script syntax checks pass.
An adjacent model-backed local suite could not load its declared engine package
in the isolated source checkout; this is preserved as a setup limitation, not a
passed or skipped model test. Hosted installed-package/Node22 qualification is
mandatory. Three added real-browser scenarios cover prefix/wrap and separate
sample metadata, actual V/div warning/clear with byte-identical CSV, and HOLD
while the real source capture advances. No local build or browser was run.
The first browser qualification at4ace29a
[CI40064072807](https://github.com/CrispStrobe/bw-circuit-ui/actions/runs/40064072807)
reported68/71 passes: the new HOLD proof read its 15000-count invariant before
the asynchronous Step request completed, preventing three remaining outcomes.
The actual clock queues cooperative work and ignores another Step while busy.
The forward proof now clicks only an enabled control and waits for the exact
public clock, unchanged capture count and ready state before inspecting it.
Missing/stale resume readouts and canvases are refused; a requested viewport
change during HOLD and a visible redraw on RUN keep pixel evidence sensitive.
No model, expectation, tolerance or time budget was changed; the original red
is retained. Final exact-head CI remains required before landing and adoption.
The later claim-only browser run40363418889 reported80/83 scenarios passing;
its ring-wrap readout check blocked the remaining three outcomes. The original
retains no exact live-versus-displayed mismatch values, so it does not establish
the historical faulting frame. This existing claim's corrective proof now joins
each wrapped readout atomically
to the current public Board record: exact handle, count, origin, cadence, depth,
retained count, capture kind and wrapped state must all agree. Its controlled
HOLD case keeps the old wrapped flag visible while the live origin advances,
and must refuse that stale identity before RUN republishes current metadata.
This is proof repair only; the new junction package claim remains held with no
implementation, product, model, pin, workflow, tolerance or timeout change.
Thirteen focused source controls pass with zero skips; restoring the old
wrapped-only predicate makes the stale-origin control fail, and exact source
bytes were restored. Actual successor browser qualification remains pending.

2026-10-23 versioned literal-PULSE consumer qualification — DONE (source candidate), same circuit owner.
Base f9cfae50; additive environment envelope for merged precision claim #109.
The pending Board #665 producer now owns a source/hash/version-admitted separate
ngspice47 installer. The distribution42 oracle and modern47 disagree on literal
PW=0. Adopting that qualified engine without admitting its corresponding oracle
would leave the consumer's unchanged pulse comparison against the wrong version.

After the producer normally lands and its exact dev pin is qualified under #109,
own only the narrow added installer/admission step in .github/workflows/ci.yml,
the row5114 oracle selection in test/source-analysis-precision.test.js, necessary
focused reader/admission controls, and this claim. Invoke only the installer
from the exact installed canonical bw-board package. Use a separate prefix and
explicit NGSPICE_LITERAL_ORACLE input for that literal-PULSE comparison. Retain
actual source/binary/version/compatibility identity and original measurement
times, topology, current signs and 2e-4 bound. The full-precision reader #112 is
separately qualified; normally compose it before using its actual raw vectors.
Preserve the distribution ngspice binary/PATH, every other source-family oracle,
workflow triggers/tiers, assertions/budgets and all product source. No private
installer copy, borrowed engine, substitution of PULSE with PWL, dependency
advance before qualification or silent missing-oracle skip.
Merge this additive claim before implementation. Require installed-package
identity, wrong/missing/altered oracle refusals and actual public-adapter pulse
readings against admitted47, plus unchanged default-oracle precision controls
and every enabled exact-head check. Preserve all original version-drift evidence.

Implementation invokes only the exact installed canonical Board761153ff
installer in CI, under a separate prefix and explicit NGSPICE_LITERAL_ORACLE.
The literal-PULSE row consumes its admitted actual 17-digit vectors at all six
unchanged times and the original 2e-4 V bound. Default ngspice/PATH and every
other family remain unchanged. Missing/wrong/hash-altered oracle controls refuse
before execution. The combined precision/provenance/reader/admission cohort
passes 33/33, zero skips, including the formerly failing pulse row. Hosted
qualification remains required before landing or Lite adoption.

2026-10-23 precise source-analysis SPICE comparisons — CLAIMED, Codex circuit owner.
Base2debbe3; follow-up to the measured-components adoption audit.
Own a test-only ngspice measurement reader/helper and focused controls, the
row-5158/5114 independent comparisons in test/source-analysis-precision.test.js,
and this claim. The inductor's exact analytical voltage differs from the current
oracle's six-digit console output by more than the existing one-microvolt bound.
Read the oracle's actual full-precision values and retain exact measurement times,
raw output, process/version/compatibility identity and all existing tolerances.
Do not manufacture precision by formatting rounded console values, change source
waveforms, weaken assertions, or interpret an oracle error as a numerical pass.
Keep unsupported/missing oracles explicit. Require controls that reject rounded,
missing, duplicate, nonfinite or failed observations and a real ngspice comparison.

Also own canonical dev-dependency adoption and derived Board provenance for only
the separately claimed and qualified literal-zero-PULSE producer repair, after it
lands. Retain previous immutable source and its negative evidence. No private
engine alias/fork, broad solver/source-analysis change, corpus or workflow change,
Lite adoption, hardware or physical-accuracy claim. Merge this claim before
implementation; preserve other owners and require exact-head supplier checks.

Claim #109 merged normally as 84b232ee before implementation. Reader source
candidate now uses actual 17-digit wrdata time/value vectors, with interpolation
between retained accepted solver points at the unchanged six authored instants.
The one-microvolt assertion and integration ceiling are unchanged; no rounding
or formatting of console scalars supplies precision. Missing/duplicate/nonfinite/
rounded observations and error-reporting or failed processes refuse. Retain raw
vector/deck/stdout/stderr, executable hash, version/compatibility, exact requested
times and interpolation brackets. The independent real inductor control shows
why the old rounded scalar fails the same bound. Reader controls and the full
six-point source-constrained inductor row pass without skips.
The full local precision cohort is 148/149; its one remaining original failure
is the old installed engine's zero-PW interpretation against ngspice47. Preserve
that original assertion and evidence. Qualified immutable Board adoption remains
pending #665 and its versioned-oracle claim #666; this reader does not change the
engine pin or the pulse comparison. Existing scripts register the new controls.
Exact-head hosted qualification is still required for this test-only candidate.

Reader follow-up: exact requested solver instants now retain their actual raw
endpoint value, avoiding cancellation to zero or needless nonfinite subtraction.
Both endpoint controls fail on the merged reader; all 13 reader controls and
registration checks pass after repair. Original observation times, brackets,
interpolation between observations and all numerical bounds remain unchanged.
Every enabled exact-head hosted check remains required before landing.

2026-10-23 measurement engine dependency alignment — DONE (source candidate), Codex circuit owner.
Base2dc588c; same owned source worktree /private/tmp/bw-circuit-audio-audit-20261021.
The designer's dev dependency remains bw-board fac3a5a, predating the qualified
open-passive repair already used by Brickwright (b5650092). New actual component
measurement controls expose its phantom open-resistor current: 85/86 scoped
controls pass with the declared dependency; all pass with the fixed consumer
engine. Preserve the original failed log and zero-current assertion; no display
zero, tolerance change, skip, fixture rewrite or unchanged failed-source retry.
Own only package/lock engine pin advancement to exactly
b5650092695643622a53bcc40008133760e2d8a2, canonical derived Board provenance and
any strictly corresponding source-identity references, and this claim.
No engine source/model, workflow, other dependency or numerical expectation
change. Compose this input repair with the same owner's measured-components /
sampled-audio feature. Re-derive provenance using canonical tooling and require
the unchanged open-terminal control plus source/affected exact-head checks.
Merge claim before dependency implementation; preserve all other owners.

2026-10-23 measured components and continuous sampled audio — DONE (source candidate), Codex circuit owner.
Base603c0bd; isolated /private/tmp/bw-circuit-audio-audit-20261021.
Own new component measurement helpers/panel and narrow CircuitDesigner wiring,
plus src/audio/scope-audio-stream.js (new), ScopePanel live sampled-audio controls,
EN/DE strings, associated focused tests and registration. Display actual signed
terminal measurements with public OUT-current convention converted explicitly
for absorbed power; show unavailable/open-terminal state rather than substitute
ground or fabricate data. Warn only against authored component limits; do not
invent unspecified LED/resistor ratings. Preserve operating-point/transient
accuracy authority, units, polarity, existing measurement instruments and models.
Stream only contiguous actual sample captures through a bounded Web Audio queue,
preserving cadence/pitch, DC removal and fixed gain/clipping. Explicit buffering,
underrun/overrun/refusal and cleanup on board/channel change, stop and unmount.
No oscillator approximation, precision/budget relaxation, engine model/scheduler,
firmware, supplier pin, workflow or unrelated source change. Extended physical
and manual acceptance is deferred by user; require focused executable controls
and actual automated browser paths before downstream adoption.
Merge claim before implementation; Lite owns its separate Widgets/example work.

Local candidate qualification: 117 focused measurement/audio/model/provenance
controls pass without skips and the production build passes. The installed
b5650092 runtime tree matches the independently reviewed source hash. Actual
Chromium/WebKit components exercise bindings, scope/FFT, rendered 1 kHz sampled
audio, buffering/underruns and Stop/unmount cleanup. No physical/acoustic or
actual-Safari-audio qualification follows. Broader local checks preserve three
inherited oracle/spec failures: the relay-isolator documented value and two
ngspice 47 comparisons also fail with the previous fac3a5a engine. No numerical
expectation or bound was changed. Canonical corpus selection and canonical temp
paths resolve the other local setup failures. Hosted exact-head qualification
and immutable downstream adoption remain pending.

2026-10-23 sampled-audio scheduling follow-up — SOURCE CANDIDATE, same circuit owner.
Within the already merged measured-components/audio claim above. Buffer creation
and node connection can stall while the native audio clock advances. Recheck
that clock and running state immediately before scheduling; late audio returns
to the existing prefill policy, counts one starvation episode and retains all
captured samples. Disconnect prepared nodes which never enter the queue.
Preserve cadence, actual samples, filter history, fixed gain and queue limits.
Five focused regressions cover allocation/connection stalls, retained sample
identity, interruption cleanup and the following buffer's actual scheduled end;
the first four fail on the prior source. All 92 affected scope/audio controls pass without skips.
Actual Chromium and WebKit components pass with an injected 80 ms JavaScript
preparation stall while the native audio clock advances: no recorded source
starts in the past, rendered solver tone remains 1 kHz, and simulation Stop,
starvation, replay and unmount controls pass. This is component-browser proof,
not installed Brickwright or actual Safari/audio-hardware acceptance. Production
build passes; exact-head hosted qualification remains pending.

2026-10-23 component rating entry follow-up — SOURCE CANDIDATE, same circuit owner.
Within the already merged measured-components claim #106. Real sequential typing
of 0.001 A currently becomes 1 A because every partial keystroke is committed
through positive-value validation. Keep an editable draft until Enter or blur;
Escape restores the saved value. Invalid drafts preserve existing ratings, and
selection changes discard the previous part's draft/error. Update EN/DE hints.
Preserve Circuit validation, persistence/history and actual electrical models.
Add the real-typing regression to the existing interaction gate and roll-call.
Actual component Chromium and WebKit checks pass fractional/scientific entry,
invalid/zero/negative refusal, Escape, selection changes, clearing one rating,
serialized values and unchanged board time/electrical parameters. The original
real-typing control fails on the prior source (1 instead of 0.001). All 82
measurement/history/circuit/audio controls and the production build pass.
The registered typing/Save/Open scenario passes. The full local interaction
run is 60/68; a prior-editor comparison is 63/68 with the new typing scenario
failing as expected and four other existing placement/transport failures.
Original logs and all unchanged assertions are retained; do not claim the full
interaction gate passes. Exact-head hosted qualification remains required.

2026-10-21 loaded supply preservation — SOURCE CANDIDATE, Codex school circuits.
Base 4be74ffa6809032dc25010cd803f3f847f429c79. Own the CircuitDesigner
handleLoad replacement path, Circuit history supply snapshots if required,
and focused executable loading/undo tests. Parsing preserves a saved 4.5 V
supply but loading its parts into the current 5 V model loses that voltage.
Restore the parsed supply before the normal board rebuild, retain existing
model identity and parsing behavior, and verify electrical readings plus
undo/redo across 4.5/9 V circuits. No solver, tolerances, topology, dependency
or workflow changes. Merge claim before implementation; downstream adopts
only the exact qualified supplier revision.

Claim 2b41e4e merged first as 9ac77d8. The actual Designer callback now
preserves parsed supply before rebuilding; voltage is retained by history.
All 83 affected load/history/circuit/breadboard controls pass, including
4.5/9 V electrical measurements, voltage-only undo/redo, legacy default supply,
engine-format nets and a missing-assignment mutant. Hosted qualification and
installed downstream browser acceptance remain required.

2026-10-21 DC spectrum peak readout — SOURCE CANDIDATE, Codex circuit projects.
Base 1819246bc493d2bc0a436fb980fc51455dfe1663. Own peak readout in
src/model/fft.js and focused test/fft.test.js controls. The actual AA LED
DC capture displays a near-Nyquist peak at 0.0000 V from numerical residue.
Use the existing 1e-12 V / -240 dBV spectrum display floor consistently for
peak reporting; do not invent a tone below the plotted floor. Preserve raw
capture and FFT/CSV amplitudes, DC bins, and real small AC signals above the
existing floor. No solver tolerance, audio gain, FFT window, dependency or
workflow change. Compose with the envelope-pixel lane and qualify the actual
DC browser capture as no peak. Merge claim before implementation.

Claim 8209b1a landed first. The DC negative control fails before repair;
54 focused scope/audio/FFT controls pass afterward. Actual LED browser scope
shows a flat 2.978 V trace, no AC peak, silent replay and zero open currents.
Amplifier browser capture measures 999.857 Hz; native gallery directions both
measure 41.783x gain after startup. Hosted qualification pending.

2026-10-21 scope envelope pixel aggregation — SOURCE CANDIDATE, Codex circuit projects.
Base 7bd7e63b927a2e6c2c99e2b0c0b522637ad742bb. Own the time-view
pixel aggregation in src/components/ScopePanel.jsx, a pure helper in
src/model/scope-tools.js and focused executable scope-tools tests. The organ
browser screenshot exposed that selecting one envelope bin per pixel drops
narrow captured pulses whenever the displayed ring is wider than the canvas.
Aggregate the min/max of every represented bin, preserving ring wrap, zoom,
uncaptured gaps and real capture identity. Do not invent interpolation or
change capture cadence, FFT, trigger behavior, scales or solver results.
Prove extrema between formerly selected bins remain visible and actual native
organ repetition is drawn. No dependencies or workflow changes. Merge claim
before implementation; Lite adopts only after exact-head qualification.
Claim 1819246 landed first. 47 scope/audio/scale/FFT controls pass. The
native live-organ Chromium check displays twelve real captured pulses,
measures 255.695 Hz, and passes replay/stop/WAV with no page errors.

2026-10-21 sampled scope audio replay — SOURCE CANDIDATE, Codex circuit projects.
Own src/audio/scope-audio.js (new), ScopePanel.jsx replay/stop and WAV export
controls, their EN/DE strings, focused executable audio tests and test
registration. Base f65e6cc0027397dea42528db9225a135b1c8e8c5.
Replay the real sampled voltage capture, retaining waveform shape and fixed
volts-to-audio scaling; remove DC and bound playback amplitude. Explicit finite
capture replay, no claim of real-time microphone input or acoustic modelling.
Refuse envelopes, nonfinite/gapped captures and absent channels. Use the
host AudioContext when provided, release playback on replacement/unmount/board
change and report audio errors. Verify actual browser rendered samples,
frequency, stop and WAV bytes. Shared-context accessor in src/audio/buzzer-audio.js is exported for this replay.
No engine models, circuit topology, dependencies
or workflow changes. Merge this claim before implementation. Lite adopts an
exact qualified upstream revision after landing. Claim 86a31c1 landed first.
58 focused tests pass. Browser OfflineAudioContext measured 1000.321 Hz from
engine samples; actual ScopePanel shows 999.95 Hz, replay/stop/WAV pass with
no page errors. Hosted qualification remains pending.

# Work lanes

2026-10-20 Seated wire names normalize on first load — SOURCE CANDIDATE, Codex Arcade integration.
Claim merged in PR100 before implementation; canonical execution and hosted
qualification remain pending. Own the ordering of the
existing wire-terminal alias resolution and legacy net grouping inside
src/model/circuit.js Circuit.fromJSON, focused tests beside the existing seated
terminal/legacy-load controls, and scoped documentation. A valid seat may add
previously omitted terminal declarations after the current wire-alias pass;
first save therefore retains a case alias that only a second load resolves.
Normalize against the final accepted terminal list before grouping legacy wires,
using the existing unique-match resolver. Preserve stored terminal order, physical
package/seat migrations, unknown/ambiguous names, breadboard endpoints, net and
wire identities, source immutability, and the injected engine's stc_mcu passthrough.
Do not rewrite the supplier gallery to hide a loader defect. No Board physics,
solver, models, dependency pins, workflows, numeric thresholds or corpus
expectations are changed. Qualification must retain first-load and repeated
load/save/load identity, electrical connections and all existing migration
controls; source inspection alone is not execution qualification. Downstream
supplier adoption follows the normally merged, fully checked canonical revision.

2026-10-20 B27 next symbol faces — CLAIMED and done in one PR, Claude.
From the Lite examples census (17 kinds still on the generic module body):
discrete faces for piezo, rgb_led, nmos, tip120 (TO-220), battery_aa,
optocoupler and ds18b20 (TO-92), drawn around the existing terminal offsets
behind the same `needs` guard, and a CHIP_FACES entry for ds1302 (DIP-8, its
sidecar is in datasheet pin order). Breakout modules (ds3231, xpt2046,
sound_module, ultrasonic, pir, neopixel, dip_switch, simplevga_card) and dff
(already a labelled logic box) keep the module body. Own: those cases in
src/components/BoardCanvas.jsx, test/discrete-faces.test.js,
test/chip-faces.test.js, this entry.

2026-10-19 B26 light_sensor is simulated as its own module — CLAIMED and done in one PR, Claude.
bw-board now models light_sensor (vcc/gnd/out): the ldr law from vcc to out
plus a fixed 10 kOhm load from out to gnd, on the part's own light control.
Own: the bw-board pin bump to that engine (package.json, package-lock.json,
scripts/board-provenance.json), removing `light_sensor: 'ldr'` from
KIND_ALIASES, and the honest update of test/aliased-sidecar.test.js (the alias
is gone; the engine registers the module on vcc/gnd/out) and the
discrete-faces comment. Drawing (B24 layoutSidecar/sidecarFallbackOffset) is
unchanged. The pin also brings the engine's shared World, so two tests are
adapted to it: board-method-calls-exist reads property descriptors instead of
invoking the new temperatureC getter on the bare prototype, and sweep-session
accepts DataCloneError as the way a live board fails to cross a worker.

2026-10-19 B25 next symbol faces — CLAIMED and done in one PR, Claude.
Next generic kinds by example use (Lite examples census): decade_counter 8
(CD4017 chip face), dc_motor 7, ntc 6, inductor 5, slide_switch 4,
tilt_sensor 4, opamp 3, relay 3 (symbol faces in the discrete-face case, drawn
around the existing terminal offsets; a kind missing a symbol's terminals keeps
the generic body). No pin moves; saved circuits unchanged.

2026-10-19 B24 aliased kinds keep their own terminal geometry — CLAIMED and done in one PR, Claude.
KIND_ALIASES maps light_sensor (a vcc/gnd/out module) to ldr; loading keeps
the stored terminals, and the ldr sidecar knows only a/b, so the canvas drew
all three terminals on one point (where wires attach). Own: layoutSidecar in
BoardCanvas (drawing uses the alias's own sidecar when the resolved kind's
lacks the part's terminals), a census check that no two terminal dots of one
part share a point, sidecarFallbackOffset in terminalPos (a terminal the
per-kind offset table does not place -- eeprom vcc/gnd, seven_segment c..g,
oscilloscope and function_gen -- takes its sidecar position instead of the
part centre; placed terminals do not move), and test/aliased-sidecar.test.js. KIND_ALIASES, the engine
netlist and saved circuits are unchanged.

2026-10-19 B23 terminal-dot name crowding and discrete faces — CLAIMED and done in one PR, Claude.
The examples census (Lite production-sw-probe, 2026-10-19) ranks the generic
kinds by use: DIP switch 26 examples, switch 19, LDR 16, NPN 16. Own: the
terminal-dot name rule in TerminalDots (src/model/terminal-labels.js: a name
that would overlap a neighbour's stays the dot's hover title), the census
check of those names ([data-terminal-label]) and its discrete-face shots, and
symbol faces for npn, pnp, switch, ldr and dip_switch_spst drawn around the
existing terminal offsets (no pin moves; saved circuits unchanged).

2026-10-18 CI: fold the SPICE oracle job into test — CLAIMED and done in one PR, Claude.
Free-tier runner slots: spice-oracle installed the same ngspice and npm
dependencies as test and ran one script. It is now the last step of test
(runs even after an earlier step fails, same clean-run assertion). Owns only
.github/workflows/ci.yml's spice-oracle job and that new step; nothing else
in the workflow changes. Checks per push: 4 -> 3.

2026-10-18 B22 generic-face review shots and dedicated faces — CLAIMED, Claude.
Own: a --generic-shots DIR option for scripts/census-part-faces.mjs that clips
every kind drawn by the generic module body, uploaded by CI as an artifact for
visual review; and dedicated renderers (own case in BoardCanvas SvgParts plus a
face test) for the most-used crowded generic kinds, starting with stc15_mcu,
stc_mcu and tms9918. Terminal names and positions do not change; saved
circuits keep loading as before. The census gates stay as they are.

2026-10-18 B21 crowded generic-module pin labels — CLAIMED, Claude.
Branch lane/b21-dense-faces-20261018 off master. The B20 generic module body
draws every pin name horizontally at font size 3, so on kinds whose pins sit
closer than a name is wide (10 px header pitch, tight sidecar geometry) the
names run into each other. Own: module-layout.js label placement (names turn
perpendicular to their edge, inward, when neighbours are closer than the name
is wide; the body grows to hold them and the title), the generic body's label
drawing in BoardCanvas, a unit test, and a census check that fails when any
two pin labels of one generic-module part overlap on screen. Terminal names,
terminal positions and saved circuits do not change; kinds with dedicated
renderers are untouched.

2026-10-17 B20 envelope expansion — CLAIMED before further source edits.
The census (draft #87) confirms 131 of 287 sidecar kinds draw no body (each
confirmed by screenshot); many also have no pin geometry, so every pin name
sits on one spot. Expand B20 to: a generic labelled module body in
BoardCanvas's default branch for any sidecar kind with no renderer, and for
kinds whose sidecar terminals carry no geometry a single-row pin layout
(breakout-header style) used by both the body and its terminal dots. Kinds
WITH sidecar geometry keep their positions exactly. Saved circuits keep their
terminal names; only on-canvas positions of previously collapsed pins change.
Also own the census markup attributes (data-terminal-dot, data-terminal-stub,
data-drc-badge) and turning the census into a gate with an empty ghost
baseline. Dedicated renderers per kind remain separate later work.

2026-10-17 B20 ghost-faced parts — CLAIMED, Claude (Lite Code tab lane).
Branch lane/b20-ghost-faces-20261017 off master. The Lite owner reports the
STM32F030 in the LED-dimmer example rendering as a semi-transparent outline
with 20 floating pin names and no body: BoardCanvas's default branch returns no
body for a kind without a DIP_CHIP_LABELS entry (the ATtiny88/555 pattern).
Own: DIP_CHIP_LABELS entries and the default-branch body fallback in
src/components/BoardCanvas.jsx, a new census test that renders one part of
every parts-data kind and lists kinds drawn without a body (ratcheted baseline,
shrinking only), and this ledger. Fix STM32F030 first, then census kinds in
batches. No artwork replacement, terminal geometry, footprint, electrical
model, engine or package pin/lock change. A13's CPX prop forwarding in the same
file is not touched. Lite picks the fix up through a separate immutable pin
bump. Publish this claim before implementation; all enabled exact-head hosted
checks must pass before landing.

2026-10-16 A13 input ownership follow-up — implemented, final CI pending.
Face buttons now bind each hold to the pointer or key that pressed it, ignore
secondary/right mouse presses, and retain the original input callback for release.
The Chromium proof verifies two actual touch pointers: the driver confirms that
only pointer two ended before asserting pointer one remains pressed. It also
checks mixed Space/Enter holds and rejects an executable omitted-pointer-owner
mutation, alongside the three existing mutations. Earlier exploratory touch
logs that ended pointer one are not regression evidence. All 34 focused tests
and this browser proof pass under official, checksum-verified Node22.23.3.
The Homebrew node@22 alias actually points to Node26; earlier local version
labels using that alias are corrected. A broader local suite was interrupted
with its owned children after high load; it is not a passing qualification.
All enabled final-head hosted checks remain required before landing.

2026-10-16 A13 envelope expansion — CLAIMED before further source edits.
The actual Lite production baseline 2b6dced loads the native CPX blocks but
shows no CPX board: CircuitDesigner routes every zero-pin program through
saved wiring or the generic starter. Also own the CPX-only zero-external-pin
inference branch and its previous-device guard in CircuitDesigner.jsx, plus
focused/actual-browser regression controls. Explicit circuitData/file-loaded
precedence and every other device's starter/autosave policy stay unchanged.
The real Lite program journey remains required; this claim adds no engine or
pin-map change. Publish this expansion before implementing that branch.
Published expansion f0bc711 precedes source changes. The production baseline
records real native CPX blocks and ten emitted red pixels while the circuit
contains only the generic breadboard/battery/resistor/LED starter. CPX now
infers its board without external pins, including a device change reusing the
same empty pins array. Explicit file-loaded precedence remains first; other
devices retain their existing fallback. Expanded Chromium controls pass for
both paths, preserve an explicitly loaded resistor circuit and reject a third
executable mutant disabling onboard-only inference. The earlier Vite run
labelled before received HMR during edits and is not a valid red control;
the unchanged production baseline and isolated mutant are the retained reds.
Expanded geometry/inference/load/registration controls pass 33/33 with no skips;
production build passes. Final exact-head hosted results remain required.

2026-10-16 A13 Circuit Playground Express live face — CLAIMED, Codex root.
Isolated /tmp/bw-circuit-ui-a13-20261016, branch lane/a13-cpx-live-face-20261016,
base 753f849. Own the CPX-only face component and geometry, narrow prop forwarding
in src/components/{CircuitDesigner,BoardCanvas}.jsx, the CPX BOARD_TO_DEVICE entry
in src/model/declarations.js, focused face/declaration/browser controls, test
registration and this ledger. Host supplies cpxState and onCpxInput; rendering
reads the existing runtime snapshot and input callbacks drive that same runtime.
No new engine state, polling simulation, electrical model, artwork replacement,
package pin/lock or unrelated board changes. Preserve pad geometry and transforms.
Acceptance: ten indexed physical pixel positions, shown RGB/brightness, D13,
A/B press/release/cancel and switch, no-input-callback passive rendering, and
circuit declarations identifying CPX. Require actual face interaction plus
swapped-position and omitted-callback negative controls. Lite integration and
its final browser proof follow separately through an immutable published pin.
Publish this claim before implementation; preserve existing lanes and qualify
all enabled exact-head checks before landing.
Claim 796bd2c was published before source edits. The host contract is cpxState
(the existing snapshot's shown[10], buttons, switchRight; optional boolean
redLed) and onCpxInput({button,down}|{switchRight}). Displayed RGB is already
brightness-scaled and receives the pane's perceptual curve only. Missing D13
state is explicitly unavailable; the current Lite extension does not publish
it, so downstream D13 closure remains open. No light is inferred from pixels.
Local focused controls pass 28/28; production build passes with existing chunk
warnings. Chromium verifies rotated mouse/touch/keyboard controls, cancel,
unmount release, passive rendering and rejects executable pixel-index and
button-callback mutants. The new proof is registered after browser installation
in the existing interaction CI job; no job budget or threshold changes. This
component proof is separate from the required final Lite program/face journey.

2026-10-15 current circuit campaign documentation — DONE candidate, Codex bwcx.
Branch docs/circuit-instrument-campaign-20261015; exact base
1db1bb9ee565338672c7acfefec4cf94b27196e1. Six Markdown paths only: this ledger,
README.md, PLAN.md, ROADMAP.md, docs/CLI-INSTRUMENTS.md and new
docs/CIRCUIT-INSTRUMENT-NEXT.md. Record the independently audited LM741 result
and the user-selected ordered five-task campaign, distinguish upstream,
consumer, installed-GUI and deployed evidence, correct stale probe/rate and
current-priority wording, retain historical receipt boundaries and corpus count
semantics. No source, test, workflow, pin/lock, model/default or corpus change.
Publish claim before edits, preserve unrelated work, qualify documentation and
existing readers; exact normal landing only after required checks.
Claim d4e248dace9b2c77cac011b810fe6d93002ffefd preceded edits. All source,
tests, package/lock and workflow bytes equal qualified 1db1bb9. Documentation
adds the ordered acceptance/stopping contract, actual independently read
LM741 counts/errors, historical corpus denominators and the GUI100k/CLI2MHz
distinction. Existing registration/reader controls pass 9/9; no runtime replay.

2026-10-15 bounded LM741 linear-pole precision CLI — DONE candidate, Codex bwcx.
Branch fable/lm741-precision-cli-20261015; exact base
0581d52df5d38f37637e1d3e6e7410c418c32380. Five paths only: this ledger,
src/model/instrument-report.js, bin/bwc.mjs, existing test/cli-measure.test.js
and docs/CLI-INSTRUMENTS.md. Admit exactly one explicit LM741 linear-pole with
zero offset and declared fixed rails, passive/source companions only. Account
for five hidden solver parts/two nets within existing resource caps. Preserve
native topology, parameter, common-mode, swing, slew and load refusals. Bound
capture to 20 us, retain 2 MHz maximum, and require one whole-capture native
receipt for batch and finite watch without renewing the budget per chunk.
Qualify signed 10 mV/1 ns steps at phases 0/33/67 ns against independent loaded
linear KCL and exact ramp/window integrals on the legal 500 ns observation
grid; do not reuse the native 10 MHz sampling or 100 ns meter-start receipt.
Include actual CLI CSV/receipt/watch checks, refusal/resource controls and
load-bearing domain/receipt/phase/pole negatives. Preserve passive/ADP domains.
Publish claim before implementation; local syntax/pure-math checks only,
actual engine/CLI/browser qualification hosted. No solver/model/default/profile,
importer/GUI, dependency/pin/lock, workflow, corpus, Lite or deployment change.
One automatic final-head qualification, every enabled check green, guarded FF.
Canonical claim966d3fae8ec6f1c3fdeefaa37de9b862486d57d6 landed before edits.
Separate domain has 27 authored-part/30 resolved-net limits, 20 us maximum,
one native whole-window budget and unchanged 2 MHz CLI ceiling. Registered
tests retain six signed/phase batch+watch cases, actual CSV and receipt clock
identity, prefix means, signed load currents/KCL, native model refusals and
numerically wrong phase/pole references with diagnostic nonzero CLI exits.
Pure reference integration, input/resource/receipt negatives and both old ADP
and new LM741 guard-omission oracles pass (three selected tests, other runtime
tests deliberately filtered). Initial private helper refactor missed its work
binding, caught by the pure test and repaired before qualification. Actual
installed-engine/CLI/browser tests remain hosted pending. Fixed point/mean gates
are 100 uV/2 uV; no post-result bound adjustment or physical accuracy claim.

2026-10-15 command-scoped current selector refusal — DONE candidate, Codex bwcx.
Branch fable/cli-current-selector-refusal-20261015; exact base
9593a12056e72c10686232bb448f97471f98feec. Four paths only: this ledger,
bin/bwc.mjs, existing test/cli-measure.test.js and docs/CLI-INSTRUMENTS.md.
The shared parser accepts --current for every command, but only dc-sweep
consumes it; measure can otherwise emit successful output without the requested
observation. Refuse --current outside dc-sweep before input reads, engine work
or output creation. Preserve repeatable signed DC sweep observations and
measure's existing --meter current:<part>.<terminal> interface. Add actual CLI
batch/watch/precision and other-command refusal checks, no CSV/receipt/output
on refusal, valid repeated DC current controls, and a load-bearing isolated
guard-omission mutation. Publish this claim before implementation. Local work
is syntax/pure-source checking only; actual CLI/engine cases run in hosted CI.
No solver/model/profile/default, importer/GUI, dependency/pin/lock, workflow,
corpus, Lite or deployment edits. One automatic exact-head qualification,
every enabled check green, then guarded normal landing.
Claim a3b7f0e4636f8f9a2582668492698ddd11fdc8bd landed before implementation.
One command guard precedes input handling; unchanged global parsing retains
repeatable DC selectors. Three registered tests cover ten actual refusal
invocations plus missing-value handling, signed repeated DC observations at
three source voltages, and an isolated executable guard-omission mutant. The
mutant must reproduce exit-zero CSV/receipt output, while the identical real
invocation must refuse with no output. Production CLI is never overwritten;
exclusive temporary mutant creation and finally cleanup preserve other files.
Syntax/whitespace and extracted pure guard controls pass (ten refusals, six
acceptances); actual CLI/engine/mutation execution remains hosted pending.
No local installed-engine or browser result is claimed.

2026-10-14 precision meter engine package adoption — DONE qualified, Codex bwcx.
Branch fable/precision-meter-package-20261014; exact base
0122af83584ff3498deba11df30c12f4508d234a. Seven paths only: this ledger,
package.json, generated package-lock.json, scripts/board-provenance.json,
test/cli-measure.test.js, test/source-analysis-precision.test.js and
docs/CLI-INSTRUMENTS.md. Adopt landed Board
370be6994dcc6ffcef852f8f1d67861e3e98dd70, whose executable source exactly
matches qualified f7212733 (CI38526574704, Harris38526574700 and
xv638526574737 green). Bind the declared/locked/loaded runtime by full-source
byte fingerprint, not a checkout override. Extend the existing installed CLI
ADP startup test with the linear ideal-supply case that exposed the meter
quadrature defect; retain independent waveform/window/current integrals,
fixed bounds, whole work limits and existing overload/inrush controls.
Run full hosted qualification, including actual browser interaction and
existing source-precision/CLI/provenance tests. Local work is metadata/pure
source checks only; no engine, SPICE or browser execution. No Board source
copy, importer/model/solver/profile/default, other dependency, workflow,
Lite pin, corpus or deployment edit. Publish this claim before implementation.
Canonical claim3fea055f preceded implementation. Lock-only generation changes
only the Board declaration/resolution/integrity; all other package records stay
unchanged. Full Git-source runtime fingerprint reproduces the old305-file
control and derives new315-file identity13af8c4a34aeb22484328af9fb02adc5bbeede3fbdd42815352636164c662a2e;
actual installed provenance still requires hosted qualification. Pure refined
linear reference mean differs by0.105 nV from its independent25 ns quadrature;
syntax/whitespace/metadata checks pass. Three installed CLI cases preserve
360 actual CSV observations and signed means/work receipts for raw-log audit.
No local engine/SPICE/browser execution or installed/GUI success claimed.
Require every enabled exact-head CI job green before guarded normal landing.
Red1 scope extension: add only test/source-analysis-precision.test.js to the
six-path envelope, for seven paths total. Exact96f0061 CI38533234375 fails
four stale interactive-v1 default assumptions (source-precision127 pass/4 fail,
zero skips). The installed Board already defaults to interactive-v2, introduced
by the qualified supplier's winding/history repair; explicit interactive-v1
remains the legacy opt-in. No default/profile/solver or CLI implementation change.
All three ADP CLI captures independently pass360 observations/12 signed means;
browser67/67 and both oracle jobs pass, but cannot rescue the red candidate.
Repair tests to distinguish implicit v2 from explicit legacy v1 while retaining
full observed-scope and non-profile status/work equality on the ideal-source
control, fixed mean/point gates, and before/after live GUI snapshot identity.
Correct the existing owned CLI guide's same-policy claim. Publish this scope
extension before the extra test edit; fresh full exact-head qualification is
required. Preserve the original failure; no unchanged rerun or gate relaxation.
Scope extensiona2c5ada landed before the extra test edits. Forward evidence
checks exact v2/v1 ids, floors and restart flag, plus equality of every other
policy field and all non-profile status/work on the ideal-source controls.
Five pure rollback/substitution/drift negatives reject; syntax/diff checks pass.
The red96f0061 raw CLI audit accepts360 readings/12 means: maximum waveform
error0.363054 uV, voltage mean30.863166 nV, output/input means75.643440/
75.689602 nA. All three complete with115 charged advances and maximum1074
attempts/3218 solves. Main unit suite3215 pass/0 fail/17 documented skips and
loaded provenance guard pass; source-precision127/4/0 remains preserved red.
No pin/production/profile/bound/work change in the forward repair. Fresh
complete hosted qualification remains mandatory before landing.
Exact030df635 passes all four jobs in CI38538810966. Main unit suite3215
pass/0 fail/17 unchanged skips, source-precision132/132 with zero skips;
all four original default-profile regressions cleared. Independent raw audit
again accepts the three captures/360 observations/12 means with identical
numerical/work receipts. Browser roll-call67/67 and all four gates pass.
Before landing, master advanced to9a1f06e5 with the separately owned seated-leg
terminal repair in Circuit.fromJSON and its registered tests. Merge preserves
that repair and this lane's pin/lock/provenance/CLI assertions byte-for-byte;
combined executable behavior requires fresh qualification. Earlier030df635
success is not a substitute for the combined head's full hosted checks.
Combined source933633d passes all four jobs in CI38545121692. Main unit suite
3223 pass/0 fail/17 unchanged documented skips (eight new seated-leg tests);
source-precision132/132, all remaining registered suites green. Independent
raw audit accepts360 CLI readings/12 means with unchanged values/work; actual
browser67/67 and four gates pass. Installed Board provenance qualifies at the
declared315-file runtime identity. This failure/integration closeout changes
only Markdown, preserving every executable/package/test byte of933633d.
No Lite adoption, deployed application, physical accuracy or new LM741
precision-CLI domain claim; those remain separately qualified work.

2026-10-08 attached scope reset package adoption — DONE candidate, Codex bwcx.
Branch fable/scope-reset-package-20261008; exact base
9279601388ea4177db8730469dfb8c1f226fd569. Six paths only: this ledger,
package.json, package-lock.json, scripts/board-provenance.json,
test/board-provenance.test.js and scripts/verify-interaction.mjs. Adopt exact
bw-board ac7595b609daa75717c696830982f59940c97e8b, qualified by CI37805382935
and Harris37805382883 and now on master. Installed nonsymlink runtime identity,
real attached-channel reset through the shared arming helper, then hosted actual
scope picker and Build/Sim controls: retained handle, empty reset epoch, first
50ms step with no missing samples. Preserve native failure authority and all
production UI/model/clock behavior. No palette optimization, engine source copy,
solver tuning, Lite pin, workflow, deployment or performance claim. Remote
claim before implementation; one final full automatic qualification and guarded FF.
Remote claimba39b2e preceded edits; branch renamed to the existing fable/**
automatic CI trigger without changing workflows. npm regenerated only the Board
declaration/resolution/integrity. Installed nonsymlink package runtime hash
3237d9e49be40d475e59a6b57c0d17fc454a3cf78bfe8cf4c65af58fe3abe2b2;
all305 runtime files independently match exact promoted Git blobs. Do not derive
package hashes from a sparse source tree: omitted runtime directories produced
a rejected preliminary hash, corrected against the full installed artifact.
Old installed engine genuinely fails the shared-arming reset assertion; an
initial npm up-to-date result also retained old bytes, caught by provenance and
semantic gates. Fresh package and affected suites pass42/42, zero skips.
Browser roll-call adds actual chooser/picker, late nonempty capture, Build/Sim
reset while paused, same handle with empty NaN ring, then exact50ms/5000 complete
envelopes from zero. Browser qualification remains pending; no deployment,
waveform-accuracy, palette or performance claim. Source/whitespace checks clean.

2026-10-08 static parts-palette memoization — DONE rejected performance, Codex bwcx.
Branch fable/static-palette-memo-20261008, exact base
c799dbc3dae7ccd2696b4c8e5160aa4768de4b14. Five paths only: this ledger,
src/components/PartPalette.jsx, src/components/CircuitDesigner.jsx,
test/interaction-rendering-regressions.test.js, scripts/verify-interaction.mjs.
Production-source profiles in the corpus evidence show stable React41.3% and
solver17.5–18.0% active shares, not an unprofiled speedup. Bound this candidate
to React.memo for the static palette and a stable onStartPlace command. Retain
default shallow comparison across all props, own search/LED/hover state, theme
and callback invalidation; never hide changing props with a custom comparator.
Actual-command/unit negative controls and hosted real-component rendering plus
filter/color/placement interaction proof. No engine/model/clock/quanta, pins,
lock, workflow, scope/meter math, other renderer, Lite or deployment changes.
Remote claim before edits; one final automatic full exact-head CI. Landing is
additionally held for a separately owned, unprofiled production comparison
with unchanged waveform/semantic gates; no performance claim from unit counts.
Candidate57ae68167827d697971a4531506ce27b663708b3 passed all four semantic
jobs in [CI37787653744](https://github.com/CrispStrobe/bw-circuit-ui/actions/runs/37787653744),
including68/68 actual browser scenarios: real palette render isolation and
search/color/placement remain correct. The separate fixed-workload production
comparison missed its predeclared median performance gate. Candidate source
stays frozen and UNMERGED; semantic green does not override that rejection.
This closeout changes only the ledger, not source, packages or deployment.
No unchanged performance rerun or lowered acceptance gate is authorized.

2026-10-08 imported-circuit simulation context — DONE candidate, Codex bwcx.
Branch fable/import-simulation-context-20261008; exact base
2974fe0ea3735560140a3b066bf60ef966f16b5c. Four paths only: this ledger,
src/components/CircuitDesigner.jsx,
test/interaction-rendering-regressions.test.js, scripts/verify-interaction.mjs.
Successful file imports clear starter teaching annotations; invalid imports
retain the existing context. Own-board status distinguishes running, paused,
stepping and stopped-on-error without claiming an MCU program exists.
Preserve external hardware/live/snapshot status precedence. Execute the actual
handler/status source in focused tests, reject annotation/status mutants, and
exercise real file chooser plus running/pause/resume in hosted browser coverage.
No engine/model/clock/instrument math, package/pin/lock, workflow, Lite or
deployment changes. Publish this claim before implementation; final DONE
candidate receives one automatic full exact-head CI before guarded normal FF.
Remote claim4d85d83 preceded implementation. Actual handler tests cover both
successful netlist paths and retain context for malformed/rejected files;
actual status-block tests cover all four own-clock states plus unchanged
external-board and build/probe precedence. Adjacent focused suite70/70 passes,
zero skips. Two isolated production mutants restore stale annotations and the
unconditional MCU status respectively; both fail their named command tests,
then restore cleanly. JSX and browser-script syntax checks pass. The real
passive analog fixture is accepted by the installed engine. Hosted interaction
coverage adds two explicit roll-call scenarios: positive-control starter notes,
actual file chooser import, then visible running/pause/resume status together
with a typed actual board clock that must freeze and resume. No local browser
or fresh waveform/physical/model accuracy claim; full hosted qualification is
pending. The earlier independent LM741 waveform proof stays at its exact
qualified source, not silently relabelled as this presentation candidate.

2026-10-08 cooperative clock hosted red1 evidence — DONE candidate, Codex bwcx.
Existing lane/cooperative-live-clock-20261007 only; exact master
fea2f39cedd5cf29bb96993d796a70de88b6e2fb. Add only
test/meter-integral-consumer.test.js to the existing source/package envelope.
CI37732786208 atb208a205 passed spice-oracle, kicad-oracle and interaction-gate;
test:source-precision passed129/130, with its sole failure an old literal
31c6499 package-SHA assertion after the legitimate60b2f395 package adoption.
Retain the real loaded-package provenance qualification and nonsymlink check;
derive the expected identity from the existing reviewed provenance record, not
a second stale hard-coded pin. Prove a wrong current record/loaded identity
still fails. No production, pin, lock, digest, tolerance or workflow changes.
Publish this claim-only expansion before editing the one test, preserve the
original red and qualify one final forward replacement; browser return held.
Remote expansion6021bd8 preceded the one-test repair. The hosted stale-SHA
assertion reproduced locally on the actual installed60b2f395 package. Expected
identity now comes from the existing reviewed provenance record; its40-hex
format, actual loaded-content/lock qualification and nonsymlink checks remain
mandatory. All22 meter-integral-consumer tests pass, zero skips, including actual
CLI/live ngspice inductor means. Restoring the old identity in the reviewed
record makes this same meter caller fail at the real record/package mismatch
guard, even though its expected value also reads the record; restored. No
production/package/lock/digest/workflow or numeric bound changed fromb208a205.
The failed run remains evidence, not a rerun target. Qualify one forward exact
candidate under the same automatic branch filter before any landing/browser run.

2026-10-08 cooperative designer clock provenance envelope — DONE candidate,
Codex bwcx, existing lane/cooperative-live-clock-20261007 only. Exact current
mastera374782d8f8b3ec2a9f7e2bfbdffbaa0e6d4f4dc. Add only
scripts/board-provenance.json to that lane's nine-path envelope: the existing
provenance guard requires its exact engine commit and runtime-tree digest to
match package.json, lockfile and actually installed bytes. Derive the digest
from the accepted exact source/package, never weaken the guard or use a source
resolution override as installed-package evidence. No generator, provenance
implementation/test, workflow or additional production changes. The original
engine landing and single final CUI qualification requirements remain intact.
Publish this ledger-only expansion before editing the provenance record.

2026-10-07 cooperative designer clock — DONE candidate, Codex bwcx.
Branch lane/cooperative-live-clock-20261007, exact base
c19120365bca1a64ed802e3804274ddb5d587fbf. Nine paths only: this ledger,
src/model/simulation.js, src/model/circuit.js, src/hooks/useCircuit.js,
src/components/CircuitDesigner.jsx, test/simulation.test.js,
test/interaction-rendering-regressions.test.js, package.json, package-lock.json.
Local preparation while upstream Board44f2fe70 qualifies; no consumer candidate
push/qualification/landing or pin edit until that exact engine is accepted and
landed. Reuse its native live API, never copy scheduling/solver code downstream.
Actual-time proxy synchronization; one cancellable timer chain, yielded quanta,
pause/resume and asynchronous50ms single step; simulated-time demo transitions;
control-settling requests through the same clock, external emulator excluded.
Show errors rather than renew budgets or fall back to unsafe bulk advances.
Deterministic fake-timer/controller and real proxy/handler tests with negative
controls; real engine/browser waveform qualification remains separately required.
After upstream acceptance, exact package/lock adoption and one full CUI CI.
No importer, device model, tolerance, finite CLI budget, scope/meter renderer,
other target, Lite package or deployment change. Remote claim before edits.
Remote claima374782 preceded local-only source preparation. One timer chain
yields after native16-interval quanta and verifies each receipt against actual
board time. Pause discards automatic backlog;50ms steps stay asynchronous,
cannot stack and cannot be extended by a control-settling request. Cleanup and
green-flag/stop cancel outstanding work. Model/hook proxies preserve actual
partial/error time; there is no ordinary-advance fallback. Demo transitions
follow250ms simulated half-periods, not timer callbacks; external emulator
clocks are excluded. The same chain handles paused/build-mode control settling.
Errors stop the chain and are visible; speed is explicitly a target rate.
Sixteen new deterministic controller/proxy/actual command tests plus adjacent
surface66/66 pass, zero skips. Seven isolated mutants reject synchronous
draining, retained pause backlog, stale post-stop callbacks, wishful model time,
external-clock collision, wrong demo scale and extended single-step horizon;
all restored. Installed Rolldown parses all four changed source modules.
These are scheduling/forwarding checks, not React/browser or waveform proof.
Package files remain unchanged at Board31c6499. Keep this implementation local
until Board44f2fe70 is accepted/landed, then adopt its exact package/lock, mark
DONE in the final candidate and qualify full CUI CI before landing. No CUI
candidate push, manual dispatch, consumer adoption or deployment occurred yet.
Additional local source-bound integration exercises the real LM741 through
the controller and Circuit proxy, not a receipt stub:250us of device work
yields between timer callbacks, wraps a16-point sample ring, and every point
agrees with its absolute-time finite-gain sine reference within4mV. Substituting
an ordinary bulk advance in the proxy rejects at the actual controller receipt
check; restored. Combined67/67 pass with an explicit module-resolution override
to upstream source60b2f395; this is NOT installed-package or browser proof.
The exact installed package remains31c6499 pending upstream landing. Engine
44f2fe70 passed CI37702752012 and Harris37702752065, but upstream master advanced
with oracle-install time bounds only. Source-identical merge60b2f395 passed65/65
locally and is awaiting fresh CI37728820745/Harris37728820757. No pin changes yet.
2026-10-08 adoption preflight: remote expansionfea2f39 adds only the existing
scripts/board-provenance.json record, then merges into this preparation without
changing source. Harris37728820757 passed; CI37728820745 remains queued, so
engine landing/package edits stay held. The sparse engine tree omits runtime
files: refuse its partial filesystem digest. Exact git-object enumeration of
all305 tracked package/source runtime files at60b2f395 yields SHA256
ef4c964e4d46838700b8780097b716f2c9e1e0e34092e45853d25269aa9a32c7.
The same independent object enumeration reproduces the existing reviewed
31c6499 package digestdf92359f over302 files exactly. This is a source preview,
not installed-package verification; adoption must still check actual installed
bytes with the unchanged provenance guard. The package range contains19 changed
runtime/package paths, so full consumer qualification cannot be substituted by
the focused clock tests. No shared node_modules install was modified.
Final adoption update: exact engine60b2f395 passed CI37728820745 (test, corpus,
vectors and vectors186; declared optional vectors-full skipped) and
Harris37728820757, then guarded normal FF landed master at that same identity.
This forward consumer candidate adopts that exact package/lock and the derived
305-file runtime digest in the existing provenance record.
The generated lock also carries the engine's existing transitive avr8js pin
feea84c43e36e578841b5fce640202823b69b7f7 (0.21.1-bw.1), replacing registry0.21.1;
this follows the accepted engine package, not an independent dependency choice.
Remote expansionfea2f39 preceded that record edit; all four source modules parse and sibling
pin/source-authority checks9/9 pass. Prior native source-bound67/67 and eight
isolated restored mutants remain focused evidence, not installed dependency or
browser qualification. Shared node_modules remains untouched; a fresh hosted
install must pass the unchanged loaded-content provenance guard and all four
CUI jobs. Push this exact final candidate once as
fable/cooperative-live-clock-20261008 to use the existing automatic CI filter;
no manual duplicate, PR-only trigger or workflow change. Freeze until terminal
results, then recheck current master/ancestry before normal guarded landing.
The separate absolute-time browser/ngspice return remains required and held
for this consumer's qualification/landing. No Lite adoption/deployment claim.
Private worktree dependency installation completed without changing the former
shared dependency target. Actual installed-package provenance passes with
logicalIsSymlink:false and the exact reviewed commit/lock/runtime digest.
Focused installed-package suite85/85 passes, zero skips: controller/proxy/command
and interactions, native LM741, UniversalOpamp2, loaded provenance, every called
Board method and importer/exporter required engine fields. No module-resolution
override was used. A wrong-runtime-digest mutant fails the actual loaded-package
test by name; restored. Full hosted CI/browser remains the landing gate.

2026-10-07 relative-source live wiring hints — DONE candidate, Codex bwcx.
Branch fable/relative-source-wiring-hints-20261007, exact base
39f8ca8a025aaa451bda6e99fea0c8436e40b4ac. Three paths only: this ledger,
src/components/BoardCanvas.jsx, existing test/interaction-rendering-regressions.test.js.
Remove the absolute positive/ground classification of voltage-source terminals
from live target hints; preserve fixed VCC/board-rail-to-ground warning hints.
Execute the real ordinary-JS classifier and caller conflict expression with
negative/series/floating source and fixed-rail controls, plus isolated mutants.
No solver/DRC/model/CLI/package/lock/workflow/importer/Lite changes. This is a
hint-policy contract, not a claim of browser pointer/rendering qualification.
Remote claim before implementation; one exact-head full upstream CI, guarded FF.
Remote claimf4890f8 preceded the three-path implementation. The classifier now
returns no absolute rail identity for a voltage source; fixed rail behavior and
the caller's valid-target gate remain unchanged. Three new real-policy/caller
tests cover both gesture directions for relative sources, all existing fixed
rail spellings, standalone symbols, unknown signals, same-role pairs and invalid
targets. Restored adjacent suite61 passes/0 fails/2 pre-existing relay skips.
Three isolated production mutants reject restored absolute source roles,
removed fixed VCC identity and disabled caller warning, with restoration.
This does not add graph-aware live source-short detection or classify new rail
spellings; completed-circuit DRC remains the separate safety check. Full
upstream hosted qualification pending; no actual pointer/rendering claim.

2026-10-07 relative voltage-source DRC — DONE candidate, Codex bwcx.
Branch fable/relative-source-drc-20261007, exact base
ad05927ea68ae7c4c0e6f5640eb198342940c5ea. Three paths only: this ledger,
src/model/drc.js, existing test/drc.test.js. Measured valid negative5V and
series10V controls currently receive false supply-short warnings. Treat source
pos/neg as relative terminals, retaining fixed VCC/board-rail-to-ground checks.
Detect a source's own shorted terminals separately; explicit DC zero is a
valid redundant constraint. Preserve dangerous reversed explicit DC supplies
across fixed positive/ground rails with a named polarity warning, not a false
short assertion. Keep waveform/unknown-source judgments conservative; do not
claim general voltage-constraint solving. Native valid topology/voltage tests,
real short/fixed board conflict/reversed polarity controls and isolated mutants.
No solver/model/UI component/CLI/pin/lock/workflow/importer/Lite/deployment edits.
Remote claim before implementation; one exact-head upstream CI before guarded FF.
Remote claimc65b3ca preceded the three-path implementation. Restored DRC/
rendering/LM741 suite58 passes/0 fails/2 pre-existing skips (relay coil current
and relay pin direction). Eight new tests cover native signed/floating/series
load voltages and checker-only fault topology; invalid shorted sources are not
claimed as accepted engine circuits. Four real one-line production mutants
reject absolute source roles, omitted self-short detection, omitted polarity
warning and false zero-source short, with restoration. Live wiring-target hints
still have their own absolute-source assumption and are explicitly outside this
DRC patch. Exact39f8ca8 passed all four enabled jobs in CI37639516840 and
landed master by guarded normal FF. Actual standalone browser proof accepts
five valid dual-rail contexts without SHORT overlays and one deliberately
shorted source retaining its visible warning; instrument controls unchanged.

2026-10-07 meter probe placement rearm — DONE, Codex bwcx.
Branch fable/meter-probe-rearm-20261007, exact base
16749d6c9ac299e91571dff84d649d7834576b50. Three paths only: this ledger,
src/components/CircuitDesigner.jsx, existing
test/interaction-rendering-regressions.test.js. Actual standalone browser testing
reproduced stale placement: after A is placed, arming B replays
the old receipt and immediately stops placement; both visible probes name A's
net. Clear the prior placement receipt before arming a new probe. Preserve
probe identities, actual terminal-hit delivery and meter measurement semantics.
Focused real-handler command test plus removal mutant; hosted upstream gates
and downstream actual browser regression before claiming instrument acceptance.
No solver/model/pin/lock/CLI/workflow/other renderer/Lite/deployment changes.
Remote claim first, normal exact-head qualification/guarded FF only.
Remote claim712ee42 preceded the three-path repair. Real handler command/order
contract passes for rearming both A and B; actual production reset-omission
mutation fails on the stale terminal receipt. Restoration plus adjacent
rendering/LM741 suite16/16 passes, zero skips. The handler test does not claim
React effect/browser integration: hosted downstream actual probe clicks remain
the acceptance proof, preserving the original red and screenshot. Full upstream
automatic exact-head CI37628064822 passed all four enabled jobs; exactad05927
landed master by normal guarded FF. Actual standalone browser probe/sign/zero/
fault/restoration regression also passes; no installed Lite/deployment claim.

2026-10-07 SPICE node identity — DONE candidate, Codex bwcx. Branch
fable/spice-node-casefold-20261007, exact base91ee6f73464381e2f48ff5f36f60a3a7235cd4b5.
Three paths only: this ledger, src/importers/spice.js and existing
test/spice-import.test.js. Merge case-insensitive node spellings while retaining
first spelling in netNames, including mapped subcircuit ports and instance-local
nodes; keep different instances/numeric labels distinct. Replace the internal
string ground sentinel with an unforgeable identity so authored __GND__ remains
an ordinary node. Preserve true0/gnd policy and existing explicit fallback.
Prove native OP/transient/round-trip behavior against authored ngspice controls,
subcircuit scoping, unchanged no-case-variant imports, hostile names and actual
case/port/ground production mutants. No solver/model/source-analysis guard,
exporter/GUI/package/pin/workflow/Lite/private corpus change. Remote claim before
implementation; one final automatic exact-head CI, all enabled jobs green before
guarded normal FF. Prior max-step lane landed91ee6f7 on37591253487 all four green;
its package/lock/provenance actually name Board31c6499, correcting the stale
Boarda1126312 statement below without moving any package.
Remote claim191defe preceded implementation. Combined importer/source-analysis/
singleton/foreign-deck/controlled-source surface109/109 passes, zero skips.
Six new controls cover no-variant equivalence, first spelling, mapped ports,
independent instance internals, five ordinary ground-like names, round trips,
actual ngspice DC plus every21 authored PULSE observations, and three isolated
production mutants refusing through actual native topology/solve consequences
with restoration. Early test harness repairs used the actual solver-refusal
code, explicitly printed ngspice time, and read the existing voltage-array field;
no production guard or tolerance was relaxed. One fresh exact-head CI pending.

2026-10-07 CLI authored maximum integration step — DONE candidate, Codex bwcx.
Branch fable/cli-measure-max-step-20261007, exact base
4f35519f156916bc30e7fcc2948e6dcc27fae394. Four paths only: this ledger,
bin/bwc.mjs, existing test/cli-measure.test.js, docs/CLI-INSTRUMENTS.md.
Expose measure --max-step TIME through the existing engine-owned maxStepSec
option before power/state exists. Optional only, strict finite positive parsing,
measure-only, no profile/tolerance/work-limit changes, no default behavior change.
Keep observation timestamps/sample rate independent of internal integration.
Use real CLI positive/refusal/default-equivalence tests and the measured authored
RC pulse differential-voltage case; finer steps must reduce error without
widening its fixed envelope. Local accuracyMet remains local-step status, never
a global/physical accuracy claim. No engine/model/importer/browser/source-analysis,
package/pin/workflow/Lite/corpus edits here. One final automatic exact-head CI;
normal guarded FF only after every enabled job succeeds.
Remote claim b84114f preceded the four-path implementation. Local targeted
controls pass3/3 (86 unrelated tests excluded by the name filter), using the
existing compatible Board31c6499 installation to avoid a second dependency
copy. These are mechanism checks, not exact-declared-package qualification;
automatic hosted CI must install and verify the declared Board31c6499.
Controls cover both profiles, requested-clock preservation, invalid/oversized
steps, wrong-command refusal and the actual RC pulse differential-voltage
counterexample. Default-envelope failures remain explicit; 2us steps reduce
worst error by more than4x within the original100uV+1e-4-relative envelope.
Early test-only failures were an existing requested-profile metadata difference
and binary64 rounding after explicit step refinement, not suppressed production
failures. Metadata equality and numerical source agreement are checked separately.

2026-10-04 Same-point source OP conservation evidence — DONE candidate, Codex bwcx `/root`.
Own clean wt-cui-adp-cli-precision-20261003, branch
fable/source-op-kcl-evidence-20261004, exact base
6cfe5561dd173655a857e5ab0c029b11c7f92b35. Four paths only: this ledger,
src/model/source-analysis.js, test/source-analysis.test.js,
docs/CLI-INSTRUMENTS.md. Opt-in nativeStaticKcl must inspect the same full strict
OP point before normalization, with explicit dc-value waveform bias provenance.
No second solve, default output change, oracle-KCL promotion, solver/model,
importer/GUI, package/pin, workflow, Lite or private corpus edits. Non-OP and
unavailable OP authority remain explicitly not-run. Prove default equivalence,
one solve, positive/negative/zero controls, waveform DC bias, and actual signed
current omission/reversal/indeterminate mutations. Remote claim precedes edits;
one final exact-head automatic qualification, guarded normal FF on green.
Remote claim1702e7d preceded implementation. Opt-in audit now uses the one
existing dc-value solve before normalization; default shapes/values unchanged.
Focused source adapter/KCL checks32/32; broader CLI/precision/adapter/KCL suite
131/131, zero skips; provenance/registration10/10, zero skips. Final source
adapter rerun27/27 includes explicit AC/DC/transient not-run assertions.
Actual producer mutations reverse source current, omit a terminal, or mark
indeterminate authority: separate conservation fails/refuses while ordinary
status remains independently judged, then restored execution passes.
No private corpus counts, oracle authority, solver tolerances or package pins
moved. Automatic exact-head qualification pending; no main implementation push
or deployment claim before green.

2026-10-04 Static operating-point CLI KCL audit — DONE candidate, Codex bwcx `/root`.
Clean reused own isolated wt-cui-adp-cli-precision-20261003, branch
fable/cli-op-kcl-20261004, exact base e3a3ffe6fa5eca6edac7aef249a90c46efb6a514.
Seven-path envelope ONLY this ledger, bin/bwc.mjs, new pure
src/model/operating-point-kcl.js, new test/operating-point-kcl.test.js,
existing test/cli-measure.test.js, docs/CLI-INSTRUMENTS.md and package.json
(test:source-precision registration only; no dependency or package identity change).
Add explicit op --kcl diagnostic using the actual resolved topology and strict
OP positive-into-terminal maps, with text/JSON, complete current coverage,
per-net/per-part residuals, and failed/unavailable/indeterminate refusals.
Keep defaults, solver/models, source-analysis adapter, importer/GUI, pins/locks,
workflows, private corpus and Lite unchanged. Native measurement of divider,
signed I source, VCCS and R/L/C controls found complete finite current maps and
0 to1pA residuals; this is feasibility evidence, not corpus/oracle qualification.
Prove signed analytic/ngspice controls, missing/duplicate/nonfinite/overflow/
indeterminate authority, and actual altered-current admission mutants.
Remotely merge claim before edits; one frozen exact-head upstream qualification.
Claims945d0287/9eaa1070 preceded their respective implementation paths. Complete
source-precision suite127/127, zero skips; adjacent OP/UI/test-registration
surface27/27, zero skips. Four authored ngspice controls independently compare
eight signed source/resistor currents, including negative and genuine zero.
Three isolated real CLI native-current mutations reverse source signs, omit a
terminal or mark source current indeterminate: fail/refuse as intended, and the
next ordinary process passes. Empty/duplicate/malformed topology, ground-current
injection, nonfinite/overflow and missing maps refuse with no partial pass.
Native ground labels legitimately expose empty maps; they are not injections.
Local cold package symlink rejected provenance and lacked dependency resolution;
restored an ordinary installed copy and independently verified unchanged runtime
hashdf92359f3a61914ce3ce7c716052dc365c51946ca92afbe91cf7ddc58f50856f.
No guard weakened, dependency/pin/model/solver/default output changed. CLI output
includes every signed terminal, per-net and per-part residual, fixed diagnostic
allowances and explicit non-oracle/nonphysical/nontransient claim boundaries.
This does not retroactively turn the prior300 corpus KCL-not-run rows into passes.
Landed6cfe556 after exact topic CI37198392169 passed all four jobs; automatic
master alarm37200207991 also passed. Lite adoption is separately tracked.

2026-10-03 Finite ADP7118 CLI precision stream — DONE candidate, Codex bwcx `/root`.
Clean reused wt-cui-adp-cli-precision-20261003, new branch
fable/adp7118-cli-bounded-stream-20261003; exact CUI base
494337a619aba4181a92f73ad2b8fc271ae83ad5. Ten paths: this ledger;
package.json/package-lock.json; scripts/board-provenance.json; bin/bwc.mjs;
src/model/circuit.js; src/model/instrument-report.js; test/cli-measure.test.js;
test/meter-integral-consumer.test.js (installed pin assertion only);
docs/CLI-INSTRUMENTS.md. Adopt landed Board31c6499a617e274505386dbbc9d3a955e8f527ac;
stream runtime/tests match exact qualified3bcb4321 CI37145381419 and
Harris37145381364. One finite native capture for the existing ADP/R/C/static-DC
zero-state <=1.2ms domain, <=200 synchronous provisional observations and
unchanged cumulative work ceilings. Bind final receipt to endpoint/limits/work/
step/count; throw inside observers, explicitly fail partial output, publish no
qualified summary/CSV/success receipt on capture failure. Preserve passive batch
and interactive watch. Prove installed real CLI waveform/mean/current against
independent RC/clamp references, shifted partitions, later-chunk exhaustion,
missing API/bad receipts and load-bearing bypass/reset/success mutants. No
Board/model/solver/tolerance/importer/exporter/GUI/workflow/other dependency,
Lite/private corpus/deployment edits. Publish claim before implementation;
one final exact-head hosted qualification and guarded normal landing.
Canonical claim431cf2b preceded implementation; local checkpoint8f5d6b4
was not pushed or treated as qualified. Final combined installed surface26/26,
zero skips: four new stream tests plus adjacent batch/watch/refusal/provenance
and meter checks. Two ADP loads at100kHz/45kHz verify350 provisional observations
against independent continuous clamp/RC at0.5uV, mean at1uV and signed KCL.
Native90kHz misaligned inrush honestly exhausts200 entries after actual output;
no budget relaxed. Lowered later-chunk cap, observer read failure, missing API,
ordinary-advance bypass, forged step/count and >200 admission all refuse with
the intended terminal/no-artifact behavior. Reset and receipt-guard mutants red
real refusal oracles; isolated processes/data modules preserve production bytes.
Initial forged-receipt test wrote an unused field; corrected to actual
_lastBoundedAdvance before qualification, rather than accepting a vacuous test.
Package/lock names exact landed31c, loaded nonsymlink runtime hash
df92359f3a61914ce3ce7c716052dc365c51946ca92afbe91cf7ddc58f50856f matches source.
Local npm exited0 with ENOSPC warnings for non-runtime receipt payloads; runtime
bytes independently verified. Full clean installation/suites belong to hosted
CI, not a false whole-package local claim. Only task-owned cache/dependencies
offloaded/backed up; no peer folder changed. No Lite/GUI precision/deploy claim.
Hosted ff6e6c CI37148490635: standard3179 tests/3162pass/0fail/17skip;
source-precision119 tests/118pass/1fail/0skip, with the sole red an old blanket
precision-watch refusal expectation. SPICE/KiCad oracles and browser green.
Forward test-only repair checks passive-domain refusal without --json, so a
format conflict cannot mask missing admission. Runtime/package/tolerances
unchanged; replacement needs fresh exact-head qualification, not an old rerun.

2026-10-03 ADP7118 bounded CLI precision — DONE candidate, Codex bwcx `/root`.
Isolated wt-cui-adp-cli-precision-20261003, branch
fable/adp7118-cli-precision-20261003, exact CUI base
6471bf44ec64c86384a6f48fdd9df625e6de5512. Ten paths: this ledger,
package.json/package-lock.json, scripts/board-provenance.json, bin/bwc.mjs,
src/model/circuit.js, src/model/instrument-report.js, test/cli-measure.test.js,
the exact installed-pin assertion in test/meter-integral-consumer.test.js,
and docs/CLI-INSTRUMENTS.md. Adopt landed Board
0f0092051eefb24a364645edbb371d8755dd1ad6, whose runtime/test trees match
qualified 919a7d05 (CI 37113874806 and Harris 37113874812 green).
Admit only one explicitly selected current-limited-envelope ADP7118 with
R/C/DC-voltage-source companions and <=1.2 ms zero-state batch capture.
Use actual engine whole-advance limits and inspect its completion/work receipt;
preserve existing passive/source precision admission and behavior. Test installed
CLI waveform/window-mean against independent piecewise RC references, signed
currents, named refusals and load-bearing boundary mutations. No importer,
exporter, GUI, solver/physics, workflow, other dependency, Lite or deployment
edit. Publish claim before implementation; qualify one final frozen head.
Remote-first claim 4b8acd5 preceded all implementation. Package/lock and actual
non-symlink installed artifact agree at runtime fingerprint
310ac16b1b528678bdaa23ca1549ed075bb3615a663458a3f7f3f460c226f244.
Six new focused tests pass without skips: overload and inrush CLI captures
check 240 timed observations at 0.5 uV, means at 1 uV and independent storage/
load delivery plus signed KCL; ten named domain/refusal cases publish no JSON
or CSV. Real CLI missing-API, one-solve exhaustion and ordinary-advance bypass
controls all refuse, and deleting the completion-receipt guard makes its oracle
red. Proxy failure preserves actual partial clock rather than requested time.
Installed provenance/meter adjacent suite 23/23 green, zero skips, including
live ngspice sine/PULSE/inductor means. Earlier precision sweep 22/23 green
with the only red a new test's floating-point timestamp equality; corrected
that to the integer-nanosecond formula and all six new tests repeated green.
The first fixture omission of explicit rOut/currentLimit was likewise a new
test mistake, not a physics change. No reference bound or existing tolerance
weakened. Hosted full exact-head qualification remains pending; no downstream
Lite adoption or deployment is claimed by this upstream candidate.
Final docs audit also corrected two older passive-only statements in the same
declared guide, retaining the legacy datasheet-envelope refusal and adding the
explicit current-limited parameters/command. This docs-only forward correction
does not alter the tested runtime, package or test bytes.

2026-10-02 Installed ADP7118 startup CLI adoption — DONE candidate (hosted pending), Codex bwcx `/root`.
Clean reused wt-cui-measurement-receipt-20261001, branch
fable/adp7118-startup-installed-cli-20261002; exact CUI base
c307c7494616a03f71b49c2d3cefc9ce44845f6b. Seven-path envelope: this row,
package.json, generated package-lock.json, scripts/board-provenance.json,
existing test/cli-measure.test.js, the exact installed-pin assertion in
test/meter-integral-consumer.test.js, and docs/CLI-INSTRUMENTS.md. Adopt landed
Board 944d1357e093fdb4c65bed65de378e1128dfc1ac, whose runtime and startup
repair are identical to exact qualified 3c0eeb4c (CI 37037332946 and Harris
37037333051 both green); merged focused surface 88/88, zero skips.
Bind the actual installed artifact, not a checkout override. Exercise shipping
CLI scope/CSV and capture-window mean against the independent authored
envelope/RC solution, plus reactive overload/high-inrush and precision admission
refusals with no successful numeric batch output or CSV. Keep the legacy
device default unchanged and disclose the bounded interpolation, not an ADI
transistor-model certificate. No Board/source physics, importer/exporter, GUI,
other dependency, workflow, private corpus, Lite or deployment edit. Publish
this claim before implementation; exact-head hosted qualification before landing.
Scope expansion measured one literal old-pin authority: the existing meter
integration package assertion correctly reds at the new installed SHA. Update
that assertion only, retaining its actual loaded-artifact/symlink qualification.
The broader local sweep was stopped under VPS load above 20, not called green;
full qualification belongs on hosted CI. No other executable stale-pin readers
were found in test/ or scripts/ for the old SHA/runtime fingerprint.
Exact package/lock/provenance now name the landed Board; loaded installed
runtime fingerprint a466d2a77c484c6bf1689c7d5f27e3a07aa4d8d3ff4d20f46cd25868f8dc9db0
matches the landed source using the same byte-based hash function. Actual
installed CLI startup tests pass 2/2 with no skips: 120 finite time-aligned
scope observations and independent RC/window-mean checks, two reactive-limit
refusals with empty numeric stdout/no CSV, and named precision admission.
The existing exact installed-meter pin assertion now passes 1/1 after its
one-line mechanical update. Package provenance qualifies without a symlink
or checkout override. The broader local run is explicitly incomplete: stopped
under load above 20, with 44 passes, the old-pin failure and cancellation;
it is not a full-suite green receipt. Hosted exact-head CI remains mandatory.
No installed CUI main, Lite or deployment adoption is claimed yet.

2026-10-02 CLI physical op-amp capture audit — DONE candidate, Codex bwcx `/root`.
Clean isolated wt-cui-measurement-receipt-20261001, branch
fable/cli-physical-opamp-audit-20261002; exact base
e0aea6bd16b4fcde53f5f7a5b1e21c71c2092916. Three-path envelope: this row,
existing test/cli-measure.test.js and docs/CLI-INSTRUMENTS.md. Exercise actual
LM741/LT1001 signed large-signal slew and small-signal settling through shipping
CLI scope/watch/CSV and explicit model-contract reference controls. Existing
component tests are not an end-to-end measurement proof. No solver, parser,
GUI, package/pin, workflow, corpus or other repository edits; unchanged
tolerances, and no transistor-level/vendor-macromodel physical accuracy claim.
Reproduced implementation defects require a separately bounded upstream fix.
Eight actual CLI cases pass with zero skips: two parts, two amplitudes and both
polarities; 2560 time-aligned input/output observations checked against authored
source and discrete behavioural bounds, then every watch/CSV pair compared.
Eight isolated +0.1 V corrupted-reference CLI runs each reject exactly one point;
same-model replay is explicitly not independent oracle evidence. Adjacent
part-integration/scope surface 30/30, zero skips. Initial new tests incorrectly
expected report rather than summary and continuous slew rather than the stated
300 ns update cadence; corrected the test assumptions, not production behavior
or existing tolerances. A further counts-shape assertion omitted two real fields;
now asserts both. No underlying solver failure found in these eight fixtures.
Single automatic exact-head qualification precedes guarded normal upstream FF.

2026-10-02 Instantaneous meter operand authority — DONE candidate, Codex bwcx `/root`.
Isolated wt-cui-measurement-receipt-20261001; branch
fable/meter-fallback-coercion-20261002, exact base
3a44883095223f33689d0c0e16695c9ba2ee8757. Three paths only: this row,
src/model/multimeter.js and existing test/multimeter.test.js. Reproduced public
bare-circuit voltage fallback subtracts null/string/boolean operands and falsely
reports 0 V before the outer finite-result check. Validate BOTH raw operands
before subtraction, retaining finite signed/zero and the averaged path. Exercise
each operand independently with exact fallback tests and two guard mutants.
No solver/importer/acquisition/browser/package/pin/workflow/other repository
edit. Current Lite release remains byte-frozen and independently observed;
this forward fix must qualify upstream before a later bounded adoption.
Each new operand regression fails first on null before the repair. Adjacent
actual-meter/fault/live-ngspice surface 59/59 and scope-tools subset 28/28,
zero skips (overlapping counts not summed). Two isolated removed-operand-guard
mutants make null-as-zero rejection assertions red; source remains pristine.
Finite signed/true-zero fallback controls and averaged-path non-use of raw nodes
pass. Exactly three new tests and five-line operand repair; full exact-head
automatic qualification required before guarded upstream landing.

2026-10-02 CLI storage waveform audit — DONE candidate, Codex bwcx `/root`.
Clean wt-cui-measurement-receipt-20261001; branch
fable/cli-storage-waveform-audit-20261002; exact base
d252ba72122915b7783e9907b3742cb5eb26c03f. Three-path envelope: this row,
existing test/cli-measure.test.js and docs/CLI-INSTRUMENTS.md. Extend actual
shipping CLI scope comparisons to zero-state RC/RL storage response using live
independent ngspice plus closed-form controls, exact timestamp/count/sign checks
and corrupted-reference reds at unchanged tolerances. Inventory existing SINE,
PULSE, signed means and 1x/10x loading coverage instead of duplicating it.
Unsupported op-amp/LDO dynamic models remain named limitations, not inferred
physical success. No solver/importer/acquisition/GUI/pin/workflow/corpus edits;
any newly reproduced implementation defect requires a bounded upstream repair.
Also audit generic static opamp clipping against an independently stated ngspice
gain/rail/output-resistance equation, explicitly not a physical macromodel claim.
Five new actual CLI circuits pass 1800/1800 time-aligned observations across
nine probe locations: four signed RC/RL cases (two locations each) plus one
static-clipping case. Independent closed-form controls judge ngspice itself;
five corrupted-reference CLI executions each fail exactly one observation.
Adjacent selected precision/domain/probe suite passes 12/12, zero skips (its
RC/RL cases overlap the five-case count and are not summed). Initial CSV-only
test red was the new test treating two labelled channels as one table; repaired
the parser to assert both complete 200-row sections, without dropping rows or
changing tolerances. No solver error found in these bounded cases. Full hosted
qualification remains mandatory; private few-hundred-circuit replay follows.

2026-10-02 Browser instrument fault/recovery — DONE candidate, Codex bwcx `/root`.
Reuse clean isolated wt-cui-measurement-receipt-20261001; branch
fable/browser-instrument-fault-20261002; exact base
097738d3df94fa4e5d31ed9fea2842d84968dea9. Nine-path envelope: this row;
src/components/ScopePanel.jsx and Multimeter.jsx; src/model/scope-tools.js;
existing test/scope-tools.test.mjs; dev/measurement-fault.html and .jsx;
existing scripts/verify-interaction.mjs; docs/CLI-INSTRUMENTS.md.
Preserve held valid waveform but invalidate its image and expose actual capture
refusal even while paused; disable invalid exports. Real-component browser
fixture uses installed Circuit/Board, healthy voltage, real constraint fault,
sticky refusal across recovery, and explicit fresh-probe/recapture recovery.
Register named browser scenarios and prove pure-helper failure identity plus
actual browser trace-pixel/display/refusal controls. No solver, importer,
acquisition numerics, package/pin, workflow, other repo or corpus edit.
Local narrow execution of the exact registered browser scenario block passes
3/3 with zero page errors using actual installed engine/Circuit/UI components.
Healthy 1-to-2 V change preserves held image byte-for-byte; genuine VBAD
constraint fault clears actual colored pixels, refuses meter/CSV, and recovery
cannot resurrect old history. Reversed fresh meter returns -1 V and explicit
remove/re-add scope yields a fresh trace/export. Removing the real canvas-clear
call genuinely reds held-trace behavior, then source restored and 3/3 repeated.
Adjacent scope-tools/timebase/scale tests pass 19/19, zero skips. Full hosted
browser interaction/oracle qualification still required before landing.

2026-10-02 Nonfinite multimeter boundary — DONE candidate, Codex bwcx `/root`.
Isolated clean wt-cui-measurement-receipt-20261001; branch
fable/meter-nonfinite-authority-20261002; exact base
c76dcc4440e456456c46f4808657d02a632c3ba8. Three-path envelope: this row,
src/model/multimeter.js and existing test/multimeter.test.js. Refuse nonfinite
or nonnumeric voltage/current/resistance values before successful display/SI
formatting; preserve signed finite readings, actual zero, powered resistance
refusal and existing units. Reproduced NaN voltage displays NaN without a note.
Executable regressions and isolated removed-guard mutations must red. No solver,
importer, waveform acquisition, browser, package/pin/workflow or Lite changes.
Browser fault/recovery and broad CI waveform/corpus audits are subsequent lanes.
One exact-head automatic qualification then guarded normal FF, no duplicate.
Local adjacent surface passes 54/54, zero skips, including actual installed
Circuit fault/recovery and live ngspice sine/PULSE integral controls. Seven new
tests cover all three typed finite-result boundaries and instantaneous fallbacks.
Three isolated executable source mutants, each removing exactly one finite guard,
red on the actual NaN display; pristine source never rewritten by mutation probe.
No normal-solver NaN finding or universal physical accuracy claim is inferred.

2026-10-02 Live-fault and placeable meter consumer — DONE candidate, Codex bwcx `/root`.
Clean reused worktree wt-cui-measurement-receipt-20261001, new branch
fable/live-fault-bench-availability-adoption, exact base
0ff3edca0c9848b6383360ff50c4ecfa66938039. Seven-path envelope: this row;
package.json/package-lock.json exact qualified Board pin;
scripts/board-provenance.json; existing test/meter-integral-consumer.test.js
and test/cli-measure.test.js; docs/CLI-INSTRUMENTS.md.
Adopt upstream live-exception and analog device-state availability repair after
it qualifies and lands. Prepare local regressions now: real Circuit control fault
must turn shared GUI meter readings unavailable; capture history stays invalid
after recovery; transient CLI faults must refuse without false final reports;
actual installed placeable meter state must be nullable/unavailable, with valid
nonzero/zero recovery. No source copy, UI/artwork, importer, solver, workflow,
other dependency, Lite/corpus or deployment edits. Existing CLI handlers and
shared meter model already catch these errors; do not duplicate engine logic.
Upstream source 9b9ebff4 passed CI 36977432739/Harris 36977432742; main
7977 total/7688 pass/0 fail/289 documented environment skips. Board landing
c0dea37a3bb44b5a425e08ad16389adc5c8bb711 includes an independently green,
disjoint CPU-tools/evidence merge, unchanged repair patch and runtime identity,
and merged 53/53 proof recorded in its ledger. Adopt that actual landing here.
Actual installed non-symlink Board, package/lock/provenance and independent
source runtime hash agree:
c041236c666443948f0acbc86ad783bdc69ede047f5e6c86536260c16b228924.
Lock changes only Board pin/resolution/integrity. Installed adjacent surface
87/87, zero skips, including shared GUI/placed UI meter refusal after a real
control exception, sticky scope interval across recovery, and all three native
bench devices' unavailable/null state followed by nonzero, zero and power-off
recovery. Both new Circuit cases genuinely red against old installed 373c300a
(stale 1.000 GUI value and missing native availability). Upstream separately
rejects six buildable mutants. Real installed CLI regressions pass 16 constructed
requests: prior returned-failure/valid-zero controls plus transient batch/watch
exceptions retaining valid early observations but no success final. Name-filter
runner is 2 pass/56 deliberately unselected tests, not 58 passes. No new browser
face rendering, corpus/ngspice agreement denominator, universal completion,
Lite adoption or deployment asserted. One final exact automatic CI precedes FF.

2026-10-02 Failed-solve instrument consumer — DONE candidate, Codex bwcx `/root`.
Clean reused worktree wt-cui-measurement-receipt-20261001, new branch
fable/failed-solve-instrument-adoption, exact base
b9299b61379abeafad518bfade4fdfe2c7467e62. Eight-path envelope: this row;
package.json/package-lock.json exact qualified Board pin;
scripts/board-provenance.json; bin/bwc.mjs named scope capture refusal for
batch/watch; existing test/cli-measure.test.js and
test/meter-integral-consumer.test.js; docs/CLI-INSTRUMENTS.md.
Two parallel independent ideal sources reproduce failed live solve but numeric
zero scope/meter success in batch/watch. Upstream Board 21481d64 is qualifying:
local consumer preparation allowed, pin/landing held until upstream green and
landed. Preserve valid zero and precision's existing cycle refusal; prove actual
installed non-symlink artifact, shared GUI meter unavailable, and scope-only CLI
clean refusal before JSON output with a load-bearing error-handler mutation.
No source copy/fork, solver, importer, UI canvas, workflow, corpus, Lite, other
dependency or deployment changes. Existing ScopePanel catches invalid data and
does not render a false trace; no new browser-click proof or explicit UI alert.
Upstream prerequisite landed at 373c300ab53531ce525e843d2ae0deef97ee2cf7:
source 21481d64 CI 36973086306/Harris 36973086267 both green; disjoint master
f4deb08a CI 36973146456/Harris 36973146432 both green; unchanged runtime and
repair patch identities plus merged 75/75 documented in the upstream ledger.
Actual installed package/lock/provenance identity matches runtime SHA256
12ca8d699c369fce71f9641e2992f96b0f0a96bc326c649d1d98c6ff44cb5639,
not a source override or symlink. Lock changes only Board pin/resolution/integrity.
Adjacent source-analysis/provenance/OP/shared-meter surface 85/85, zero skips.
New CLI regression passes all 14 constructed requests (12 failed-solve scope/
voltage/current batch/watch refusals and two valid-zero combined controls).
Focused name-filter run is 1 pass/56 deliberately unselected tests, not 57 passes.
Both new consumer regressions genuinely fail on the previous installed engine
(numeric zero instead of unavailable). One isolated installed-engine CLI handler
mutation genuinely reds at status 1 versus required clean status 2; restored.
No new corpus or ngspice agreement count, universal instrument completion, or
deployment claim. Placeable bench-device readings remain a separate confirmed
follow-up. One automatic exact-head consumer qualification precedes landing.

2026-10-02 Aliased-rail operating-point consumer repair — DONE candidate, Codex bwcx `/root`.
Clean reused worktree wt-cui-measurement-receipt-20261001, branch
fable/rail-current-display-adoption, exact base
f28050df9a31ac3a4e68090bad440272b4f86624. Eleven-path envelope: this row;
package.json/package-lock.json exact qualified Board pin;
scripts/board-provenance.json; src/model/operating-point-view.js availability
formatter; src/components/OperatingPointPanel.jsx explicit unavailable labels;
bin/bwc.mjs shared OP formatter and scoped DC current availability check;
existing test/operating-point-ui.test.js, test/operating-point-reachability.test.js
and test/meter-integral-consumer.test.js; docs/CLI-INSTRUMENTS.md.
Measured unchanged formatter falsely shows A.vcc=-5 mA although the candidate
Board marks both A/B ambiguous on a 5 V/1 kohm aliased rail. Preserve valid
node/load currents, unique-symbol currents, powered-off zero and source-analysis
policies. Prove actual installed package, both alias orders and real CLI output,
including named unavailable zero self-sources; mutation must restore the false
current display and genuinely fail behavior assertions. No source copy/fork,
solver, importer, source-analysis redesign, waveform, workflow, corpus, Lite,
other dependencies or deployment changes. Local preparation only while Board
qualifies; consumer production landing held until that exact engine is upstream.
Prepared exact Board bef4b3bb package, non-symlink runtime hash
0ab6495f8fb308c6ceda42e17a60ea8f30f52e4a5b764e67ce295cc2ecb5f6d4,
independently equal to source checkout. Lock changes only its pin, resolution
and integrity. Installed OP/shared panel formatter and real bwc op retain 5 V
and 5 mA load controls in both alias orders but explicitly name A/B unavailable;
omitted ideal-zero self-source is named, finite-resistance genuine zero retained.
Real DC sweep refuses a requested unavailable current before JSON output while
valid resistor-current sweep succeeds. Restored provenance/OP/meter/source-
analysis/precision surface 70/70, zero skips. Three isolated executable mutants
red and restored: raw-map owner display (2 tests), missing unavailable labels
(3), removed named DC availability check (1). The last proves explicit reason
selection, not a newly successful numeric sweep: absent raw current still fails
the legacy finiteness guard. GUI proof is shared-model behavior plus component
wiring; no dedicated browser-click certificate claimed. Board current exact
CI/Harris/xv6 qualification remains the first landing prerequisite.
Upstream prerequisite released: qualified bef4 CI 36965389333/Harris
36965389249/xv6 36965389373 all green, with 7905 total/7616 pass/0 fail/289
documented skips in hosted main. Normal FF after proved disjoint F0 evidence
merge landed Board e56eff3d2065b508c765cb621b72e5efe2f947c3; full runtime hash
unchanged and merged rail/census/F0 25/25. This consumer pins that actual landing,
not the held branch. Broader CLI/instrument local surface also passed 89/89,
zero skips (overlaps the 70-test adjacent suite; not a summed case denominator).
One final exact-head consumer branch qualification remains its landing gate.
Reinstalled actual e56 landing and reran the complete adjacent 70/70 with zero
skips; package/lock/loaded non-symlink artifact identity agree. Previous 89/89
broader CLI proof remains applicable because every runtime byte is unchanged.

2026-10-02 Indeterminate-current consumer adoption — DONE candidate, Codex bwcx `/root`.
Reuse clean closed worktree wt-cui-measurement-receipt-20261001, branch
fable/indeterminate-current-adoption, exact base
4eb8bc0e9ea11b4264e5fb72ffab3d78135b733a. Seven-path envelope: this row;
package.json/package-lock.json exact Board pin; scripts/board-provenance.json;
existing test/cli-measure.test.js and test/meter-integral-consumer.test.js;
docs/CLI-INSTRUMENTS.md. Adopt qualified landed Board 81f136c7 after CI
36958927919, Harris 36958927810 and xv6 36958927944 green (7,511 pass,
zero failures, 285 environment skips in hosted main). Runtime pin range
changes only Board/MNA; other additions are source-only CPU diagnostics/tests
and docs, with package/exports/dependencies unchanged. Prove installed non-
symlink identity, actual batch/watch/precision current refusal, valid voltage/
determinate source controls, and imported Circuit/shared GUI meter model.
Mutation must catch fabricated zero behavior independently of provenance.
No CUI production implementation, browser-rendering certificate, parser/GUI,
workflow, other dependencies, corpus, Lite or deployment changes. One final
automatic exact-head four-job qualification before guarded normal FF.
Installed non-symlink runtime hash matches accepted source exactly:
0f829d1e8a656ce241a4e8af8aefa474f97d2c7a67aba933250ef3ff2c9b8cf6.
Only three Board pin/resolution/integrity lines change in the lock. Existing
provenance/source-analysis/meter surface passes 33/33, zero skips, including
live ngspice controls; three selected CLI aggregates pass with 53 unrelated
filtered skips. New aggregate proves 12 unavailable current requests and
six valid captures / 60 scope samples across ground/live batch/watch/precision.
Shared GUI model proves both terminals at three instants, resistive known-zero
and power-off controls, with voltage/load meters unchanged; no browser claim.
Isolated installed-artifact refusal bypass genuinely fails BOTH numerical/
behavioral regressions, independently of skipped provenance test; exact bytes
restored, new tests 2/2 and provenance green. A test-only -0/0 distinction on
the reversed determinate-zero terminal was corrected to absolute zero without
changing production sign behavior or accepting nonzero results. Full suite
and browser/oracles run in the one hosted candidate qualification.

2026-10-01 Source self-constraint consumer adoption — DONE candidate, Codex bwcx `/root`.
Reuse clean closed worktree `wt-cui-measurement-receipt-20261001`, new branch
`fable/source-self-constraint-adoption`, exact base
`bc98cd1d6e5822f7b2dbdedd54c20beb9969a2ab`. Eight-path envelope: this row;
package.json/package-lock.json Board pin; scripts/board-provenance.json;
only finite-positive-source-resistance classification in
src/model/instrument-report.js; existing test/cli-measure.test.js;
the exact installed-pin assertion in test/meter-integral-consumer.test.js; and
docs/CLI-INSTRUMENTS.md. Adopt both upstream same-node source corrections in
one package update; classify resistive sources as nonideal without dropping
endpoint validation or ideal/VCVS cycle checks. Prove actual batch/watch/
precision scope and signed meter results, contradictory-source refusal and
installed package identity, with load-bearing mutations and existing guards.
No CLI parser, engine source copy/fork, waveform, tolerance/work budget,
workflow, GUI, parts/corpus, Lite or deployment changes. Local preparation
was held until upstream qualification and promotion. Upstream exact 6f693b0
passed CI 36915020898 and Harris 36915020900 and landed unchanged on master
2026-10-02: hosted main 7,723 tests / 7,438 pass / zero failures / 285
environment skips; vectors-full intentionally excluded by event policy.
Restored full source-precision surface: 87/87, no failures/skips, including
existing live ngspice integral/AC controls and exact installed-pin identity.
New actual CLI proof: 18 captures / 180 scope points across ground/live,
signed finite-resistance and valid zero-ideal setups in batch/watch/precision;
12 contradictory ideal sources refuse by name without output. Redundant
ideal-source individual current is indeterminate and deliberately not claimed.
Four isolated buildable classifier mutants red and restored: missing resistive
exclusion, finiteness, source-kind and endpoint guards (one named test each).
Helper blob 75dc6526d12e14b078dc8b46ee01f8e0494ae507; runtime tree
b896ef67d116831b36f5453f82a70b2d1f55d3c0b580706886402caf4d70403f.
The first full run was 86/87 solely because an existing evidence assertion
required the previous pin; corrected to the exact new pin without weakening
loaded-artifact checks. Upstream hold released; this final consumer candidate
requires its own exact branch CI before guarded normal FF. No Lite adoption
or deployment is implied by either upstream or consumer landing.

2026-10-01 Finite-range scope summary correction — DONE candidate, Codex bwcx `/root`.
Reused clean `wt-cui-measurement-receipt-20261001`, branch
`fable/scope-summary-range`, exact base `4c3d9cbdc372ef9617dc0685513fcc821b450379`.
Four-path envelope: this row; only summarizeScope arithmetic in
src/model/instrument-report.js; existing test/cli-measure.test.js;
docs/CLI-INSTRUMENTS.md. Actual finite ideal-source controls 1e200 and 1e-200
both exit 0 but report RMS null/zero despite representable correct results.
Scale RMS accumulation to avoid square overflow/underflow; preserve ordinary
finite mean accumulation and use bounded normalized fallback only on overflow.
Prove zero, sign, mixed, maximum/subnormal boundaries, ring order, malformed
samples, ordinary outputs and real CLI batch/watch with independent controls.
No new physical-range, bandwidth, solver, sampling or cancellation-accuracy claim.
Preserve all other helpers/CLI policies, Board/GUI, package pins, workflows,
private corpus, deployment and other lanes. One exact branch qualification.
Final precision suite 85/85, zero failures/skips, retaining all existing live
ngspice/independent controls. New numeric controls include signed zero,
subnormal and MAX_VALUE, mixed 3-4-5 RMS, overflowing mean, preserved tiny
finite cancellation residual, chronological rings and empty capture; nonfinite
sample refusals stay tested. Actual CLI six signed extreme values in batch
and watch: 12 captures / 120 finite samples, correct representable summaries;
these are ideal numeric boundaries, not physical circuits or a corpus claim.
Four isolated mutations genuinely red and restored: old unscaled RMS (2 tests),
missing mean fallback (2), always-normalized mean losing residual (1), lost zero
guard (1). Ordinary mean behavior remains unchanged when its sum is finite.
Restored helper blob 6446b370524cc078d98b5ca2d600dd581e3c0301;
diff/syntax checks clean. Freeze exact candidate for automatic branch CI before
guarded normal FF; no duplicate workflow or identical-head second gate.

2026-10-01 CLI AC reference comparison — DONE candidate, Codex bwcx `/root`.
Reused clean `wt-cui-measurement-receipt-20261001`, branch
`fable/cli-ac-reference`, exact base `1cf4054c32eb0c9e8b335dc74e6172eb4227de8d`.
Five-path envelope: this row; bin/bwc.mjs; new pure
src/model/ac-reference-report.js; existing test/cli-measure.test.js;
docs/CLI-INSTRUMENTS.md. Explicit bounded analyze --expect-ac reference
comparison for every AC analysis/node/frequency in existing native output,
using complex voltages (not phase-only comparisons). Preserve solver/importer,
AC source composition, existing analyze execution and unsupported/refused results.
Prove real CLI RC/RLC curves against live ngspice and independent complex math,
full-grid/identity/finiteness/tolerance failures and load-bearing mutations.
Existing AC adapter reports node voltages, not terminal currents: no new current
coverage claim. No Board, GUI, package/pin, workflow, corpus or deployment changes.
Final precision surface 83/83, no failures/skips; repeated AC cards and unrelated
refused analyses are covered by actual CLI execution. Two constructed circuits
(RC and resonant RLC) give 402 frequency points/1,005 complex voltages against
live ngspice plus independent impedance controls; altered reference point 137
fails exactly once per curve. Four isolated load-bearing mutants red: reversed
phase (1 test), actual-scaled relative allowance (1), forced comparison pass (3),
suppressed mismatch exit (2); restored production formatting and diff check clean.
Initial unit fixture LIN 2 hit the existing ac-grid-not-representable refusal;
corrected to LIN 3 without changing that native refusal or reference tolerances.
Restored CLI/helper blobs aa6206cbaec60413a6bdccba63c3e39d8de8b49f /
73daa93eeb0b385500fd89fd792bd2aa2230248d. One exact automatic branch CI
qualification precedes guarded normal FF; no duplicate dispatch or pin change.

2026-10-01 README refresh — DONE, Codex bwcx `/root`.
Clean reused worktree `wt-cui-measurement-receipt-20261001`, branch
`docs/readme-current-20261001`, base `90c94cb9846b1dd15f677c8f5bc536829f434d04`.
Envelope: README.md and this claim only. Rewrite the user introduction around
current installation, integration, CLI, supported subsets and honest limits;
remove stale counts and campaign narratives without changing historical evidence.
No source, test, package, workflow, pin, deployment or other lane changes.

Claims are effective only after this file is merged to the canonical remote branch. A
claim covers overlapping files and package surfaces, not merely a task title. If a
claim push races, the losing writer must reread this registry and abandon an occupied
lane rather than rebasing a duplicate claim. Existing claims require explicit takeover.

## ACTIVE

| lane | owner/session/worktree | base | scope and status |
|---|---|---|---|
| Bounded CLI strict DC source sweep | `/root` (Codex bwcx), reused clean `/mnt/volume1/code/lego/wt-cui-measurement-receipt-20261001`, branch `fable/cli-dc-sweep` | `e908bbb4ba456d03bad8f5849a251d94dc582c64` | **DONE candidate 2026-10-01; exact hosted qualification before guarded landing.** Five-path envelope: this row; `bin/bwc.mjs`; new pure `src/model/dc-sweep-report.js`; existing `test/cli-measure.test.js`; `docs/CLI-INSTRUMENTS.md`. Explicit bounded DC voltage-source sweep, fresh public Circuit strict operatingPoint per grid point, selected differential voltages/signed terminal currents, finite/native-convergence/rail-conflict and import-blocker refusal. Optional typed full-grid reference comparison with explicit channel identity/units/tolerances and diagnostic exit status; no interpolation, waveform execution or false partial pass. Restored precision suite 79/79, zero failures/skips. Two self-authored circuits each contribute 201 strict operating points/402 selected V/A values against live ngspice and independent closed-form or implicit Shockley controls: total 402 points/804 values, not 402 corpus circuits. Altered reference point 137 fails exactly once in each curve. Descending grids, later conflict after valid zero short, malformed/refused setup and explicit failure flag with finite diagnostics are covered. Five isolated mutants genuinely red: source held at zero (3 tests), unsigned voltage (2), unsigned current (3), forced reference pass (3), ignored convergence flag (1 actual false-success exit 0). All restored; CLI/helper blobs `6b4bbc1e161ca0458f5176ed44d339f36876d2a8` / `06015d52149115fc13d8253212b7c667ad8d1d6d`. Initial parallel-source and exponential-residual test instruments corrected before qualification: singular initial topology replaced with valid zero self-short; independent diode control uses implicit voltage equation at existing 3e-7 V thermal-constant residue bound. Numerical reference tolerances remain 1e-6 V/1e-9 A. Exclude Board physics/source, CUI solver/importer/GUI, existing transient measurement/receipts, package pins/lock, workflows, private corpus, Lite/deployment and other claims. Single exact-head hosted qualification then guarded normal FF; reuse unchanged dependencies under disk pressure. |
| Read-only CLI receipt identity verification | `/root` (Codex bwcx), clean reused `/mnt/volume1/code/lego/wt-cui-measurement-receipt-20261001`, branch `fable/verify-measurement-receipt` | `a8116a9bd3c2ee9edc1df521b1c3096d7487b041` | **DONE candidate 2026-10-01; exact hosted qualification before guarded landing.** Five-path envelope: this row; `bin/bwc.mjs`; existing Node-only `src/model/measurement-receipt.js`; existing `test/cli-measure.test.js`; `docs/CLI-INSTRUMENTS.md`. Bounded read-only `verify-receipt` requires explicitly supplied input/reference/CSV paths, never executing recorded argv or following embedded filesystem roots. Validate fingerprint schema, compare current actual JS/JSON engine/CLI identities, Node version and imported circuit result plus supplied artifact bytes; expose missing/extra/changed artifacts with diagnostic mismatch exit status. Identity agreement is not numerical/independent-oracle agreement or signed provenance, and failed measurement outcome stays separately disclosed. Actual CLI tests prove explicit artifact drift/omission, relocation, runtime/Node changes, malformed/oversized receipts and ignored hostile recorded paths/argv. An override whose entrypoints throw still verifies without executing them. Full restored precision surface passes 75/75, zero failures/skips; existing live-ngspice controls remain green. Three completed isolated mutants red: forced match (2 tests), engine expected hash compared to itself (2 tests), removed 4 MiB bound (valid oversized receipt wrongly exits 0 instead of 2). Restored CLI/helper blobs `8e657bef229cf88cafa877b740a905fb3f84f1eb` / `052e86b6395eae4fd0dc23b2b0669a41fea31252`. Preserve measure/acquisition/solver/importer/GUI/package pins/lock/workflows/corpus/Lite. One exact-head hosted qualification then guarded normal FF. Reuse clean closed worktree/dependencies at unchanged lock to avoid allocating another tree on the nearly full VPS. |
| CLI replayable measurement receipts | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-measurement-receipt-20261001`, branch `fable/measurement-receipt` | `1936c1aceba87dcaf453c6708718afd52aa1aa83` | **DONE candidate 2026-10-01; exact hosted qualification before guarded landing.** Five-path envelope: this row, `bin/bwc.mjs`, new Node-only `src/model/measurement-receipt.js`, existing `test/cli-measure.test.js`, and `docs/CLI-INSTRUMENTS.md`. Opt-in JSON receipt binds exact input/reference bytes, observed engine/CUI runtime content, invocation/rounded clock/endpoints and completed comparison/work/failure report for reproducible diagnosis. Snapshot top-level input/reference reads used by simulation/comparison; distinguish actual BW_BOARD override from declared package pin; no self-certified oracle, hermetic build, imported dependency closure, or deployment claim. Actual CLI tests prove unchanged baseline acquisition, batch/CSV and failed watch records, different override bytes, rounded clock, source/reference replacement races, refusal without a completed receipt and exclusive final write. Full precision regression surface passes 73/73 with zero skips; package/runtime identity unchanged. Three isolated mutants genuinely red: constant content digest (2 tests), unbound second source read (actual meter 2 V instead of snapshotted 2.5 V), nonexclusive write (actual concurrent file overwritten). Initial source-race instrument did not fire before import; strengthened deterministic first-read replacement catches the same mutant and is the only source-snapshot receipt used. Exact restored CLI/helper blobs `1c03d6077fc8cdb92881d17600eb9ea6e5f7a9a4` / `65200c251b2acfb5b35956881875cad22ca0d760`. Preserve numerical acquisition, solver, importer, GUI, package pins/lock/provenance, workflows, corpus and all other lanes. One exact-head hosted qualification then guarded normal FF. |
| CLI meter ground-truth comparison and truthful README | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-cli-meter-reference-20261001`, branch `fable/cli-meter-reference` | `336d138ec0d42498dd1b4b614e39efae51079872` | **DONE candidate 2026-10-01; exact hosted qualification before landing.** Six-path envelope: this row; `bin/bwc.mjs` explicit meter-reference flag/report/exit status; `src/model/instrument-report.js` bounded strict reference parsing and incremental typed comparison; existing `test/cli-measure.test.js`; `docs/CLI-INSTRUMENTS.md`; README.md current verification and six stale gap descriptions. Extend batch and actual watch comparisons to voltage/current/resistance SI readings with explicit identity, units, quantity, timestamps, per-channel absolute/relative tolerances and bounded mismatch diagnostics; validate reference before simulation, refuse malformed/mismatched acquisition, no interpolation or self-certified oracle status. Prove real CLI passes, wrong sign/time/unit/count/quantity/value failures and an independent ngspice-derived mean. Preserve scope comparison, solver, measurement semantics, pin/lock/provenance, precision admission, GUI, workflows, corpus and deployment. Board public-doc cleanup landed separately at `6c149574`, no source/pin changes. Local precision surface passes 71/71 with zero skips, including actual CLI comparison of 700 signed current prefix means to live ngspice plus independent closed-form controls; changing reference point 333 makes exactly that point fail. Batch/watch sign, time, identity, missing values, nonfinite input, bounded diagnostics and batch resistance's actual post-power-off timestamp are covered. Three fully completed isolated mutants red: forced PASS (3 checks), suppressed failure exit (2 actual CLI checks), actual-scaled relative allowance (1). Installed/runtime identity unchanged. Restored CLI/model blobs `7cac61190acb88d1cea52f2469af79fc1201b837` / `ec5309253e99fa3fd5ede6249d1be437dc199962`; complete 71/71 repeated and pure controls green. Separate broad README geometry run stopped under VPS memory pressure and is not a receipt; unfinished extra watch-observer mutation probe is disowned (never relied upon), source restored. README corrects host-vs-package slot ownership, renderer/art boundaries, selected vs hovered strips, LED pixel verification and browser schematic coverage; dated 336d138 counts retained rather than fabricated current coverage. No universal oracle or deployment claim. |
| Analytic meter-history compaction consumer adoption | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-meter-compaction-20261001`, branch `fable/meter-compaction-consumer` | `4abb34fd43c091fe9e60d0aefb04e5c4ba6655bf` | **DONE candidate 2026-10-01; exact-head qualification required before guarded landing.** Six-path envelope: this row and prior own integral closeout; `package.json` exact Board pin, derived `package-lock.json`, `scripts/board-provenance.json`, existing `test/meter-integral-consumer.test.js`, and `docs/CLI-INSTRUMENTS.md`. Adopt qualified/landed Board `60dff22fec624e0fd4213df17fbf89222accc761`. Review full range and bind installed non-symlink runtime identity; prove imported Circuit/Instruments bounded actual history/read work and numerical means, dense actual CLI watch output, clipping/power boundary and load-bearing installed-artifact mutation. No source copy, CUI production/CLI policy, importer/GUI, other package, workflow, private corpus, Lite or deployment change. One final exact-head automatic qualification, then guarded normal FF. Full Board range changes only src/board.js at runtime; exports/dependencies unchanged, other changes are diagnostics/tests/docs. Installed non-symlink runtime hash `0391c38140d6fd324d824a32cc6d643bd5ea5a18d25cb3c8556b9a951b8050a1`; lock delta is only Board spec/resolved/integrity. Precision consumer suite 67/67, zero skips including three live ngspice fixtures; sibling/registration 18/18. Actual CLI watch checks all 700 voltage/current means at 100 kHz plus summary; imported 1350-tick window clips correctly. Installed-artifact disabled-compaction mutant reds provenance and two dense history checks; factor mutant reds provenance and a physical numerical off/on mean. Exact source blob `a0af069cf35713cd386ac757619578db923c160c` and runtime hash restored. No wall-time certificate, adaptive-history qualification or downstream Lite adoption. |
| Exact analytic-inductor meter engine adoption | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-inductor-meter-20261001`, branch `fable/inductor-meter-consumer` | `9fc909e536ea421db956cd9c2a66bf1132bbc938` | **DONE landed 2026-10-01 at `4abb34fd43c091fe9e60d0aefb04e5c4ba6655bf`; exact CI `36836003174` passed all four jobs.** Six-path envelope: this row and prior own meter-lane closeout; `package.json` Board pin, derived `package-lock.json`, `scripts/board-provenance.json`, `test/meter-integral-consumer.test.js`, and `docs/CLI-INSTRUMENTS.md`. Adopt qualified/landed Board `928ecf7b5d12161ef827e4046dfe21a8fcb263d2`; verify installed non-symlink package/runtime identity and review the full pin range. Replace the prior named-refusal expectation with actual imported Circuit/Instruments and meter-only CLI means, signed-current/polarity, clipped-window and retained parameter-edit refusal checks, independent analytic/live-ngspice controls and a load-bearing mutation. No CUI production/CLI policy, importer/GUI, other package, workflow, private corpus, Lite or deployment edits. Reviewed Board pin range: seven runtime paths (the meter/history plus sine integral changes, and five additive/explicit-opt-in labwired debugger/variant surfaces), with unchanged package exports/dependencies. Installed non-symlink runtime tree `fad9d77c75162a9def67cb47d6f20993fea6e69d157a9710ea5731e2c50e00dd`; only Board spec/resolved SHA/integrity moved in the lock. Focused suite passes 65/65, zero skips, including three live ngspice comparisons. Removing analytic descriptors from installed Board independently reds seven checks: provenance plus all analytic Circuit/CLI/oracle numerical cases; exact source blob `c884822bf33accabe1786006b4f9252b4f069bb8` and runtime hash restored. CLI policy remains unchanged: meter-only interactive batch/watch is proven; precision meter-only still refuses because its existing policy requires 1–4 scopes, which exclude the direct shortcut. No newly qualified adaptive inductor scope or universal integral/RMS certificate. |
| Meter waveform engine and CLI capture-mean adoption | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-meter-integral-20260930`, branch `fable/meter-integral-consumer` | `5b4ef17a2211e99a6cbdd2e502a90f64ad41b8df` | **DONE landed 2026-10-01 at `3a01bea2a8846607df2287553aa6cbb0d1079a76`; exact CI `36827309059` passed all four jobs.** Eight-path envelope: this row and prior own precision closeout, `package.json` (Board pin and focused-test registration), `package-lock.json`, `scripts/board-provenance.json`, `bin/bwc.mjs`, `test/cli-measure.test.js`, new `test/meter-integral-consumer.test.js`, and `docs/CLI-INSTRUMENTS.md`. Adopt landed Board `ec6c0ff6302624712a411373d85bf8782b9867db` without source copying; bind loaded runtime identity. Prime requested powered meters before capture and disclose the watched DC-mean interval, preserving first instantaneous watch priming, resistance power-off ordering and scope behavior. Single-advance powered-meter batches longer than the unchanged 2 s watch lifetime refuse with streaming alternative; do not fabricate long-capture history or change precision work limits. Prove actual Circuit/CLI sine, pulse and signed-current integrals against independent expectations/live ngspice, analytic-inductor named refusal, default scope controls, reference mutations and priming/provenance mutants. Local proof: eight native package/Circuit/Instruments checks pass; two direct CLI captures match 7,001 live ngspice points each, with analytical area controls and signed current checks. Omitted CLI priming reds the actual sine integral; disabled installed-artifact recording reds the runtime identity gate and all six sine/pulse caller-stride cases, then exact bytes restore. Git/network/subprocess access restored 2026-10-01. Full scoped package-provenance/source-analysis/CLI/consumer suite passes 60/60, zero skips, including both live ngspice integral comparisons. Guarded normal FF landed after exact-head qualification; the hosted 60-test precision surface passed with zero skips. No GUI/importer/solver, other dependencies, workflow, private corpus, Lite/deployment or RMS/bandwidth claim. |
| Bounded precision CLI instrument batch | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-precision-batch-20260930`, branch `fable/measure-precision-batch` | `c8e56aa387cfff757b8e35aa743095a7ce0e1e46` | **DONE landed 2026-09-30 at `5b4ef17a2211e99a6cbdd2e502a90f64ad41b8df`; exact CI `36738152306` passed all four jobs.** Six-path envelope: this row and prior own adoption closeout, `bin/bwc.mjs`, `src/model/instrument-report.js`, `test/cli-measure.test.js`, self-authored `test/fixtures/cli-measure-probe.cir`, and `docs/CLI-INSTRUMENTS.md`. Opt-in `precision-v1` batch capture requires explicit zero-state initialization, admitted passive/source graph, bounded graph/channel counts, one external advance, unchanged engine attempt/solve ceiling, preflight lower-bound refusal, and postexecution work/local-failure validation before JSON/CSV output. Native strict time-zero OP admission includes physical probes without adopting DC bias; an acyclic ideal-voltage constraint graph refuses delayed contradictions, preserving explicit redundant DC zero self-shorts. Restored precision suite: 49/49, zero skips; 800 CLI probe samples agree with independently authored live ngspice and closed form, and changed references fail. Three isolated production mutants each return false-success exit 0 and are caught by real CLI regressions: omitted capture qualification after actual attempt-cap exhaustion, bypassed native admission of current-limited sources, and omitted topology admission for delayed grounded waveforms. All mutations restored. Default interactive profile unchanged. No general legacy-MNA repair, continuous meter integral, precision watch, timed devices, resistance power-off advance, integration/tolerance changes, importer/GUI, dependencies/pins, workflow, private corpus, Lite or deployment claim. |
| Fractional scope timing engine adoption | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-scope-fractional-20260930`, branch `fable/scope-fractional-consumer` | `f494d0dc00362b8606bd9b1b2d540678f1996311` | **DONE landed 2026-09-30 at `c8e56aa387cfff757b8e35aa743095a7ce0e1e46`; exact CI `36726297263` passed all four jobs.** Own this row, prior own capture-clock closeout, only the bw-board package/lock pin, `scripts/board-provenance.json`, `test/source-analysis-precision.test.js`, `test/cli-measure.test.js` (separate existing instantaneous-scope assertions from the newly available Board meter-history mean), and `docs/CLI-INSTRUMENTS.md`. Adopt landed Board `fc28b78085c0a9b10bae66f890d1752226645a8d`; prove loaded package identity and imported 1x/10x precision captures through public Circuit APIs against all 800 independently authored ngspice/analytical observations. The pin also reaches upstream B5 meter averaging: validate its explicit recorded-history contract without claiming a continuous-waveform integral or changing scope assertions. Preserve default interactive CLI profile; no precision CLI implementation or deployment claim. No other CUI production, GUI, importer, workflow, private corpus or Lite changes. Restored focused verification: 47/47, zero skips; both imported probe traces match all 800 live ngspice and analytical points. Removing the actual publication timestamp independently reds both waveform checks and the loaded-package hash gate; restoration is qualified. Package/lock delta is only the Board pin and derived integrity, runtime tree `4fdbc3ce…`. |
| CLI capture clock sizing and bounds | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-current-oracle-20260929`, branch `fable/measure-clock-bounds` | `055ca30443f734bc6a61c6d296fdf521387b3192` | **DONE landed 2026-09-30 at `f494d0dc00362b8606bd9b1b2d540678f1996311`; exact CI `36710800661` passed all four jobs.** Own this row and prior own lane closeouts, `bin/bwc.mjs`, `src/model/instrument-report.js`, `test/cli-measure.test.js`, and `docs/CLI-INSTRUMENTS.md`. Reproduced: 2 ms at 1.998003 MHz requests 3,997 points, produces 4,000 on the rounded 500 ns clock, but retains only 3,999 and loses the first point. A nominal 200,000-point request can produce 200,199. Derive capacity and the unchanged safety ceiling from the actual integer-nanosecond duration/interval, disclose effective rate, retain the requested-rate provenance and ordinary divisor-rate behavior, and refuse subnanosecond durations rounding to zero. The related 999 ns + resistance case also reproduced a false powered-off 0 V tail; powered ring metadata/values now freeze before that tick. Restored focused checks pass 36/36, no skips; 4,000-point batch/watch and exact first/last times agree. Five isolated mutants independently red: nominal ring sizing, disabled actual-count ceiling, rejecting the inclusive 200,000 boundary, zero-duration acceptance, and scope read after power-off. Independent ngspice check passes 500/500 at unchanged tolerances, with a one-point mutation rejected. No solver, profile/tolerance, importer, GUI, private corpus, package/pin or workflow changes. |
| Linear CLI watch acquisition | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-current-oracle-20260929`, branch `fable/watch-linear-acquisition` | `e548068fede0ba2ad53a5e2fd7b3feb24d69de2b` | **DONE landed 2026-09-30 at `055ca30443f734bc6a61c6d296fdf521387b3192`; exact CI `36683363275` passed all four jobs.** Scope: this row, `bin/bwc.mjs`, `src/model/instrument-report.js`, `test/cli-measure.test.js`, and `docs/CLI-INSTRUMENTS.md`. Every watch tick previously materialized the entire retained timed series for its newest point. Constant-time ring access now reads exactly two buffer values even at 200,000 retained samples; final full-trace validation remains. Restored focused CLI/source-analysis/provenance suite passes 32/32, zero skips, including 1,000 analytical sine observations, ring wrap and existing batch/watch agreement. Three isolated mutants independently red: historical full-series read, oldest-point selection, and removed nonfinite refusal. This proves linear readout work, not a wall-time simulator speedup or independent oracle qualification. No engine, profile/tolerance, importer, GUI, packages/pins, workflow or private corpus changes. |
| CLI measurement integration-profile provenance | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-current-oracle-20260929`, branch `fable/measure-profile-provenance` | `fddc68e50a8e9b27f2a4978ad389d1264ff7e0ef` | **DONE landed 2026-09-30 at `e548068fede0ba2ad53a5e2fd7b3feb24d69de2b`; exact CI `36673937005` passed all four jobs.** Scope: this row, `bin/bwc.mjs`, `test/cli-measure.test.js`, and `docs/CLI-INSTRUMENTS.md`, plus the prior own lane's landed receipt. Reproduced: measure silently ignored made-up/precision profiles. Default acquisition stays unchanged; explicit interactive acquisition has identical values/status, unsupported requests refuse with the bounded analyze alternative, and JSON/watch/text disclose actual engine profile/local qualification/work captured before resistance power-off. Focused CLI/source-analysis/provenance checks pass 29/29, zero skips. Three isolated defect-restoring mutations independently red: ignored profile validation, fabricated profile label, and status read after power-off; restored suite passes. No precision measurement integration, engine/tolerance changes, GUI, imports, private corpus, packages/pins, or workflow edits. |
| Finite waveform observations and timestamp integrity | `/root` (Codex bwcx), `/mnt/volume1/code/lego/wt-cui-current-oracle-20260929`, branch `fable/instrument-waveform-integrity` | `b6b188225070a8493d031e5c7c3b58acbb184d97` | **DONE landed 2026-09-30 at `fddc68e50a8e9b27f2a4978ad389d1264ff7e0ef`.** Branch CI `36668895957` and identical-head master alarm `36671136717` are green, all four jobs; 26/26 focused checks, 61/61 browser scenarios and 17/17 SPICE decks. Fixed three false-evidence paths: nonfinite ring samples refuse instead of compressing timestamps; nonfinite comparison operands cannot pass through infinite tolerance; zero observations cannot pass. Finite midpoint calculation avoids intermediate overflow. Three isolated defect-restoring mutants independently red. Scope was this row, `src/model/instrument-report.js`, `test/cli-measure.test.js`, `docs/CLI-INSTRUMENTS.md`; no engine, importer, GUI, package/pin, workflow, private corpus, or tolerance-default change. |
| Meters read the engine average; servo face sees a commanded angle (Lite task B5) | VPS Claude (opus), `Claude-Session: df930874-a977-40f8-996f-8689b428942c`, `/mnt/volume1/code/wt/b5-pwm-followups-cui`, branch `lane/b5-pwm-followups` | `c8b72ad` | **DONE candidate 2026-09-29.** Owns this row, `Circuit.meterVoltage`/`meterCurrent` in `src/model/circuit.js`, the voltage/current reads of `src/model/multimeter.js` and `src/model/meter-reading.js`, `src/model/servo-signal.js` + its use in the `servo` face of `src/components/BoardCanvas.jsx`, `test/meter-average-and-servo-signal.test.js` and its package.json registration. Measured: both meter readers read `nodeVoltage`/`branchCurrent`, so on a PWM net they showed the instant's on or off; the servo face asked only `_riseNs > 0n`, so a `set servo angle` with no pulse (or a first rise at t = 0) said "no signal". Now both readers go through bw-board's 100 ms mean (bw-board #139; an older engine keeps the instantaneous reading) and the face reads the engine's `signal`. 5 tests; mutations: each of the four instantaneous reads restored reds 1, ignoring `signal` reds 1. No bw-board pin move. |
| Seated inference for the MakeCode boards (Lite task B3) | VPS Claude (opus), `Claude-Session: df930874-a977-40f8-996f-8689b428942c`, `/mnt/volume1/code/wt/b3-autoseat-cui`, branch `lane/b3-autoseat-calliope-cpx` | `6e7211709` | **DONE candidate 2026-09-29.** A Calliope mini, Circuit Playground Express or micro:bit program's declarations now seat that board part: `makeCodeBoardFor()` resolves `calliopemini` / `circuit_playground_express` (also `cpx`, MakeCode's `adafruit`) / `microbit`, each declared pin maps to the sidecar pad of the same name (`P0`/`DigitalPin.P0` -> `p0`, `A1`/`CPlayPinName.A1` -> `a1`), the board's own 3V/3V3 pad feeds the rails (no bench battery), inputs get button-to-3V plus a 10k pull-down, and a pin that is no pad is refused by name. Measured through the real model: pad -> 1k -> red LED = 1.450 mA, 1.780 mA returning into the board's GND pad (LED plus the 10k pot), button and pot read on their pads, for Calliope and CPX; the micro:bit's electrical case skips by name at this repo's bw-board pin (no `microbit` model before bw-board #137) and is measured in Lite. Mutations: dropping the mapping reds 7/7, swapping two pads reds 6, a wrong CPX supply pad reds 2. Owns `src/model/infer-seated.js` (device -> board kind and pad mapping for `calliopemini`, `circuit_playground_express` and `microbit`), a focused `test/infer-seated-makecode-boards.test.js` wired into `npm run test:boards`, and this row. Measured before: a `DEVICE CALLIOPEMINI` / `DEVICE MICROBIT` program with `PIN led = P0 OUTPUT` (and a `circuit_playground_express` stc) builds the generic 8051 `mcu` DIP with pins named `Pundefined.undefined`. Reuses the sidecar/bw-board pad names; no new part, footprint, engine or palette change. |
| ADI row 5158 source-constrained inductor adoption | `/root` (Codex), `/mnt/volume1/code/wt/cui-row5158-direct`, branch `lane/row5158-source-constrained` | `93e59b3cd4a8a1a6b5f627754260b05daee1b9c6` | **DONE candidate 2026-09-28.** Pins landed Board `6a93c6d4ffeef0e2c475f64b48433bc059842f1e` with exact installed runtime tree `39be3472…`. Exact imported ADI row 5158 now completes through public `runSourceAnalyses`: all 101 authored observations are emitted using 100 analytic endpoint evaluations, zero MNA solves and 100 advances. CUI explicitly reports Board's `source-constrained-inductor-direct` mode, its current-source constraint/voltage-derivative qualification, a zero accepted-step lower bound, and the honest analytic-endpoint preflight instead of manufacturing the old adaptive 192-attempt/574-solve floor. Six independent ngspice probes spanning slopes and derivative extrema agree within 1 µV. Provenance and focused source-analysis coverage passes 41/41; suppressing the explicit-mode recognition independently reds the named row-5158 consequence. No tolerance/profile/budget/grid, other CUI production, GUI/CLI, importer/exporter, corpus/workflow, unrelated package, or deployment change. |
| Source-aware and zero-width PULSE Board adoption | `/root` (Codex), `/mnt/volume1/code/wt/cui-source-waveform-consumer`, branch `lane/source-waveform-consumer` | `962d08e251fc2e87319213cc0aa8a126a357f1f2` | **DONE candidate 2026-09-28.** Pins landed Board `c77f3d324f45836a35a7b3836f587db21756b31b` in package, lock and executable runtime provenance (`52b38884…`). Through the unchanged public source-analysis path, the slow 1 Hz reactive SINE now qualifies in 3,031 attempts instead of falsely preflighting at 200,000; the 16 kHz control still refuses before execution at the unchanged 200,000-attempt lower bound. Exact ADI row 5114 executes all 1,001 authored observations in 2,160 attempts and agrees with six independent ngspice probes over two zero-width-PULSE periods within 0.2 mV. Exact row 5158 remains honestly named as `minimum-step-accuracy-unmet` at 2 ps for its ideal-inductor/GMIN history topology. Provenance and focused source-analysis coverage passes 36/36. Owns only this row, the exact `bw-board` dependency/lock/provenance lines, and `test/source-analysis-precision.test.js`; no CUI production analysis/parser/exporter, observation grid, tolerance/work ceiling, GUI/CLI, corpus payload, workflow, unrelated package, or deployment change. |
| Certified-quiescent transient constant series | `/root` (Codex), `/mnt/volume1/code/wt/cui-quiescent-transient-series`, branch `lane/quiescent-transient-series` | `d858b8baea9bdf2b5912a3d9f53d70b93461d0ac` | **DONE candidate 2026-09-28.** Owns this row, the exact `bw-board` dependency/lock/provenance lines, `src/model/source-analysis.js`, and focused source-analysis precision tests. Pins landed Board `6122b9ffbff572619f10c5dfc06c62037c24defe` with exact installed runtime provenance. Non-UIC initialization now precedes deterministic work preflight; only Board's strict `analysis.quiescent === true` certificate emits the selected observation grid from that exact invariant state with zero advances/attempts/solves. The test consumes the literal source-free Si7li train row 3835 deck, including its LTspice one-argument `.tran 5`: the existing bounded-observation policy is disclosed as `original-adapted`, produces 101 zero samples across five seconds, and agrees with every voltage from ngspice 42 after explicitly spelling the equivalent `.tran 0.05 5` that ngspice requires. The report distinguishes the certificate from adaptive accuracy. UIC and exact-zero Shockley-diode controls remain uncertified and follow ordinary refusal/integration. Provenance plus focused source-analysis coverage passes 34/34; independently suppressing the certificate or broadening it to every non-UIC circuit reds named consequences. No CUI syntax-based quiescence guess, tolerance/profile/work ceiling, observation policy, importer/exporter, Board production, GUI/CLI, corpus payload, workflow, or unrelated package changed. |
| Proven-zero non-UIC transient consumer | `/root` (Codex), `/mnt/volume1/code/wt/cui-proven-zero-consumer`, branch `lane/proven-zero-transient-consumer` | `f0ce36c4ae2b1e3d9b64eb59348b50bce73587cb` | **DONE candidate 2026-09-28.** Owns this row, the exact `bw-board` dependency/provenance lines, `src/model/circuit.js`, the non-UIC initialization call in `src/model/source-analysis.js`, and focused Circuit/source-analysis tests. The consumer pins landed Board `aac4ce7ceafc9eee99970ce2c7907d8c94b54c54`, whose ancestry contains both the explicit proven-zero initializer and the conditioned transient capacitor companion; package, lock, installed content and runtime-tree provenance all agree. Circuit forwards the explicit option without changing its no-options API, and source analysis uses it only for non-UIC transient initialization. The real Si7li-train row 2854 now runs 15 ms/101 observations under the unchanged precision profile, reports its honest zero-state initialization, and matches ngspice 42's node-equivalent 5 H reduction within 0.6 uV at 3.75 ms and 15 ms. Its nonzero-at-time-zero control still refuses. Provenance plus focused Circuit/source-analysis/precision coverage passes 67/67; removing the option forwarding makes the named real-row test red. No tolerance, work/deadline ceiling, observation grid, importer/exporter grammar, GUI/CLI, corpus payload, workflow, or unrelated dependency changed. Exact-head hosted Build remains the landing gate. |
| Authored transient TMAX execution | `/root` (Codex), `/mnt/volume1/code/wt/cui-algebraic-transient-qualification`, branch `lane/authored-tmax-execution` | `1aa8610a16c668a7d08d98e64c2df10663efb108` | **DONE candidate 2026-09-28.** Owns this row, `src/model/source-analysis.js`, `src/model/circuit.js`, focused tests, the exact bw-board dependency lines in `package.json` / `package-lock.json`, and their required generated `scripts/board-provenance.json` receipt. Pins qualified Board implementation `799338966b3fca1571ca17000ecf806fc22a4cfb`, now an ancestor of Board master `5598aaf2ace37d3c70a98dddb459f096bc021031`; forwards the authored positive integer-nanosecond `.tran TMAX` through Circuit as an independent internal maximum step; and reads back the engine's actual bound without manufacturing output points or public advances. The real row 2854 needs 15,001 one-microsecond internal steps but only 101 observations, so this preserves the unchanged 4,096-advance ceiling rather than evading it. No-TMAX behavior and all attempts/solves/advances ceilings remain unchanged. Package provenance plus Circuit/source-analysis coverage passes 58/58 locally; dropping option forwarding makes the named TMAX consequence red. The first hosted candidate exposed one test-only stale expectation for the renamed active-step-bound preflight basis; the production result was correct, and the forward evidence repair now passes the complete 77-test provenance/source-analysis/Circuit/CLI surface locally. Upstream exact CI `36422911536` attempt 2 and Harris `36422911547` are green. No tolerance/deadline/ceiling relaxation, new profile, parser/importer, GUI/CLI, corpus payload, workflow or unrelated dependency/analysis change. |
| Algebraic-direct transient qualification | `/root` (Codex), `/mnt/volume1/code/wt/cui-algebraic-transient-qualification`, branch `lane/algebraic-transient-qualification` | `3a101bac89e43942cc10924817601d24914ee798` | **DONE candidate 2026-09-28.** Board's explicit `algebraic-direct` mode no longer has to fabricate an accepted adaptive step: storage-free endpoints have no local integration error to qualify. Finite values, convergence, bounded work and every reactive/adaptive refusal remain unchanged. A self-authored constant-source divider passes 11 exact transient endpoints while truthfully retaining `accuracyMet:null`; a forced adaptive null qualification still refuses with `transient-accuracy-unmet`. The focused source-analysis suite passes 23/23. Exact production head `fbc4ab76…` replays all fixed 83 Si7li cases under the unchanged precision profile and 15 s worker ceiling: comparable circuits rise 30 -> 42, transient circuits 10 -> 22, and both direct SPICE and transported ASC pass 14,462/14,462 values against ngspice. A thirteenth native algebraic case also becomes a truthful pass but remains non-comparable because the oracle independently reports `tran-time-grid-invalid`; it is not promoted. Hosted Build remains the landing gate. The older broad waveform row is historical landed work; this bounded post-landing defect is the only overlap. No Board/package/pin, parser/importer/exporter, tolerance/profile/deadline, corpus payload, GUI/CLI/workflow/deployment or unrelated analysis change. |
| CLI instrument numeric/time honesty | `/root` (Codex), `/mnt/volume1/code/wt/cui-cli-instruments`, branch `lane/cli-instrument-honesty` | `f758e323513f795d3fca9a5bec5b68e1a087dcad` | **DONE candidate 2026-09-28.** Shared meter readings preserve numeric SI values and autorange signed current through A/mA/µA/nA/pA instead of displaying real sub-microamp current as `0.000 mA`; sub-pA values retain scientific notation. Scope CSV keeps its useful elapsed axis but names the oldest sample's absolute `startTimeNs`, while JSON exposes both start and interval in seconds. An imported 2 kHz SPICE SINE fixture measured through the shipping CLI yields 50/50 samples over 500 µs, exactly 1.25 V mean, analytical 1.8874586088 V RMS, 1.25 V final voltage and −1.25 mA under the documented positive-out terminal convention; the first CSV sample agrees with source phase at actual t=10 µs. Focused and adjacent suites pass 47/47 and production build passes. Excludes engine/device physics, integration/timestep/tolerance, importer/exporter grammar, GUI layout, probe electrical models, corpus payload, packages/pins/workflows/deployment and unrelated instruments. |
| CLI oscilloscope and multimeter measurements | `/root` (Codex), `/mnt/volume1/code/wt/cui-cli-instruments`, branch `lane/cli-instruments` | `75e3058bd2481faebe8d8272dbbc74cee06cd0dc` | **DONE candidate 2026-09-28.** `bwc measure` accepts direct native or already-supported foreign circuit files and exposes bounded engine-backed textual/JSON voltage, signed branch-current and honest power-off resistance readings plus true-sample scope summaries/CSV. Probe endpoints are explicit; finite 10x/1x presets require a reference; unknown endpoints, empty captures, unmapped/lossy inputs and retained analysis blockers refuse by name. The exact pinned Board checkout passes 45/45 focused CLI, meter, scope, operating-point, precision entrypoint and registration checks; the new CLI suite itself passes 6/6 and production build passes. Owns this row, `bin/bwc.mjs`, `src/model/instrument-report.js`, `test/cli-measure.test.js`, its one fixture, `docs/CLI-INSTRUMENTS.md`, and the test-script registration. No engine/device physics, GUI instruments, importer/exporter grammar, corpus payload/catalog, package/pin/workflow/deployment, automatic earth bonding, analog-front-end/ADC/noise/trigger change, independent-oracle claim, or private corpus copy. |
| Oscilloscope probe reference and loading presets | `/root` (Codex), `/tmp/wt-bwcx-scope-probe-cui`, branch `lane/scope-probe-presets` | `7e780eebd80bee83c1fc3563968426542941d92e` | **DONE candidate 2026-09-27.** Pins landed Board probe-loading contract `2c4d0d44fdaeb4c90d648e2a898fdc8b0ceca287`; exposes one shared floating reference plus ideal/debug, 10x (10 Mohm parallel 15 pF) and 1x (1 Mohm parallel 100 pF) presets. Ideal remains the default and historical non-loading path. Time and spectrum taps report tip-minus-reference while only the time tap owns the single physical R/C load. A 10 Mohm/10 Mohm divider measures 2.5 V ideal, 1.666667 V with 10x and 0.454545 V with 1x after settling. Focused and adjacent scope coverage passes 34/34, provenance and production build qualify; wrong 10x resistance, doubled spectrum loading and omitted reference independently red. Explicit earth bonding remains a named later Board safety contract; this lane does not pretend a floating reference is protective earth. Excludes Board production, generic circuit/device physics, acquisition-rate expansion, coupling/bandwidth/ADC/noise/trigger redesign, unrelated UI/import/export/corpus/workflow/deployment and sibling pins. Exact-head hosted qualification remains the landing gate. |
| LTspice UniversalOpamp2 deterministic ASC execution | `/root` (Codex), `/tmp/wt-bwcx-universal-opamp2-cui`, branch `fab/universal-opamp2-asc` | `b5aea1d7cb9b002f106afc90d5b700363783d6a5` | **DONE candidate 2026-09-27.** Pins exact landed Board `bd8a1b998269d45dc4be0357063d670e47684adb` and its reviewed runtime tree. The official Level-2 symbol hash, five-pin geometry and level2/library identity map package-neutrally; Avol/GBW/Slew/Ilimit/Rail/Vos and the source circuit's effective `2*Rin` differential resistance become native per-instance parameters. Explicit empty lines retain library defaults. Unknown/repeated/unresolved fields, identity changes and nonzero `en/enk/in/ink` remain persisted blockers. A real imported follower produces its 0.1 V/us ramp in Board's true-sample scope ring. Exact 8,280-row replay maps 332/332 instances across 159 rows, with 321 deterministic instances across 148 rows; current direct zero-unmapped documents move 2,041 -> 2,155 and zero-unmapped-plus-zero-loss documents 127 -> 151. Focused/adjacent importer, persistence and scope tests pass 77/77; Board provenance qualifies; registration passes 8/8 and the production build completes. Swapped input geometry, omitted `2*Rin`, admitted nonzero noise and omitted V/s-to-V/us conversion each independently red a named consequence. X2.7 records the separately scoped physical/instrument realism sequence. Exact-head hosted qualification remains the landing gate. Excludes physical package/face/BOM identity, Levels 1/3/4, generic `opamp`/`opamp2`, macro-model execution or payload, noise invention, scope UI/instrument production, other importer/solver grammar, workflow/deployment and corpus payload. |
| ADA4522-1 focused CUI integration | `/root` (Codex), `/tmp/wt-bwcx-ada4522-cui`, branch `lane/ada4522-1-cui-integration` | `1f4b1fd2c90e1aa978231ef125de590d0a526abe` | **DONE candidate 2026-09-27.** Pins landed bw-parts R-8 SOIC source `897eee90699d8d01cfabca294f7d5d6703bb01fb` and landed Board physical/package-neutral contracts `2c1ab7c6f9343cc15948f36816f35ad249ef16d2` (runtime tree `5f99f8e7…`). The physical palette part retains all eight terminals, exact R-8 imports, native land pattern and explicit carrier. The official five-pin source maps to a package-neutral channel with exact `ADA4522-1.sub` blocker and may bind only through explicit `ADA4522-1ARZ`; RM-8 stays distinct. Exact 8,280-row replay maps all 21 instances across five rows, adds one fully pinned document (2,372 -> 2,373), and leaves lossless/numeric/declared-analysis at 119/76/83. Paired completeness/components/net fall 1/1/1 because paired decks retain the external model. Focused evidence passes 125/125, Board provenance and production build qualify, and blocker/pin/browser mutations independently red. Exact hosted browser/oracle qualification remains the landing gate. Excludes proprietary macro-model payload/execution, zero-drift chopping/noise/EMI claims, unrelated parser/solver/PCB grammar, corpus payload, workflow/deployment, unrelated dependency movement, invented RM-8 identity, or silent package inference from the five-pin symbol. |
| AD8602 focused CUI integration | `/root` (Codex), `/tmp/wt-bwcx-ad8602-cui`, branch `lane/ad8602-cui-integration` | `5df62ec81ab8eb74e392994e70b4ae313be71d67` | **DONE candidate 2026-09-27.** Pins landed bw-parts production R-8 SOIC `bdadcaa969cfabde737778f013e19cf99602850c` and landed Board physical/package-neutral contracts `a016fb54564c05dd97933305739691b4adce0daa` (runtime tree `3160b0fa…`). The physical palette part retains all eight shared-rail terminals, reviewed production order codes, native SOIC-8 land pattern and explicit carrier; RM-8 is excluded. The official LTspice five-terminal symbol maps to the logical channel with its exact `AD8602.lib` / `AD8602` blocker and cannot invent A/B identity or bind to the whole dual. Exact 8,280-row replay maps all 16 instances across seven rows, adds four fully pinned documents (2,368 -> 2,372), and leaves lossless/numeric/declared-analysis at 119/76/83. Paired completeness/components/net partitions fall 4/4/4 because the paired deck retains the external model. Focused/adjacent coverage passes 418/418, scoped sync has zero drift, board provenance qualifies, production build passes, and blocker/EasyEDA-pin/browser-count mutations independently red. Exact-head hosted browser/oracle qualification remains the landing gate. Excludes generic op-amp physics, proprietary macro-model execution or payload, unrelated parser/solver/PCB grammar, corpus payload, workflow/deployment, unrelated dependency movement, invented RM-8 identity, or invented A/B channel identity. |
| AD8541 focused CUI integration | `/root` (Codex), `/tmp/wt-bwcx-ad8541-cui`, branch `lane/ad8541-cui-integration` | `5e00c3bbd3234230f3779755a610c08480a05fcd` | **DONE candidate 2026-09-27.** Pins landed bw-parts R-8 SOIC face `e5e263c05d86f9b79022224f289b32e754d66951` and exact landed Board physical/package-neutral contracts `7f415583dc4b1cd278e1a736916e3dfba8ae7aaa` (runtime tree `c3425665…`). The physical palette part retains all eight pins, reviewed production R-8 order codes, native SOIC-8 land pattern and explicit carrier. The official LTspice five-terminal symbol is pinned to its Analog Devices LTspice 26 source hash and maps to the logical channel with the exact `AD8541.lib` / `AD8541` substitution blocker. It may bind only through the explicit `AD8541ARZ` action; RJ-5/KS-5 remain separate. Exact 8,280-row replay maps all 19 instances across seven rows, adds four all-mapped documents, and leaves strict lossless at 127. Focused integration/land-pattern/import/provenance coverage passes 369 with one documented skip; production build passes. Blocker, EasyEDA output-pin and browser-terminal-count mutations independently red. Exact-head hosted browser/oracle qualification remains the landing gate. Excludes generic op-amp physics, proprietary macro-model execution, unrelated importer/solver/PCB grammar, corpus payload, workflow/deployment, unrelated dependency movement, or invented alternate-package identity. |
| LT1678 focused CUI integration | `/root` (Codex), `/tmp/wt-bwcx-lt1678-cui`, branch `lane/lt1678-cui-integration` | `72f60b446aba7df865d94724d93f64ab18904a47` | **DONE candidate 2026-09-27.** Pins the landed physical SOIC-8 face and the exact Board dual/package-neutral channel contracts. The physical palette part retains all eight shared-rail terminals, reviewed production EasyEDA order codes, its PCB land pattern and explicit SOIC-8 carrier. The official LTspice 26.0.2 five-terminal symbol maps to the logical channel with its exact `LTC2.lib` / `LT1678` substitution blocker and measured symbol pin geometry; because it names neither channel 1 nor 2, it deliberately cannot bind to an entire dual package. No proprietary symbol/model payload enters Git. The exact 8,280-row replay maps all 15 instances across eight rows, adds four all-mapped documents, and leaves the strict lossless count at 127. Focused integration/land-pattern tests pass 72/72; adjacent importer/render/export/provenance coverage, scoped synchronization, production build, three independent mutations, and exact-head hosted browser/oracle qualification form the remaining evidence surface. Explicitly excludes ADI corpus acquisition/runners/full-batch accounting, generic importer/solver changes, broad package migrations, and deployment claims. |
| explicit logical-channel to physical-package binding | `/root` (Codex), `/tmp/wt-cui-fab-preflight`, branch `lane/physical-package-binding` | `21a4188956b209782f582db60f4eaefaf8dd1b96` | **DONE candidate 2026-09-27.** Eight exact order codes form the reviewed allow-list. One explicit selected-part action binds eligible package-neutral single-channel devices, expands the real terminal set and preserves wires/source blockers. Exact binding/package/SKU facts persist through circuit save/load, BOM, board projection, EasyEDA round-trip and assembly-position output; fixed LDO voltages are matched exactly. Multi-channel logical symbols, other voltage grades, LT1006 without an exact reviewed procurement identity, already-physical parts and forged stored metadata fail closed. Focused binding/BOM/projection/DRC/EasyEDA/Gerber suites pass 98/98; the hosted browser must perform the ADP151 choice and carrier choice through the shipping UI and verify the saved blocker and exact SKU. No importer grammar, device physics, sidecar/land-pattern, dependency/workflow or deployment change. |
| fabrication preflight and acknowledged download | `/root` (Codex), `/tmp/wt-cui-fab-preflight`, branch `lane/fabrication-preflight` | `415087d29734d797d7f720fc7b826fb9c8697a5a` | **DONE candidate 2026-09-27.** Every Board-view export now passes through one pure readiness report: closed outline, zero danger DRC and zero projected/imported unfinished nets are blocking checks; round drills, slots, plated/unplated totals, copper stack and deterministic generator/source/export provenance are disclosed. A ready download remains disabled until the user acknowledges that exact report. Focused preflight/Board/DRC/export/registration tests pass 51/51; open-outline, planted-danger and unrouted mutations all block independently. The real browser must prove disabled-before-ack and parse the downloaded shipping EasyEDA board. Excludes router/DRC rule or tolerance changes, land-pattern/package/pin changes, new parts/physics/import formats, workflow/dependency changes, manufacturing-service integration and deployment claims. |
| SMD fabrication and assembly metadata | `/root` (Codex), `/tmp/wt-cui-fab-metadata`, branch `lane/smd-fabrication-metadata` | `73465ba9c792633f4cd83815010cafcf880859d7` | **DONE candidate 2026-09-27.** Registered pads have explicit mask expansion and paste policy; SMT patterns declare technology, top-side default and pin-1 orientation where applicable. Projection retains those facts. Gerber export adds top/bottom paste plus a deterministic vendor-neutral placement CSV, while KiCad receives matching mask/paste margins and SMT classification. Focused land-pattern/projection/KiCad/EasyEDA/Gerber suites pass 99/99; missing SMD policy and THT paste mutations are named reds. Existing copper/silk/drill geometry and routing are unchanged. Excludes new electrical parts or physics, importer breadth, carrier compatibility, manufacturer-specific package claims, workflow/package/pin changes, and X1.8 item 5's fabrication preview/checklist/acknowledgement UX. |
| SMD land-pattern round-trip and independent DRC matrix | `/root` (Codex), `/tmp/wt-cui-land-pattern-matrix`, branch `lane/smd-land-pattern-matrix` | `7ebadc9076c565c4e76ea52ab837f1cb77da3b74` | **DONE candidate 2026-09-27.** All six promoted physical kinds—LT1006, ADTL082, ADP7118 and LT1763 SOIC-8; OP747 SOIC-14; ADP151 TSOT-5—project and fully route against generic headers with zero native DRC. Each exact pad/net partition and clean verdict survives KiCad and EasyEDA export/re-import; focused land-pattern coverage passes 58/58. The hosted KiCad 8+ oracle adds the same six fixtures to its existing chain/keypad controls and remains the required independent receipt. No production land-pattern/router/exporter/importer/model/package/workflow/tolerance change. |
| Carrier assembly drawings and procurement metadata | `/root` (Codex), `/tmp/wt-cui-carrier-docs`, branch `lane/carrier-assembly-docs` | `547b62847059fdda619c84a60126996171470ec1` | **DONE candidate 2026-09-27.** Board view exposes the existing BOM, whose carrier rows now retain vendor-neutral input-package and input/header-pitch facts and provide deterministic printable top-view SVG legends for every mounted device kind. Legends use exact physical sidecar order, mark pin 1, and disclaim invented manufacturer, outline and pad dimensions. Focused BOM/legend/compatibility plus adjacent board/land-pattern/registration tests pass 73/73; production build passes. The real browser opens the compact toolbar, switches to Board view, opens the BOM, downloads the LT1006 legend and verifies SOIC/header metadata plus exact `offset_1` pin 1 and `iset` pin 8; interaction roll-call is 55/55. No carrier compatibility/pin-order/seating/electrical/solver/PCB land-pattern/import/export/package/workflow change or manufacturer recommendation. |
| ATtiny88 Board provenance integration repair | `/root` (Codex), `/tmp/wt-cui-provenance-hotfix`, branch `fix/attiny88-board-provenance` | `ea94554dc0fd8d329bc3349d8abe5be6601ddfcb` | **DONE candidate 2026-09-27.** Repairs the exact stale executable-provenance receipt left by the QFN-32 package merge: package and lock already pin Board `487985c8c3070fa1ed6ac9df48262bca6de1ea73`; a clean checkout at that exact commit independently hashes to runtime tree `73bfed954f75b5311e356448a1eb1f640c8776ba34dd558f123c3022c940669f`, matching the installed artifact observed by the hosted guard. Owns only this row and `scripts/board-provenance.json`; no package, lock, source, test, workflow or tolerance change. |
| SMD carrier family browser seating proof | `/root` (Codex), `/tmp/wt-bwcx-smd-breakout`, branch `lane/smd-carrier-browser-family` | `d63277a9064b794d31867791970c05d1fd704886` | **DONE candidate 2026-09-27.** The shipping browser gate selects each SOIC-8, SOIC-14 and TSOT-5 carrier, drags the mounted physical face onto the rendered breadboard, reads back the UI-created lead map, places a separate +5 V post through the palette in a free peer hole, and requires the named carrier header and post to share one resolved strip net. Four new mandatory roll-call scenarios make a missing family or skipped conduction receipt red. No carrier/model/solver/footprint/renderer/importer/exporter/workflow/package/pin changes, no synthetic direct model seating, and no tolerance or existing-scenario relaxation. Exact hosted qualification remains the landing gate. |
| SMD breakout assembly and usable PCB slice | `/root` (Codex), `/tmp/wt-bwcx-smd-breakout`, branch `lane/smd-breakout-soic8` | `ee8521b8bbf05daa96abe07a7c1cb626c855a9a5` | **DONE candidate 2026-09-27.** Bare SOIC-8, SOIC-14 and TSOT-5 packages remain truthfully non-seatable; explicit SOIC-8-to-DIP-8, SOIC-14-to-DIP-14 and TSOT-5-to-header carrier assemblies preserve physical pin order, seat/conduct on breadboard strips, persist through save/load/duplicate/copy-paste, render distinctly and add separate BOM rows. Native SOIC-8/SOIC-14/TSOT-5 land patterns cover LT1006, ADTL082, ADP7118, LT1763, OP747 and ADP151; a connected LT1006 board projects/routes with zero native DRC and survives EasyEDA export/re-import. Invalid carriers, package-neutral source channels and partial stored lead maps fail closed. Focused model/seating/BOM/projection/export sweep passes 107/107; production build passes. The hosted interaction gate must prove explicit LT1006 carrier selection before guarded landing. Excludes solver changes, auto-binding package-neutral imported channels, unrelated part models/importers, corpus payload, workflow/deployment, sibling pins, and pretending a bare SMD package fits 0.1-inch holes. |
| AD711 real-part vertical slice | `/root` (Codex), `/tmp/wt-bwcx-ad711-cui`, branch `lane/ad711-cui-integration` | `80a0bab8fbf56ef4d9fdf07d98f0d30bcc1d1dd3` | **DONE candidate 2026-09-27.** Pins landed bw-parts N-8 PDIP `aecba1384701609c51592750465931904692339d` and landed Board physical/package-neutral AD711 contracts `b0a5adb283b3debb261d8c0b7d6c0fbd190633b0` (runtime tree `2878ea20…`). The physical J-grade face retains all eight pins; only exact JNZ/JN/KN N-8 names acquire it. The official five-terminal symbol maps to a separate package-neutral channel and retains its exact `ADI1.lib` / `AD712` substitution blocker. Exact 8,280-row replay maps all 16 instances across nine rows, makes five documents fully pinned, and raises document pin completeness 2,355 -> 2,360 (+5); lossless/numeric/declared-analysis remain 119/76/83. Paired completeness/components/net partitions fall 4/3/4 because prior counts omitted AD711 while paired decks retain AD712. Dedicated integration tests pass 5/5, adjacent importer/geometry/export checks pass 213 with one documented corpus skip, scoped sync has zero drift, production build passes, and the managed browser passes 49/49 with zero page errors. Blocker/input-pin/browser-count mutations independently red. Excludes generic op-amp physics, external macro-model execution, unrelated parser grammar, corpus payload, workflow/deployment, unrelated dependency movement, invented RN-8/Q-8/H-08A package identity, and treating AD712 as native AD711 numerical equivalence. |
| LT1007 real-part vertical slice | `/root` (Codex), `/tmp/wt-bwcx-lt1007-cui`, branch `lane/lt1007-cui-integration` | `134e084409d48e68c0af2e509db03de6bc3071f5` | **DONE candidate 2026-09-27.** Pins landed bw-parts N8 PDIP `978f42edfb442139e7fd2e35c9d48edf05a9092a` and landed Board physical/package-neutral contracts `3e3df602a6920736d322d2ea8df93e88390b6b86` (runtime tree `a5109e1e…`). The physical face retains eight pins; official LT1007/A/CS five-terminal symbols map to the separate logical channel and keep the exact `LTC.lib` / `LT1007` substitution blocker. LT1007CS records SOIC-8 provenance but cannot borrow the N8 face. Exact 8,280-row replay maps all 19 instances across ten rows, leaves eight rows with no other unmapped symbol, and raises document pin completeness 2,346 -> 2,355 (+9); lossless/numeric/declared-analysis remain 119/76/83. Paired completeness/components/net partitions fall 8/5/8 because paired decks retain the external macro-model. Focused integration/provenance/registration passes 60/60, adjacent catalog/render/export passes 53/53, scoped parts sync has zero drift, production build passes, and blocker/EasyEDA-output/browser-count/channel-kind mutations independently red. Owns this row, package/lock/sibling/runtime provenance, generated LT1007 sidecar/art/index, physical palette/canvas/BOM/netlist/schematic metadata, exact N8 EasyEDA/KiCad mapping, package-neutral LTspice mapping, browser placement, focused integration test, and P8 PLAN/ROADMAP closeout. Excludes generic op-amp physics, proprietary macro-model execution, unrelated parser grammar, corpus payload, workflow/deployment, unrelated dependency movement, and invented S8/unspecified package identity. |
| OP747 real-part vertical slice | `/root` (Codex), `/tmp/wt-bwcx-op747-cui`, branch `lane/op747-cui-integration` | `415b9c0b7ddd09c8175ee460a7cef9938e13bb15` | **DONE candidate 2026-09-27.** Pins landed bw-parts production R-14 SOIC face `a58bc844d1b3f295e3f41bac2b1062d48728b812` and exact Board shared-rail quad candidate `bbc8afc53825e6842def214d1dde0e44685a5865` (runtime tree `c3901de3…`). The physical package retains its unusual 14-pin channel order; the official five-terminal source symbol maps to a separate hidden logical channel and keeps its `ADI.lib` / `OP747` substitution blocker. Exact 8,280-row replay maps all 24 instances across nine rows, leaves six rows with no other unmapped symbol, and raises document pin completeness 2,338 -> 2,346 (+8); lossless/numeric/declared-analysis remain 119/76/83. Paired completeness/components/net partitions fall 6/4/6 because paired decks retain the external macro-model. Focused integration/provenance/registration passes 47/47, scoped parts sync has zero drift, and production build passes. Owns this row, package/lock/sibling/runtime provenance, generated OP747 sidecar/art/index, physical palette/canvas/BOM/netlist metadata, exact EasyEDA R-14 mapping, package-neutral LTspice mapping, browser placement, focused integration test, and P7 PLAN/ROADMAP closeout. Excludes generic op-amp physics, KiCad multi-unit inference, source-model execution, unrelated importer grammar, corpus payload, workflows, deployment, unrelated dependency movement, and invented TSSOP/package inference. |
| ADTL082 real-part vertical slice | `/root` (Codex), `/tmp/wt-bwcx-adtl082-cui`, branch `lane/adtl082-cui-integration` | `95d1089eca6eeea1b8eda1a704480bf8af995603` | **DONE candidate 2026-09-27.** Pins landed bw-parts R-8 SOIC face `90f3527b662fd929bfde061a198e9d4246877cdd` and landed Board shared-rail dual model `cff8fb4218cfbbb971bfcfa7bd6828d46a692b1c` (runtime tree `aabc7b3b…`). The official five-terminal LTspice symbol has no unit/package identity, so it maps to the separate hidden logical-channel contract and retains its `ADI.lib` / `ADTL082` source-model substitution blocker. Exact 8,280-row replay maps all 22 instances across 12 rows, leaves 9 rows with no other unmapped symbol, and raises document pin completeness 2,328 -> 2,338 (+10); lossless/numeric/declared-analysis remain 119/76/83. Paired completeness/components/net partitions fall 8/6/8 because paired decks retain the external ADI macro-model. Focused integration/provenance/registration passes 83/83, scoped parts sync has zero drift, production build passes, and the real browser places one SOIC face with eight separately wireable pins. Owns this row, package/lock/sibling/runtime provenance, generated ADTL082 sidecar/art/index, physical palette/canvas/BOM/netlist metadata, exact EasyEDA R-package mapping, package-neutral LTspice mapping, browser placement, focused integration tests, and the P6 PLAN/ROADMAP closeout. Excludes generic op-amp physics, KiCad multi-unit inference, source-model execution, unrelated importer grammar, corpus payload, workflows, deployment, and unrelated dependency movement. |
| LT1014 real-part vertical slice | `/root` (Codex), `/tmp/wt-bwcx-lt1014-cui`, branch `lane/lt1014-cui-integration` | `0361c5e23401b71818ce5845e99db274441ce817` | **DONE candidate 2026-09-27.** Pins landed bw-parts physical PDIP-14 face `ed7b8adda5a2820ee42fcd43b9e6a9b113175c8c` and the current-base Board replay `bac7458f4741e3e468e62cc1269417148ad6c7b5` (runtime tree `2cb1890c…`). The physical palette part is one shared-rail four-channel 14-pin device. The official LT1014/A/D five-terminal source symbols have no unit/package identity, so they map to the separate hidden logical-channel contract and retain their `LT1013.sub` / `LT1013` substitution blocker. Exact 8,280-row replay maps all 32 instances across 14 rows, leaves 12 rows with no other unmapped symbol, and raises document pin completeness 2,315 -> 2,328 (+13); lossless/numeric/declared-analysis remain 119/76/83. Paired completeness/components/net partitions fall 14/7/14 because the paired decks retain external LT1013 macro-models. Focused integration/provenance/registration passes 41/41, scoped parts sync has zero drift, production build passes, and independent blocker/channel/EasyEDA-rail/browser-terminal mutations each make their named consequence red. Owns this row, package/lock/sibling/runtime provenance, generated LT1014 sidecar/art/index, physical palette/canvas/BOM/netlist metadata, exact EasyEDA N-package mapping, package-neutral LTspice mapping, browser placement, focused integration tests, and P5 PLAN/ROADMAP closeout. Excludes generic op-amp physics, KiCad multi-unit inference, source-model execution, unrelated importer grammar, corpus payload, workflows, deployment, and unrelated dependency movement. |
| LT1006 real-part vertical slice | `/root` (Codex), `/tmp/wt-bwcx-lt1006-cui`, branch `lane/lt1006-cui-integration` | `4114f6ff4366c93b9a00268632a2487117a1e46b` | **DONE candidate 2026-09-27.** Pins landed bw-parts S8 SOIC face `d86f59defa8e737d9447d32d2c0d9a2c588d27de` and landed Board asymmetric single-supply model `653b0a679d7bf9e93681c30d52ca644590bf79fe` (runtime tree `8b6f52c5…`). The palette/canvas/BOM/netlist face has all eight physical pins, including current-set pin 8; N8 names cannot borrow it. Exact LTspice LT1006/LT1006A/LT1006S8 source hashes map their five electrical pins; plain/A remain package-unspecified, while S8 retains its eight-pin physical package. Every variant keeps the proprietary `LTC.lib` / `LT1006` source-model substitution blocker through Circuit JSON. Exact 8,280-row replay maps all 45 instances across 28 rows, gives 20 rows no other unmapped source symbol, and raises document pin completeness 2,290 -> 2,315; lossless/numeric/declared-analysis remain 119/76/83. Paired completeness/components/net partitions fall 23/12/23 because the paired deck still invokes the external macro-model. Focused integration/provenance/registration passes 77/77, scoped parts sync reports zero drift, and production build passes. Independently removing the model blocker, corrupting S8's physical pin 8, misrouting the EasyEDA output, or weakening the browser terminal count makes its named consequence red. Hosted qualification and the browser eight-terminal proof remain the landing gates. Owns this row, package/lock/sibling/runtime-provenance pins, generated LT1006 sidecar/art/index, display/export/import mappings, browser placement, focused integration test, and P4 roadmap closeout. Excludes generic op-amp physics, upstream source/face edits, proprietary model execution, unrelated importer grammar, corpus payload, workflows, deployment, unrelated pin movement, and fake N8 package inference. |
| ADP151 real-part vertical slice | `/root` (Codex), `/tmp/wt-bwcx-adp151-cui`, branch `lane/adp151-cui-integration` | `b8da3d106293f19ea252ac58e2aa56b015b33a8e` | **DONE candidate 2026-09-27.** Pins landed bw-parts TSOT-5 face `395d50027b894d8a97b3158641b92f561c0609e2` and landed Board fixed-output model `323c3dcb0cefeac157398116f9c50edf767595f1` (runtime tree `46a03f21…`). The AUJZ palette/canvas/BOM/netlist face has five physical leads; LFCSP/WLCSP spellings cannot borrow it. Ten exact, internally consistent LTspice voltage symbols map package-neutrally; corrupt `ADP151-2.85.asy` remains refused. All 11 mapped corpus instances retain their proprietary `ADP151-x.x.sub` dependency as a persisted source-model-substitution blocker. Exact 8,280-row replay maps 11/12 target rows, gives 10 rows no other unmapped symbol, zero numerical gains, and raises document pin completeness 2,280 -> 2,290 while lossless/numeric/declared-analysis stay 119/76/83. Focused integration/provenance/registration passes 54/54, scoped parts sync reports zero drift, and production build passes. Independently removing the model blocker, misrouting the EasyEDA or KiCad output pin, or weakening the browser terminal count makes its named consequence red. Hosted CUI qualification and browser five-terminal proof remain the landing gates. Owns this row, package/lock/sibling/runtime-provenance pins, generated ADP151 sidecar/art/index, display/export/import mappings, browser placement, one focused integration test, and the P3 roadmap closeout. Excludes generic LDO physics, upstream source/face edits, model-file execution, unrelated importer grammar, corpus payload, workflows, deployment, unrelated pin movement, and fake LFCSP/WLCSP package inference. |
| OP27 real-part vertical slice | `/root` (Codex), `/tmp/wt-bwcx-op27-cui-v2`, branch `lane/op27-cui-integration` | `25a7e3bc89359a769f21e6cfdedd7026c2ee31af` | **DONE candidate 2026-09-27.** Pins landed bw-parts OP27 PDIP-8 `9f58c6a9d0837e2c1e2fc42f9ae6873fddb9b372` and landed Board model `ea7417ded1fe282fc90b1b751300112fa9b37f59` (runtime tree `2101b625…`). The P-suffix face, palette/canvas/BOM/netlist/schematic metadata, exact EasyEDA/KiCad mappings and browser proof retain eight physical pins; S-suffix SOIC and J-suffix TO-99 names cannot borrow that face. LTspice 26.0.2's exact OP27 symbol (`93f2fa15…`) maps only its five electrical terminals without inventing a package, while `SpiceModel ADI.lib` / `Value2 OP27` persists as a source-model-substitution blocker through Circuit JSON. Exact fixed-corpus replay maps 45 safe instances across 24 rows, leaves three instances in one unsafe-path row refused, gives 18 rows no other unmapped symbol, and makes **zero** rows numerically clean; document pin completeness rises 2,262 -> 2,280 while lossless/numeric/declared-analysis stay 119/76/83. Focused integration/provenance/registration passes 33/33 and production build passes. Removing the model blocker makes both named provenance tests red; wrong EasyEDA output, wrong KiCad supply, and weakened browser terminal count each independently red. Exact hosted CUI qualification remains the landing gate. Owns this row, package/lock/sibling/runtime-provenance pins, generated OP27 sidecar/art/index, OP27 display/export/import mappings, browser placement, one focused integration test, and the P2 roadmap closeout. Excludes generic op-amp physics, upstream source/face edits, model-file execution, unrelated importer grammar, corpus payload, workflows, deployment, unrelated pin movement, and fake SOIC/TO-99 package inference. |
| OP07 real-part vertical slice | `/root` (Codex), `/tmp/wt-bwcx-op07-cui`, branch `lane/op07-cui-integration-v3` | `f26aa5301d130bafd22f73ec88f0128e97566da4` | **DONE candidate 2026-09-27.** Pins final bw-board candidate `15f969cc755f41df594b5193c0ee50ebc8477672` and landed bw-parts `d9446a1095ca9efd45226173bc6774efe76e23f0`; the installed engine runtime is bound to tree hash `4bd95e93…`. Only the OP07 PDIP-8 sidecar/art/index is added. Palette/canvas/BOM/netlist/schematic metadata, exact P-suffix EasyEDA/custom-KiCad rules and the browser scenario retain all eight physical pins; SOIC names cannot acquire the DIP face. The official LTspice 26.0.2 `OP07.asy` hash `577ff165…` is structurally mapped without inventing a package, but its `SpiceModel LTC.lib` / `Value2 LT1001` delegation is retained as one persisted `source-model-substitution` blocker, including after a minimal Circuit JSON round trip. Thus 126 instances across 79 fixed-corpus rows gain editable OP07 identity, 63 rows have no other unmapped symbol, and **0** become numerically clean from this mapping alone. The real palette part uses the bounded OP07C card and proves finite gain, offset and slew through the pinned engine. Focused importer/integration/provenance/registration coverage passes 74/74; deleting the substitution blocker makes two named tests red, and the EasyEDA pin, KiCad pin and browser eight-terminal mutations remain independently load-bearing. Exact hosted CUI qualification and upstream Board qualification are the landing gates. Owns this row, `package.json`, `package-lock.json`, `.github/ci-siblings.json`, `scripts/board-provenance.json`, `src/parts-data/{index.js,op07.json,op07.svg}`, `src/components/{BoardCanvas.jsx,PartPalette.jsx}`, `src/data/easyeda-symbols.js`, `src/importers/{easyeda.js,kicad-common.js,ltspice-asc.js}`, `src/model/{bom.js,netlist.js,schematic-symbols.js}`, `scripts/verify-interaction.mjs`, `test/{op07,adp7118,lm741,lt1001,lt1763}-cui-integration.test.js`, `PLAN.md`, and `ROADMAP.md`. The four sibling tests move only their exact shared parts-pin assertion. Excludes generic op-amp physics, upstream source/face edits, model-file execution, other importer grammar, corpus payload, workflows, deployment, unrelated pin movement, and fake package inference. |
| package-honest LTspice real-part bridge | `/root` (Codex), `/tmp/wt-bwcx-ltspice-real-parts`, branch `lane/ltspice-real-parts-bridge` | `d196b5c097f103510eb3a4d96f760d956d877e65` | **DONE candidate 2026-09-27.** Owns exact-name, provenance-backed ASC mapping for the already-real native `lt1001`, `adp7118`, and `lt1763` models; source electrical pin contracts; persisted package-unspecified provenance; package-neutral imported rendering/BOM disclosure; and focused importer/model/renderer tests. Envelope: `LANES.md`, `src/importers/ltspice-asc.js`, `src/components/BoardCanvas.jsx`, `src/model/bom.js`, one focused test, and test registration only if required. No Board/parts/Lite pin or payload changes, no vendor files, no fuzzy basename/package inference, no corpus payload, no workflow/tolerance changes. `LT1001S8`, ADP151, unknown suffixes, and contradictory vendor metadata remain explicit refusals. Exact LTspice 26.0.2 symbol-name/pin contracts map LT1001/LT1001A plus every verified ADP7118/LT1763 fixed and adjustable spelling onto their already-real native models while persisting `sourcePackage: unspecified`, the exact source library, audited symbol hash and only the source electrical terminals. Imported faces and BOM rows say PACKAGE UNSPECIFIED; palette-created parts retain their truthful DIP/SOIC faces. LT1001S8, unknown suffixes and contradictory ADP151-2.85 remain refused. Focused/integrated sweeps pass 65/65 and 51/51, the expanded bridge suite passes 14/14, production build and registration pass, and swapped-input, false-fixed-output and lost-package-disclosure mutations each red. Exact-parent/candidate replay over all 8,280 fixed ASC rows removes 90 target unmapped reasons across 77 affected rows, makes 59 whole documents newly all-pinned, and raises lossless native projections 103→119 (+16); LT1001S8 remains the only target refusal (2 rows). The paired-SPICE counters deliberately fall 57 because those vendor X cards are still external subcircuits in the paired deck while ASC now uses Brickwright's named native models; this exposes rather than hides the representation mismatch, and no numerical comparison is claimed from it. Numeric-eligibility remains 76 because the private harness's supported-kind allowlist predates these named real models. The older controlled-source GUI and waveform ACTIVE rows are stale ledger entries whose implementations are already ancestors of this base; this lane does not alter their semantics. |
| LT1001 precision op-amp physical/runtime integration | `/root` (Codex), `/tmp/wt-bwcx-lt1001-cui`, branch `lane/lt1001-cui-integration` | `acacd3ce6d02bcb192b756061c78a701bd44715e` | **DONE candidate 2026-09-27.** Pins exact `bw-board` `9044950cbb941d7b878019ad44da19afbd7986a9` and `bw-parts` `9308fa7dbfc28435427ecea0cf84e0c5ccd78c86`; scoped generation brings in the exact LT1001 PDIP-8 sidecar/art/index. Palette, DIP canvas, BOM/netlist/schematic metadata and exact DIP-name EasyEDA/custom-KiCad mappings retain all eight physical pins; the SO-8 spelling is deliberately not assigned the PDIP face. The pinned engine proves 5 MV/V finite gain, a 10 µV-offset precision follower and 0.25 V/µs large-signal slew. Focused integration/provenance/registration coverage is 45/45; production build and scoped zero-drift sync pass. Browser evidence requires the LT1001 body plus eight separately wireable pins. The first hosted interaction run correctly found that its proof clicked onto occupied breadboard holes, where the product refuses an invalid seat; the forward proof targets the accessible palette button and a clear free-canvas location, and reports the model part receipt on failure. EasyEDA output-pin, KiCad positive-supply-pin and browser-pin-count mutations independently red. The official KiCad master library has no LT1001 entry, so export names only its real DIP-8 footprint rather than inventing a symbol ID. Excludes generic op-amp behavior, Board/parts source, SPICE/ASC grammar, unrelated package movement, corpus payload, workflows and deployment. |
| LT1763 physical part and real engine adoption | `/root` (Codex), `/tmp/wt-bwcx-lt1763-cui`, branch `lane/lt1763-cui-integration` | `9c2ccdfc388492a2bf23f9131a4c4f0bf67c8a67` | **DONE candidate 2026-09-27.** Pins exact `bw-board` `f64370b8d85bb49110508bc32f635319daf1412d` and `bw-parts` `1571698d5472ce97c21d969dc97767682f59865a`; generated LT1763 sidecar/art/index; palette/canvas/BOM/netlist metadata; exact-name EasyEDA/custom-KiCad retention of all eight SO-8 pins; fixed 5V and adjustable 4.88V/1.22V-sense live solves; and browser placement requiring the physical face plus eight distinct wireable terminals. KiCad carries no official LT1763 symbol, so export metadata names only the official generic SOIC-8 footprint rather than inventing a library ID. Focused integration/provenance/registration coverage is 31/31 plus 53/53; production build green; scoped parts sync reports zero drift. EasyEDA-pin, KiCad-pin and browser-pin-count mutations independently red. Excludes generic regulator behavior, Board/parts source, SPICE grammar, corpus payload, workflow/deployment changes, unrelated package movement, and any invented breadboard footprint. |
| ADP7118 physical part and real engine adoption | `/root` (Codex), `/tmp/wt-bwcx-adp7118-cui`, branch `lane/adp7118-cui-integration` | `a83c58085352d461af28dd066d612134acc4a176` | **DONE candidate 2026-09-27.** Pins landed `bw-board` `d009a4f757bc9b1dd190a49f40ea5e7a6596292b` and `bw-parts` `c56f5803f80fcce97bd2b9744b5cd8c93f028195`; regenerated only the ADP7118 sidecar/art/index, exposed the exact SOIC-8 face in palette/canvas/BOM/netlist/schematic metadata, retained all eight physical pins through exact EasyEDA/KiCad mappings, and proved live fixed 5 V plus adjustable 4.8 V/1.2 V-sense circuits through the pinned engine. Focused 22/22 green; production build green; Board runtime provenance qualified; parts sync reports 0 drift. Three isolated mutations red: EasyEDA SENSE/ADJ authority, KiCad SENSE/ADJ authority, and the browser eight-terminal requirement. First hosted run `36286574486`: interaction, KiCad and SPICE green; unit job exposed three evidence-integration defects, all repaired forward — the LM741 sibling receipt now follows the intentionally advanced parts pin, ADP7118 uses the honest generic schematic box rather than advertising a nonexistent `vreg` glyph, and the new test is registered directly in `npm test` instead of relying on an implicit `pretest` the registration gate cannot see. No generic regulator behavior, Board source, SPICE grammar, unrelated sidecar/package movement, corpus payload, workflow, deployment or invented breadboard footprint. |
| LM741 physical part and real engine adoption | `/root` (Codex), `/tmp/wt-bwcx-lm741-cui`, branch `lane/lm741-cui-integration` | `e53cde5c5317a0f460d1fe2024ca5c15bd3efe68` | **DONE candidate 2026-09-27.** Pins landed `bw-board` `a1a3ad893e6c8b0a5d423b3aa667c51bf1dc8397` and `bw-parts` `c27dd8b964fad9016fe88522af12b8a59aec11ad`, with executable Board runtime-tree provenance `9fdce7fb…`. Scoped generation brings in the truthful LM741 PDIP-8 sidecar/art and static browser index. Palette, canvas, BOM/netlist/schematic metadata, and EasyEDA/KiCad exact-name rules retain all eight physical pins while unmodelled families remain the explicit generic `opamp`; a real pinned-engine dual-supply follower settles at the expected voltage. The hosted interaction proof requires the LM741 face and eight separately wireable terminals. Focused parts/import/provenance/solve coverage passes 95/95 with one expected corpus skip; wrong output-pin and weakened browser-pin-count mutations independently red. Owns this row, exact sibling/package/lock/runtime-provenance pins, generated LM741 sidecar/art/index output, LM741 display/export metadata, exact-name mappings, and focused tests. No generic op-amp behavior, solver source, SPICE grammar, corpus payload, workflow, deployment, unrelated sidecar or package movement. |
| LM324 truthful face and engine adoption | `/root` (Codex), `/tmp/wt-bwcx-lm324-cui`, branch `lane/lm324-cui-integration` | `fd75ae3fafcd1e27f929c47d8830d67af6a1892f` | **DONE candidate 2026-09-26.** Pins landed `bw-parts` `d646c9fc4cf28cacb072cd17484e62beb3c10f36` and `bw-board` `1df17d48fbd20cebe0be0b6e5dbd0545d34ad242` with executable Board runtime-tree provenance `ce532ddb…`. A scoped `sync-parts-data --only lm324` brings in only the truthful PDIP-14 sidecar/art and regenerates the static browser index; its temp-fixture proof shows an unrelated upstream part is neither copied nor used to stale-sweep an existing neighbour. The UI names the chip, EasyEDA maps LM324/MC324 by name, terminal drift binds all 14 physical pins, and a real pinned-package solve drives all four channels independently at 0.5/1/2/3 V. Focused parts/import/provenance/solve coverage passes 92/92 with one expected skip; the production build passes. Existing `lm324: 'opamp'` schematic alias remains unchanged. Owns this row, exact sibling/package/lock/runtime-provenance pins, `scripts/sync-parts-data.mjs`, generated LM324 sidecar/art/index output, the LM324 display label and EasyEDA mapping, and the focused sync/parts/import/solve tests. No generic op-amp symbol, importer grammar, solver source, other sidecar overwrite, provenance-text rewrite, corpus payload, workflow, deployment or unrelated package movement. |
| ideal-inductor AC stability Board adoption | `/root` (Codex), `/mnt/volume1/code/wt/cui-ac-rlc-board-adoption`, branch `lane/ac-rlc-board-adoption` | `d28845ee2dac6890d2e7dbaa4f8a97d3dad07fe5` | **DONE candidate 2026-09-26.** Pins guarded-landed Board `b473179ba275b3ade138aa5137d62b3a44107ebc` in package, lock, and executable runtime provenance (`b09a2059…`). The imported-SPICE public source-analysis path keeps the measured low-frequency 2.7 kOhm/1 nH/100 nF series-RLC voltages within `1e-12` of the independent closed form at both authored frequencies. Focused source-analysis/provenance/package coverage passes 27/27; temporarily restoring the previous Board pin makes the named consumer test red by `1.26e-7` V, and reinstalling the landed package restores the exact pre-mutation diff hash. Upstream exact Harris `36241514949` and CI `36241514951` are green. Owns only `package.json`, `package-lock.json`, `scripts/board-provenance.json`, `test/source-analysis.test.js`, and this row. No importer/exporter, analysis selector/profile, GUI, workflow, tolerance, corpus payload, or unrelated package change. |
| a voltage reading says which conductor it is on | `/mnt/volume1/code/lego` (Claude), `/mnt/volume1/code/wt/cui-part-faces`, branch `lane/button-face-gutter` | `6279b21b` | **DONE 2026-09-20.** Owns only `netIsHighlighted`/`railFraction` in `src/model/format.js`, the `VoltageLabels` and `Wires` changes plus the `pinnedNet` state in `src/components/BoardCanvas.jsx`, `test/net-highlight.test.js` and this row. Owner report: \"we should be able to click their values, like 1.9V, and then highlight the path it belongs to — many are ambiguous and it is not intuitive which wires get numbers\". The net-highlight machinery ALREADY existed for hover; the pills were `pointerEvents=\"none\"`, so the one thing on the canvas that names a reading could not be asked about. Clicking a pill now PINS its net and paints every conductor on it, including those with no pill of their own; clicking again, or clicking empty canvas, clears it. Pinning is separate from hover on purpose: moving the pointer toward the wire you are asking about is exactly what ends a hover. Fixed alongside, because it sits four lines away: the wire colour scale divided by a hardcoded `5.0`, so on a 3.3 V board the supply rail scored 0.66 and drew as mid-high orange while being the highest voltage present — it now scales against the board's own rail, the same number the VCC cap prints. Focused 8/8 and 319/319 across format, registration, seating, interaction and wire resolution; dropping the empty-net guard, making pinning inert, restoring the hardcoded 5 V, and removing the clamp each turn a named test red. Excludes probe/meter readouts, the voltage-view toggle itself, and any engine change. |
| bw-board pin bump to `00af429e` | `/mnt/volume1/code/lego` (Claude), `/mnt/volume1/code/wt/cui-part-faces`, branch `lane/button-face-gutter` | `5e15e35` | **DONE 2026-09-20.** Owns only `package.json`, `package-lock.json`, `scripts/board-provenance.json` and this row. Takes six landed Board lanes the app could not see: shift-register outputs driven through MNA (every 595 bench was dark once an LED sat on an output), the LED operating point, servo / LDR / NTC inference by pin name, LCD1602 / LEDBANK8 / KEYPAD4X4 / SEVENSEG8 built from PART bindings, and the vcc supply knob this lane's own UI work needs. `runtimeTreeSha256` recomputed with `boardRuntimeTreeSha256` against a checkout AT the new pin: `3c81e920…`. Pin and provenance gates 6/6. Two suites fail identically on BOTH pins — `catalog ↔ engine terminal-name contract` and `setEngine stays backwards compatible` — because this box links a bare bw-board worktree that has no `node_modules` of its own, so their spawned subprocess cannot resolve the engine's deps. Same set both sides means this bump adds none; CI installs the package properly and is the real gate. |
| the supply symbol tells the truth, and can be changed | `/mnt/volume1/code/lego` (Claude), `/mnt/volume1/code/wt/cui-part-faces`, branch `lane/button-face-gutter` | `6a37f7b` | **DONE 2026-09-20.** Owns only `effectiveRailVolts` in `src/model/format.js`, its one use plus the `supplyVolts` prop in `src/components/BoardCanvas.jsx`, the implicit-param merge in `src/components/InlineEditor.jsx`, one line in `src/components/CircuitDesigner.jsx`, `test/supply-rail-label.test.js` and this row. Owner report: a bench's delivered voltage could not be changed. TWO reasons. The cap printed `params.volts ?? 5`, so a 3.3 V board drew every supply as \"+5V\" — a number nothing in the circuit had, beside node voltages the solver had computed from 3.3. And the inline editor listed only params that already EXISTED, so a VCC saved as `params: {}` — which is every one the generators write — offered no field at all. The label now takes the board rail as a prop, and the editor seeds `volts` for a VCC with what it currently delivers, so opening it never silently retunes anything. bw-board `ebf77e9e` supplies the matching knob and resolves knob > authored > board default. Focused 8/8, 60/60 with registration, seating, circuit and params; restoring the 5 V fallback and ignoring the authored rail each turn a named test red. Excludes multi-rail topology, the current readout's presentation, and any pin move. |
| seated part faces follow their own legs | `/mnt/volume1/code/lego` (Claude), `/mnt/volume1/code/wt/cui-part-faces`, branch `lane/button-face-gutter` | `d80b08c` | **DONE 2026-09-20.** Owns only `seatedFaceRotation` in `src/interaction/seat-geometry.js`, its one use in `src/components/BoardCanvas.jsx`, `test/seated-face-rotation.test.js` and this row. The Wokwi elements are drawn with their leads left and right, and nothing rotated them when seated, so a tactile switch straddling the centre channel was drawn lying on its side: the picture said 'spans two columns' while its holes said 'bridges the upper and lower banks' (owner report). The rotation is derived from the seated holes themselves, not a list of kinds, so it stays true for any two-legged part seated either way round; a package with more than two legs is never guessed at, since a DIP has its own renderer. Wire attachment is untouched — `terminalPos` already anchors a seated part at its holes. Focused test 5/5 and 50/50 across the seating and geometry suites with bw-board linked; never rotating, always rotating, and dropping the two-leg guard each turn a named test red, the last only after the DIP fixture was rebuilt to present a vertical first pair. Excludes the free-part offset table, DIP renderers, package pins and every other part face. |
| exact Shockley-NPN RC/IKF/CJE/CJC/TF admission | `/root` (Codex), `/mnt/volume1/code/wt/cui-npn-exact-card`, branch `lane/npn-exact-card-admission` | `ec0ad30c6b2bba83d152670b7ac1616cad42bf81` | **DONE 2026-09-20.** Candidate `a983089` pins qualified Board `817d3eca` with exact package, lock and executable runtime provenance. Import/export and source analysis admit only finite NPN Shockley cards whose additional model surface is RC >= 0, IKF > 0 and either no charge fields or the complete nonnegative CJE/CJC/TF triple; partial/richer/invalid/PNP shapes remain refused. The public CUI route matches independent ngspice 42 at 1 MHz for the complete five-field witness, including complex collector/emitter values, and preserves every field through export/re-import. Focused round-trip/live-AC/pin coverage passes 42/42 and provenance is qualified. Removing TF import, rejecting the v2 exact profile, or dropping TF export independently makes the named proof red. The fixed historical ADI-v2 slice accounts for all 450 prior NPN-AC refusals: importer and native execution now pass 450/450, with no native refusal. Numerical comparison remains honestly not-run because the independent oracle worker separately refuses 350 `AC ... DC ...` source-card shapes and its analysis-output budget refuses the other 100; neither is relabelled as agreement. Raw 16 MiB-cap run `6ece430d…`, SHA-256 `9c222ea8…`, stays private. Broad runner/provenance code, ASC/waveform work, unsupported model fields, transient charge, private payload and comparison tolerances remain excluded; those two oracle-worker blockers are separate follow-ons. |
| exact grounded-bulk Level-1 NMOS `GAMMA/PHI` AC | `/root` (Codex), `/mnt/volume1/code/wt/cui-nmos-gamma-phi-ac`, branch `lane/nmos-gamma-phi-ac` | `8292f88fe2fbea9c5b1c2ea4370212548b9bbec0` | **DONE candidate 2026-09-20; private replay pending.** Pins qualified Board `a22035a541510d71d3a9c3fa6775ecb09c30475c` with exact package, lock and runtime tree `7a1e6d02…`. The source-analysis boundary now admits only the already-exact grounded-bulk Level-1 selector with either no body pair or finite `GAMMA >= 0` plus `PHI > 0`; richer/partial/source-tied/PMOS shapes remain refused. Focused source-analysis/body-effect/provenance coverage passes 40/40 and production build passes. Re-refusing the body pair or bypassing the exact Level-1 selector independently makes a named test red. Owns only this row, package/lock/provenance, the exact NMOS AC predicate in `src/model/source-analysis.js`, and focused source-analysis/body-effect tests. The fixed 350-row OP+AC private replay at unchanged tolerances remains the landing gate. No importer/exporter grammar, Board source, generic MOS, PMOS, GUI, workflow, corpus payload, tolerance/grid, capacitance, or unrelated package movement. |
| exact grounded-bulk Level-1 NMOS `GAMMA/PHI` DC | `/root` (Codex), `/mnt/volume1/code/wt/cui-nmos-gamma-phi-dc`, branch `lane/nmos-gamma-phi-dc` | `13206126fbabd15d63c6d856786fa51807afc3c4` | **DONE candidate 2026-09-20.** Admits only the complete grounded-bulk NMOS Level-1 `VTO/KP/LAMBDA/GAMMA/PHI` law with positive W/L into public DC operating point, preserves it through SPICE export/re-import, and keeps its AC analysis refused until Board models `gmb`. Pins landed Board `4a39744c00e106ce03c2b93378fc392c02d207f9` with exact package, lock and runtime-tree provenance. A live ngspice witness agrees on gate/drain/source voltage within 1 microvolt and supply current within 10 nA; focused source-analysis/provenance coverage passes 40/40 and production build passes. Removing importer admission, AC refusal, or GAMMA/PHI export independently makes the named proof red. Measured historical family is 500 rows: 150 OP-only and 350 OP+AC; exact replay remains the landing gate. Owns only this row, the exact Board package/lock/runtime-provenance pin carrying the bounded public preflight, the exact MOS selector/export branch, AC refusal predicate, and focused NMOS source-analysis/provenance tests. No Board source, PMOS, third bulk, generic model grammar, tolerance, workflow, GUI, payload, or AC `gmb` implementation. |
| Level-1 MOS reverse-VDS Board adoption | `/root` (Codex), `/mnt/volume1/code/wt/cui-mos-reverse-vds-adoption`, branch `lane/mos-reverse-vds-adoption` | `21ebab3650838deaad6afae5d49e43aec872bf86` | **DONE candidate 2026-09-19.** Pins qualified Board `62160e708531e52ea92c479247380ede7fa40bbb` in package, lock and executable runtime provenance. An imported exact grounded-bulk Level-1 NMOS at authored negative VDS reaches the public source-analysis route and matches live ngspice's signed channel/source current within 1 pA. The focused package/provenance/NMOS surface passes 18/18 and production build passes; disabling the symmetric channel swap makes the named witness red. Owns only package/lock/provenance, that focused test, and this row; no importer/exporter/selector, GUI, tolerance, workflow, payload, GAMMA/PHI, or unrelated package change. |
| exact Level-1 NMOS source-tied-bulk operating-point adoption | `/root` (Codex), `/mnt/volume1/code/wt/cui-nmos-source-bulk-op`, branch `lane/nmos-source-bulk-operating-point-v2` | `a650be1` | **DONE candidate 2026-09-19.** Owns only this row, `package.json`, `package-lock.json`, `scripts/board-provenance.json`, the exact NMOS selector in `src/importers/spice.js`, the source-tied bulk terminal resolver in `src/model/source-analysis.js`, the matching exact-NMOS branch in `src/model/exporters/spice.js`, the internal Level-1 selector allowlist in `src/model/exporters/ltspice-asc.js`, and focused `test/spice-nmos-operating-point.test.js` / existing ASC round-trip / package-capability assertions. Pins landed Board `c0711d22b6f60e9db8a6e1a55dda78ace3b1de7f` and admits only the measured exact Level-1 NMOS card with positive instance W/L and bulk tied to source. The focused importer/public-OP/source-topology/SPICE+ASC-export/provenance surface passes 68/68; a forward-biased drain junction agrees with live ngspice at unchanged tolerances, and SPICE export/re-import preserves the authored fourth node as source. Removing admission, canonical bulk resolution, SPICE export topology, ASC selector accounting, or the current provenance SHA independently reds a named witness. Hosted run `35474646996` made every other job green and found the existing ASC round-trip's selector ledger was stale; the forward candidate carries that narrowly scoped repair. The 500 GAMMA/PHI rows, 57 missing/malformed models, third bulk, PMOS, tolerance, generic parser, workflow, GUI, corpus payload and all-release runner remain excluded. |
| MOS bulk-junction thermal-law package adoption | `/root` (Codex), `/mnt/volume1/code/wt/cui-mos-bulk-temperature-adoption`, branch `lane/mos-bulk-temperature-adoption` | `90399f9251c79b5641b3acaf55a5c569f7f8e6c0` | **DONE candidate 2026-09-19.** Pins landed Board `1e07624fdccd06a048b0e25bcd49d45adf610581` in package, lock and executable runtime provenance. The consumer asserts the public MOS thermal-law metadata and an actual forward-biased grounded-bulk operating point; the focused provenance, package-capability, MOS importer and source-analysis surface passes 42/42, and restoring the old generic junction constant makes the witness red. Hosted run `35470106619` made both existing NMOS/PMOS metadata expectations fail on the obsolete generic constant while its SPICE, KiCad and interaction jobs passed; the forward test-only correction binds them to the public Board contract. The fixed ADI-v2 replay closes all seven prior circuit failures and all 20 observations at unchanged tolerances (1,364 comparable circuit passes, 0 failures; 1,444,717/1,444,717 observations). Owns only `package.json`, `package-lock.json`, `scripts/board-provenance.json`, `test/bw-board-pin-carries-what-we-read.test.js`, `test/spice-nmos-operating-point.test.js`, and this row. No importer, exporter, source-analysis selector, GUI, oracle, tolerance, workflow, corpus payload, or unrelated package change. |
| exact explicit-NPN Ebers–Moll AC adoption | `/root` (Codex bwcx), `/mnt/volume1/code/wt/cui-npn-ac-level1-v2`, branch `lane/npn-ac-level1` | `fce3235d765dc0ebfbb680acadc0524ac752b21d` | **DONE 2026-09-19.** Implementation `85746ed` pins landed Board `5d29006d` with matching package, lock and runtime tree `1aa660aa…`, and admits AC only for exact static Ebers–Moll NPN cards. Pre-implementation falsification found that the importer drops richer `IKF`/`CJE`/`TF` fields while its DC projection still says `model:'shockley'`; an importer-owned root selector now requires exact syntax, represented keys and valid values, so it never becomes a Board electrical parameter and richer cards remain named refusals. Focused source/import/provenance coverage passes 43/43; isolated richer-card over-admission, exact-card re-refusal and stale-runtime mutations are red. The fixed private 160-row slice passes native, ngspice and comparison for all 160 rows and all 130,240/130,240 observations at unchanged tolerances (baseline: 40,490 failures), run `6292fd96…`, raw CIFS SHA-256 `5009a882…`. Owns only `package.json`, `package-lock.json`, `scripts/board-provenance.json`, `src/importers/spice.js`, `src/model/source-analysis.js`, `test/source-analysis.test.js`, and this row. No general model conversion, PNP/MOS, tolerance/grid, corpus payload, workflow, GUI, or unrelated package movement. |
| exact Level-1 NMOS AC adoption | `/root` (Codex bwcx), `/mnt/volume1/code/wt/cui-nmos-ac-level1`, branch `lane/nmos-ac-level1` | `2a2b474dacec92c77ed8b69a7e22dc990f6b216d` | **DONE 2026-09-19.** Implementation `1f11b32` pins qualified Board `c2f3776153f201d4b4f06de4657d8b0e613c7371` with matching package, lock, installed bytes and runtime tree `98999c13…`, and admits AC only for the importer's existing exact `model:'level1'` grounded-bulk NMOS selector. Focused source/import/provenance coverage passes 29/29; isolated over-admission, re-refusal and stale-runtime mutations are red. The fixed private 160-row AC slice passes native, ngspice and comparison for all 160 rows and all 130,240/130,240 observations at unchanged tolerances, run `38ee6f8d…`, raw CIFS SHA-256 `a9c720ce…`. Owns only `LANES.md`, package/lock/provenance, `src/model/source-analysis.js`, and `test/source-analysis.test.js`; no importer, grid, oracle, tolerance, GUI, workflow, PMOS/BJT, or generic-MOS change. |
| exact Level-1 NMOS model-card geometry defaults | `/root` (Codex bwcx), `/mnt/volume1/code/wt/cui-nmos-model-geometry`, branch `lane/nmos-model-geometry` | `f34918fa285a94d89344f2757beeaa76c8fd85a6` | **DONE candidate 2026-09-19.** Strict NMOS-only admission covers exactly the measured `KP,VTO,W,L` and `KP,VTO,W,L,LEVEL=1` cards when the instance omits geometry and its bulk is grounded. ngspice 42 independently exposes the authored W/L as device defaults; missing LEVEL and LAMBDA become their Level-1 defaults 1 and 0. Export moves W/L canonically onto the instance and emits the complete represented per-part law. Existing instance geometry is unchanged; PMOS, mixed geometry, richer/missing/invalid cards and other levels still refuse. Focused import/solve/export/re-import coverage passes 88/88; disabling admission, changing the lambda default, or bypassing canonical export each independently reds. The exact 1,670-row private replay imports all rows and reaches native OP for all 1,670 (1,510 pass plus 160 partial only because their separate AC analysis stays unqualified). The unchanged safe oracle compares 604 rows: 587 circuit passes and 3,003/3,020 observations pass; 17 current-mirror/cutoff rows expose a separate native nonlinear-convergence residual, while 1,066 rows expose a separate oracle `AC ... DC ...` source-order refusal. Raw SHA-256 `b434b943...`; both follow-ons remain explicit rather than hidden by tolerance changes. No Board/pin, GUI, workflow, corpus payload, generic parser or unrelated export changed. One hosted qualification remains the landing gate. |
| explicit NPN base-resistance import/export | `/root` (Codex bwcx), `/mnt/volume1/code/wt/cui-npn-rb-roundtrip`, branch `lane/npn-rb-roundtrip` | `cf3dc7a88eb121e7264e8d2260887124f6f7f5c8` | **DONE candidate 2026-09-19.** Measured blocker: 2,114 ADI-v5 rows share exact `NPN(IS=3n BF=200 VAF=130 RB=10)` cards; forcing RB past the old profile while the native solver lacked it produced 1,918 numeric circuit failures, so stripping or relabelling it is invalid. Pins guarded Board `97c5798` with package/lock/runtime-tree identity, carries finite authored RB only on an NPN Ebers-Moll card, and emits a positive authored RB in the per-part model. The exact same 2,114 rows now pass native and ngspice execution and comparison, with 13,892/13,892 observations passing at unchanged tolerances and zero missing, extra, or nonfinite values (private run `62f9f230…`, raw SHA-256 `66bc3199…`; the RB oracle-profile diagnostic was restored before this commit). The ADI witness reproduces ngspice's two nodes and both source currents; positive RB survives export/re-import, PNP is unchanged, negative RB refuses, and omitted/zero RB retain identical output. Focused import/export/source/provenance surface passes 101/101 and production build passes; isolated import crossing, export crossing and stale provenance mutations all red. No other Gummel-Poon fields, broad parser/runner work, comparison tolerance, GUI, workflow, corpus payload, or unrelated package moved. The broad ADI execution owner retains the reusable runner and all-release accounting; hosted qualification remains the landing gate. |
| DC-inert imported-diode provenance at the engine boundary | `/root` (Codex), `/mnt/volume1/code/wt/cui-diode-dc-provenance`, branch `lane/diode-dc-provenance-boundary` | `c33849e84bc5ec83d1cd48807f490cccb64ff56f` | **DONE candidate 2026-09-19.** Implementation `f305b7c` keeps complete raw local D-model provenance on the persisted CUI part while removing only the already-classified `_spiceModel`/`_spiceNonDcFields` annotations from the copy passed through both Circuit netlist routes to bw-board. Electrical `IS/N/RS`, unknown fields, blockers, other kinds and exporter behavior remain unchanged. All 2,114 historical ADI v5 trigger rows have exactly `IS,N,RS,CJO`; ngspice gives identical `.op` values with/without CJO across seven reverse/zero/forward biases. Exact current-harness replay at final source/test blobs moves native execution from 0/2,114 to 2,114/2,114; 1,510 compare and pass 6,550/6,550 observations at unchanged tolerances after the existing oracle records and applies its calibrated fixed-thermal profile, while 604 source decks error in ngspice and remain not-run. Focused 65/65 pass, and three isolated mutations prove the filter, its exact-key boundary, and both netlist routes are load-bearing. Raw result SHA-256 `c61865ec…` stays CIFS-only. No Board change, AC/transient claim, tolerance change, raw payload, workflow, package pin or broad metadata filtering. Hosted qualification remains the landing gate. |
| exact SPICE Level-1 PMOS with explicit bulk | `/root` (Codex), `/mnt/volume1/code/wt/cui-pmos-explicit-bulk`, branch `lane/pmos-explicit-bulk-op` | `cf2b9acf38aabad25dcf796919b7ab4095ff2084` | **DONE 2026-09-19.** Implementation `7a645b4` pins guarded Board `5eb1f30`, admits only a complete negative-threshold `PMOS LEVEL=1 VTO/KP/LAMBDA` card with exact positive W/L and a genuine connected fourth bulk node, preserves that node through Circuit/source topology, and exports/re-imports the same per-part law and bulk topology. Grounded-bulk, source-bulk, incomplete, richer, wrong-sign, expression-valued and non-Level-1 PMOS stay refused. Focused importer/exporter/source/provenance/registration surface passes 72/72; three isolated admission, bulk-wire and exporter-preservation mutations independently red. The fixed private 136-row/23-deck PMOS Differential Pair slice now compares 136/136 and passes 1,496/1,496 observations at unchanged tolerances with zero refusal or numeric failure (`circuit-oracle-corpora@3b06108`, run `2af69830…`). Raw payload/result stay CIFS-only. No waveform, BJT/diode, ASC/ASY, GUI-part, deployment, tolerance, or unrestricted MOS-model work changed. |
| strict grounded-bulk Level-1 NMOS operating-point adoption | `/root` (Codex bwcx), `/mnt/volume1/code/wt/cui-nmos-op-domain`, branch `lane/nmos-operating-point-domain` | `5d558d9b4add3c82756c8ce444d8b0d525d34698` | **DONE 2026-09-19.** Implementation `731d11e` selects `model: level1` only for exact NMOS `LEVEL=1 VTO KP LAMBDA`, exact positive W/L and proven grounded bulk, and synthesizes only that proven missing canonical body node as `gnd`; pin successor `00e153a` uses guarded Board `9737945`, whose preflight reflects the drain/source conductance its Level-1 stamp always supplies. Extra/missing/duplicate syntax, richer physics, other levels, third-node/source bulk and PMOS remain named blockers. Focused importer/source-analysis/provenance plus published-deck corpus suites pass 52/52; three isolated admission mutations independently reject selector loss, bare model flags and missing canonical bulk mapping. Superseded hosted run `35447658660` additionally exposed that absent `.model` cards were dereferenced by the new exactness check; the forward guard retains them as normal partial imports, and its focused regression plus all published ngspice decks pass. The first exact 678-row replay at Board `21ac46b` reached 493 comparisons and traced 173 structural-preflight false refusals plus 12 genuine unconnected gates (`circuit-oracle-corpora@70e4129`). Replaying the identical selection at `00e153a`/`9737945` reaches 666 comparisons, passes all 4,870/4,870 finite observations at unchanged tolerances with zero numeric failures, and leaves exactly the same 12 genuine singleton-gate refusals (`circuit-oracle-corpora@7ae1917`). Raw payload/results remain CIFS-only; no tolerance, all-release runner, exporter, GUI, workflow, other source-analysis behavior or broader semiconductor domain changed. |
| strict explicit-NPN operating-point adoption | `/root` (Codex bwcx), `/mnt/volume1/code/wt/cui-npn-op-domain`, branch `lane/npn-operating-point-domain` | `83f36ad6ac970a73b6816a2b76d6835098a879b3` | **DONE candidate 2026-09-19.** Pins exact guarded-landed Board `73e843e33e8ef1e1b80e04e8e63e03bddcbf71c0` and runtime tree `1741a1f4…` in package, lock and executable provenance. A complete imported `NPN(IS=1e-14 BF=100 VAF=100)` card reaches the strict source-analysis route with explicit NPN model metadata, nonzero signed source current and a fixed numeric bias witness. Missing `IS` and a retained unsupported `IKF` remain named refusals. Focused source-analysis/zener/provenance tests are 39/39 green and the provenance command is qualified. No importer grammar, exporter, CUI production source, PNP/MOS, workflow, GUI, comparison tolerance, or unrelated package changed. Exact-head hosted qualification and the separately claimed exact 851-row private replay remain landing gates. |
| strict SPICE zener operating-point adoption | `/root` (Codex bwcx), `/mnt/volume1/code/wt/cui-zener-op-domain`, branch `lane/zener-operating-point-domain` | `a1f7dc8cebec7d5016ecdf32543415d9188cb4da` | **DONE 2026-09-19.** Exact Board `2153caf599b5b42170d41b97a13c04ea25cf4dd6` and runtime tree `5609ebfa…` are pinned with package/provenance identity. Focused public source-analysis coverage proves a complete explicit zener reaches OP and missing IBV refuses before solve; the integrated focused CUI gate passes 40/40. Private exact historical replay at CUI implementation `037e824` accounts for all 470 v4 zener rows: 422 grounded circuits compare and pass with 1,266/1,266 observations at unchanged comparison tolerances; 48 DC-floating circuits remain typed refusals. Receipt: private corpus main `8a1e988`, run `6252f741…`. No importer grammar, GUI, solver, unrelated package, workflow, deployment, or other semiconductor family changed. |
| broad source-declared AC grids and independent excitations | `/root/sol_lane_coordination` (Codex Sol) | **DONE 2026-09-14 in `9decb74`.** Exact authored DEC/LIN/OCT axes and independent voltage/current phasors run through Board's differential-MNA `source-analysis-v1` profile with zero node regularization; profile/grid mismatches and unqualified Q/M linearizations remain explicit refusals. Board closure `018d0d7` is pinned and runtime-provenance qualified. | Focused source-analysis/provenance/SPICE tests pass 73/73, registration 8/8, build passes, and exact-head CI `34882654201` is green. Independent controller/oracle acceptance passes 4/4 self-authored circuits (100/100 Cartesian observations). The historical ADI affected set processes 680/680 rows: all 380 v4 grid cases and 200/300 v2 source-set cases compare, with 1,009,192/1,009,192 complex values passing; the remaining 100 v2 rows are typed model-domain refusals. |
| ADI all-release importer/native/oracle execution | `/root/asc_importer_rebuild` (Codex Sol), `/mnt/volume1/code/wt/cui-adi-all-releases-sol`, branch `lane/adi-all-releases-sol` | `5e77432e6dcd53224759653dc659b5b049b08df8` | **CLAIM 2026-09-14.** Owns reusable, resumable execution integration and guarded full-batch qualification for all 46,403 scoped ADI raw rows across original/v2/v4/v5, reusing the landed Brickwright importer/source-analysis and real pinned Board plus the guarded ngspice oracle. James owns acquisition, immutable catalog and deterministic v5 Phase-4 extraction. Every raw row, non-deck and duplicate stays in source-specific denominators with extraction/adaptation provenance; exact-deck result reuse is allowed only by byte identity and must retain every row identity. Raw controls/includes never execute, compared-zero never passes, and public engine/importer behavior changes only for demonstrated blockers. |
| broad source-analysis execution coverage | `/root/asc_importer_rebuild` (Codex Sol), `/mnt/volume1/code/wt/cui-source-analysis-coverage-sol`, branch `lane/source-analysis-coverage-sol` | `4fb7aba7772ae1b90518d4a1e08aa39d172113a8` | **DONE 2026-09-14.** Landed `c8153422d975555a4aa2158c0cb21d8b24695ea1`: four-field `.tran` provenance and opt-in bounded observation adaptation, exact source-edge/integration separation, deterministic profile work preflight/accounting, source-declared single/nested `.dc`, typed retained/honoured directives, GUI/CLI reachability, and declared/lock/loaded Board provenance qualification pinned to `2c92d52fcd6a893316aad3d51287b2dc8d0a09b6` (runtime `9049a98d…`). Independent declared-analysis acceptance: precision 30/30 comparable circuits and 10,624/10,624 observations; interactive 24/29 on the same reference. Hosted CI `34872162061` all four jobs green. Stateful `.ic`/`startup`, numerical options, unknown model semantics, and compared-zero cases remain explicit refusals/not-run. |
| broad SPICE waveform transient coverage | `/root/zenodo_access_diagnosis` (Codex Sol), `/mnt/volume1/code/wt/bw-circuit-ui-waveforms-sol`, branch `lane/waveform-transient-sol` | `4e675d7c51b83b8f0bd5358940f5cf9bdcae9408` | **ACTIVE 2026-09-14.** Owns generic SPICE PWL/EXP and tractable PULSE/SINE voltage/current value parsing, explicit DC-bias metadata, breakpoint-aware source-analysis sampling, resistor tolerance/power metadata with provenance, focused round-trip/numerical/refusal tests and bounded docs. No ASC/ASY symbol or ASC exporter blocks, semiconductor models, startup/IC/nodeset approximation, or restricted payload. |
| waveform precision source-analysis integration | `/root/asc_importer_rebuild` (Codex Sol), `/mnt/volume1/code/wt/cui-waveform-precision-sol`, branch `lane/waveform-precision-cui-sol` | `c0a2c26` | **DONE 2026-09-14.** CUI exact implementation `3d798ffcf28cd8c1569cc7909e897863f73010f4` pins Board closure `11cfb2a`, exposes persisted source-declared analyses through Circuit, GUI, and `bwc analyze`, names the live profile separately, selects and qualifies fixed `interactive-v1`/`precision-v1` transient profiles, retains waveform/DC/AC descriptors, and enforces deterministic preflight plus cumulative attempts/solves/advances. Results preserve evidence/adaptations/thermal provenance and explicitly distinguish engine execution from unperformed oracle comparison; unmet local-step qualification and work limits refuse. Exact CI run `34865009480` passed test, interaction, SPICE-oracle, and KiCad-oracle jobs. Independent fixed-76 comparison accepted the corrected waveform time-zero initialization semantics; remaining 1 ns ngspice-reference qualification is outside CUI semantics. |
| source-declared non-UIC transient execution | `/root/zenodo_access_diagnosis` (Codex Sol), `/mnt/volume1/code/wt/bw-circuit-ui-nonuic-transient-sol`, branch `lane/nonuic-source-analysis-sol` | `0026d780079c7b5112629e56c7fdcc54e0ed98dd` | **DONE 2026-09-14 at `3bf7cd4`.** Eligible static-source R/C/L `.tran` analyses now execute through the public Circuit/source-analysis API using the landed engine initializer. One-argument LTspice `.tran Tstop` records an explicit bounded uniform observation-grid adaptation; authored two-argument grids remain exact. Non-UIC initialization is explicit, `UIC` stays distinct, and `startup`, IC/nodeset, unrepresented PWL waveforms, model/import blockers refuse. The public PWL fix closes a measured initial-value false pass. Self-authored positive/negative RCL tests and the fixed private subset compare numerically with ngspice; exact CUI run `34844008366` passed all four jobs. Board pin `7636104` passed exact run `34843679440`. No ASC/ASY parser changes, MOS/BJT equations, startup substitution, or silent directive stripping. |
| broad LTspice ASC/ASY document interchange | `/root/asc_importer_rebuild` (Codex Sol), `/mnt/volume1/code/wt/cui-ltspice-asc-electrical-sol`, branch `lane/ltspice-asc-electrical-sol` | `db820b3` | **DONE 2026-09-14.** Common exact native aliases and separately classified Q/M/E/G pin contracts recover source connectivity without equating geometry to model support. Valid caller-owned CELL ASYs project only through explicit Prefix, contiguous SpiceOrder and shared SPICE semantics; model files stay inert dependencies, unsupported fields and coupled inductors remain blockers, and path-qualified custom symbols never inherit a built-in by basename. Generated Q/M/E/G interchange uses standard LTspice symbols without sidecars. Independent fixed-8,280 acceptance retained every document, raised all-symbol-pinned rows 693→2,136, complete paired parts 4,481→6,629 and exact native partitions 4,478→6,602; 3,600 paired and 65 direct ngspice observations passed with zero failure. Exact CUI run `34855169964` passed test, interaction, KiCad-oracle and SPICE-oracle jobs. No vendor symbol table/payload, automatic file resolution, or unsupported physics was copied or inferred. |
| CUI raw-current OUT contract integration | `/root/asc_importer_rebuild` (Codex Sol), `/mnt/volume1/code/wt/cui-current-contract-sol`, branch `lane/current-contract-cui-sol` | `149677b` | **DONE 2026-09-14.** CUI pins guarded-landed Board `d390df2`: raw/public terminal current is consistently signed positive OUT while operating-point/source-analysis results remain positive INTO. The signed instrument preserves direction and proves terminal reversal; the legacy one-lead face and bargraph remain explicitly magnitude-only. The SPICE oracle converts both engines to signed supply-OUT, excludes the rail terminal instead of cancelling KCL, covers delivering/absorbing and mixed-source cases, and explicitly converts LED anode current. Exact-Board focused GUI/CLI/OP/sweep/import/current suites passed 171/171, the ngspice oracle passed 16/16, and build passed. Public CUI run `34858298874` passed test, interaction, KiCad-oracle and SPICE-oracle; upstream Board runs `34858025634` and `34858025656` were green before landing. Paused waveform CUI and unaccepted battery exporter `4c307e7` are not included. |
| strict top-level constant parameter arithmetic | `/root/zenodo_access_diagnosis` (Codex Sol), `/mnt/volume1/code/wt/cui-constant-param-sol` | **DONE 2026-09-14 in `d29e769`.** | A dependency-free bounded evaluator resolves top-level SPICE `.param` definitions and ASC-authored `TEXT !.param` values for supported scalar R/C/L/V/I/E/G fields. Independent V/I AC magnitude/phase metadata remains separate from explicit or zero DC bias, and unresolved expressions persist as structured per-part/Circuit blockers. Grammar is finite SPICE literals, case-folded names, parentheses, unary signs and `+ - * /`; functions, behavioral/time expressions, subcircuit-local hoisting, model conversion and external paired-definition enrichment remain explicit refusals. Focused integrated gate: 75/75; full local gate: 2,301 passed, 18 skipped, 0 failed; production build green. Fixed private 16-row upper bound: 15 import-lossless, with the function/behavioral row correctly refused. Exact-head CI run `34806859554` passed test, interaction, SPICE-oracle and KiCad-oracle jobs before guarded fast-forward. |
| LTspice ASC instance-record and mirror orientations | `/root/sol_lane_coordination` (Codex Sol) | **DONE 2026-09-13**, after remotely merged claim `a56eaeb`. `WINDOW` display records no longer terminate their owning symbol before later `SYMATTR` records. Added the format's `M0/M90/M180/M270` matrices only for the already-supported standard R/C/static V/I symbols. Unknown symbols, semantic attributes, dynamic values and unsupported directives remain explicit refusals/losses; no solver, GUI or other importer changed. | Standard-symbol matrix checks plus asymmetric mirrored voltage/resistor/capacitor and signed current/resistor fixtures pass; the M270 current result independently agrees with ngspice 42. Focused importer/reachability/registration gate passes 35/35 and production build passes. The fixed 8,280-row private no-aug scan contains 0 `WINDOW` records; mirrors remove a geometry blocker from 1,265 rows but produce 0 new lossless rows. The sole apparent candidate exposes its missing/non-static Value and Value2 losses once mapped, so it remains correctly refused rather than becoming a false pass. |
| bounded LTspice ASC static importer | `/root/sol_lane_coordination` (Codex Sol) | **DONE 2026-09-13.** Added a content-detected `.asc` importer and menu registration for the verified standard resistor/static-voltage slice. Pin coordinates and rotations are provenance-recorded; named nets and ground resolve through the shared `NetSolver`. Mirrors, unknown/custom symbols, non-static values, symbol semantic attributes, and non-`.op` directives remain explicit losses/unmapped entries rather than approximations. | Focused importer/reachability/registration suites pass 30/30; production build passes. Self-authored 6 V / 1 kOhm fixture reaches `Circuit.fromJSON` and solves to 6 mA; external paired-corpus qualification is a separate private lane. |

## DONE

| lane | owner | result | evidence |
|---|---|---|---|
| CLI live transient instrument stream and waveform comparison | `/root` (Codex), branch `lane/cli-transient-watch` | **DONE candidate 2026-09-28.** `bwc measure --watch` emits bounded NDJSON samples from the shipping Circuit clock with absolute and elapsed simulation time, simultaneous scope voltages and powered meter readings, followed by a summary. `--expect` checks every trace identity, timestamp, point count and voltage against an explicit waveform document under named tolerances; caller provenance is reported but never promoted to a trusted independent-oracle claim. Resistance-watch, unknown endpoints, malformed references and structural or numerical mismatches refuse/fail by name. No engine physics, importer/exporter grammar, GUI, package/pin, workflow, tolerance or corpus payload changed. | Focused CLI tests pass 11/11: streamed timestamps are monotonic, batch/watch differ by at most one binary64 ulp, simultaneous voltage/current readings share the same clock, analytical SINE and PULSE edges agree, and value plus missing-point mutations red. The shipping CLI passes 500/500 dense time-aligned SINE samples against ngspice 42 at unchanged 1 microvolt/1 ppm defaults (worst absolute error 0.383212 microvolts); a +0.1 V oracle mutation reds exactly one point. The integrated SPICE oracle passes 17/17 and build/source-precision checks are green. A fresh fixed 83-circuit Si7li replay at candidate `9406a72` compares 25 circuits and passes 9,513/9,513 observations, including five transient circuits and 909/909 transient-voltage samples; remaining rows stay explicit not-run/refused/error outcomes. A separate 500-circuit ADI-v4 sweep passes 487 compared circuits and 298,273/298,273 OP/AC observations, explicitly not transient evidence. |
| controlled sources as GUI parts (`vcvs`/`vccs`) | Claude Fable (simclaude2), integrated by `/root` | **DONE 2026-09-27.** The previously qualified September 14 candidate was replayed onto current master after its owner left it unmerged. `vcvs` and `vccs` now have local sidecars/art, palette and canvas faces, four distinct sidecar-derived wire targets, schematic symbols, bounds and BOM labels. No engine or SPICE polarity semantics changed. | Original exact-head CI `34839158882` was green; current-master replay is requalified before landing. Tests bind terminal order `outp/outn/inp/inn`, prove engine defaults are not restated, and browser scenarios place and separately wire all four terminals. |
| potentiometer knob clearance in the seat generator | Claude Opus 5 (lego session), `/mnt/volume1/code/wt/cui-pot-knob`, branch `lane/pot-knob-clearance`, base `18f4509` | **DONE 2026-09-21 in `90b1ebc` (PR #40).** `scripts/seat-examples.mjs` now reserves two columns after a knobbed part. MEASURED: BoardCanvas draws a seated pot's control as a box +/-30*scale about the seat centre reaching 60*scale above row a (scale = abs(b.x - a.x)/40, capped 1.4), which overhangs the holes it occupies by two columns on each side, while the cursor advanced by the small-flat-part gap of ONE. In `arduino-sk-p05-servo-mood` the pot seats at a3..a7 and the servo at a9..a11, and the knob covers the servo body by 7.0x30.0 world units in all eight device variants — brickwright-lite's `circuit-corpus-invariants` gate names them. No footprint geometry, overlay renderer or shipped bench changed here; sb3-creator owns those files and re-runs the generator itself. | Run `35561453158` green on all four jobs (test, interaction-gate, kicad-oracle, spice-oracle). `test/seat-knob-clearance.test.js` reproduces the same 7.0x30.0 from a synthetic bench through the real generator and reddens at `KNOB_PAD=0`; its second test records the cost (four pots plus eight resistor/LED pairs go from one board to two, inside the standing three-board limit) and proves a knobless bench pays nothing, reddening if the clearance is charged to every kind. Focused seating suites pass 56/56 and the registration gate passes 8/8. |
| strict standard LTspice ASC Shockley diode import | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-14**, after remotely merged claim `f95ee7f` and clarified shared-helper boundary `2e349b9`. The provenance-verified standard `diode` symbol maps SpiceOrder 1/2 to native anode/cathode. Only a self-contained, unambiguous local `D(IS,N,RS)` model with finite valid values and the existing fixed-thermal contract is numerically eligible. Missing/malformed/duplicate models, other model fields, mismatched or extra temperature options and instance attributes remain per-part blockers through Circuit JSON and export refusal. The existing SPICE model tokenizer is now one shared lexical helper; no model equation, library lookup or broad SPICE behavior changed. | Self-authored mirrored ASC and paired SPICE fixtures preserve named terminal partitions and exact model parameters through Circuit JSON and SPICE export/re-import. Node voltage, signed diode current and KCL agree with ngspice at 26.8267934421 C; reversing the verified pins fails the topology regression. Focused importer/SPICE/registration gate passes 54/54 and production build passes. Exact head `576c91b` CI run `34834373425` completed success before guarded fast-forward. Fixed-corpus reach is reported separately and is not inferred from parser success. |
| standard LTspice ASC inductor import | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-14**, after the remotely merged claim `7d13924`. The bounded ASC importer maps the provenance-verified standard `ind` symbol to a native inductor only when Value resolves to a positive finite `henrys` scalar. The factual built-in A/B pin coordinates agree with a self-authored caller-supplied ASY pin contract. Zero/negative values and semantic attributes such as `Value2 Rser` remain persisted analysis blockers; no series-loss approximation or other symbol/model was added. | CUI board pin `7277e03` is a verified descendant of native ideal-L `9fe7ced`. A self-authored RL fixture preserves terminal partitions through ASC, Circuit JSON and SPICE export/re-import; ±5 mA DC currents and terminal KCL agree with ngspice, and a 10 us transient reaches the expected 4.97 mA magnitude. Swapping the built-in A/B coordinates fails the supplied-vs-built-in partition regression. Integrated ASC/export/source-analysis/registration gate passes 38/38 and production build passes with only pre-existing warnings. Fixed-corpus mapping and numerical receipts remain a separate private result, not inferred from parser success. |
| LTspice ASY document persistence and GUI bundle | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-14**, after remotely merged claims `34769b9` and `0d84da9`. Imported bounded ASY definition metadata now survives Circuit JSON, GUI load/reset and undo/redo without becoming electrical parts. Every mapped ASC inherited or instance semantic-attribute loss also travels on its part, so parts/wires-only persistence cannot wash out numeric refusal. The existing GUI import picker accepts exactly one ASC plus caller-selected, unique-basename ASY files through an in-memory resolver, bounded to 256 files, 1 MiB each and 16 MiB total; it never resolves paths or network resources. | Self-authored tests retain an inherited `SpiceLine` blocker through parts/wires-only load and JSON round-trip and prove operating-point refusal; nested source metadata is independently cloned and undo/redo-safe. Import-menu reachability covers the one-ASC/count/byte/duplicate-name bounds, in-memory resolver and retained document handoff. Removing the per-part blocker fails the positive regression. Focused gate passes 57/57 and production build passes with pre-existing CSS/chunk warnings. No fake solver kind, implicit filesystem access, vendor payload, manual browser-click claim, or new electrical inference. |
| caller-supplied LTspice ASY reader | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-14.** A pure bounded Version-4 reader accepts only caller-supplied symbol text or a synchronous caller resolver; it performs no path, network, include, or code execution. For existing exact standard electrical kinds, a valid CELL definition with unique contiguous SpiceOrder pins may replace built-in geometry and provide a default Value; instance attributes take precedence and an incompatible Prefix refuses mapping. Parsed custom symbols remain explicitly unmapped while import-result `sourceSymbols` retains their definition attrs, pin graph, drawing records, provenance declaration, and instance placements. No fake native kind, automatic resolver, vendor payload, exporter, or Circuit persistence was added. | Self-authored definitions prove source-record-order-independent SpiceOrder mapping, ASY default/instance override, current import connectivity, synchronous resolver caching, custom three-pin document retention without a native part, unsafe-name non-invocation, duplicate-order/prefix/size refusals, and caller-declared rather than verified hashes. Reversing SpiceOrder fails the positive fixture. Integrated ASC/source-analysis/reachability/registration gate passes 68/68; production build passes with only the pre-existing CSS/chunk warnings. GUI/CLI bundle selection and save/load persistence of document metadata remain explicit next slices. |
| KiCad SPICE voltage-source scalar value | `/root/zenodo_access_diagnosis` (Codex Sol) | **DONE 2026-09-14 in `0cae3c2`.** Existing `VSOURCE`/`VDC`/`VSRC` symbols retain only complete finite signed decimal/exponent or SPICE-SI static values as native volts. Missing values, waveform/functions, expressions, trailing units/junk and overflow remain unmapped with their raw Value reported; no default is manufactured. | Self-authored modern-KiCad fixtures prove `0`, `-2.5`, `1.2k` and `3m`, plus five refusal forms. Integrated KiCad/export-reachability/registration gate passes 99/99 and production build passes. Exact-head CI run `34824790604` completed success before guarded fast-forward. The independently measured ltspice2kicad fixture still has detached generated pin/wire geometry; this value fix does not move or connect anything. |
| native LTspice ASC exporter | `/root/zenodo_access_diagnosis` (Codex Sol) | **DONE 2026-09-14 in `f076561`.** The shared headless/UI export registry now writes a bounded Version-4 electrical-interchange ASC for standard resistor, capacitor, finite static voltage/current source and ground-label circuits. Deterministic local labels preserve supported electrical partitions without inventing routed wires. Unknown kinds, dynamic/extra parameters, semantic blockers and unrepresentable endpoints are reported; authored layout and ground-symbol identity are explicitly not claimed. | Self-authored R/C/V/I fixture round-trips 4/4 values and all three independently computed terminal partitions with zero importer losses/unmapped parts. Registry reachability, transfer reporting, test registration and integrated ASC/source-analysis gates pass 66/66; production build passes. Exact-head CI run `34824081720` completed success before guarded fast-forward. No vendor symbols, third-party converter code or corpus payload were committed. |
| LTspice ASC source-analysis contract | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-14**, after remotely merged claim `93e6c1d`. ASC import now returns one source-name/terminal-membership record per electrical net and keeps true `.op/.ac/.tran/.dc` cards separate from retained parameter, model, and metadata directives. Only explicit `.backanno`/`.end` metadata is benign; unsupported model, temperature, function, and other directive semantics remain structured losses. Anonymous net names cannot case-fold onto any authored flag. No engine, generic adapter, exporter, automatic resolver, or external payload changed. | A self-authored paired ASC/SPICE fixture uses M90/M270/R90 orientations and signed current polarity, matches named net partitions independent of record order/label case, and reaches equal native OP topology, two node voltages, and source current. A reordered fixture proves structural comparison does not rely on source-order hashes. Collision mutation fails the authored `$asc$0` regression. Integrated ASC/PULSE/SINE/singleton/source-analysis/registration gate passes 48/48; production build passes. |
| source-declared analysis adapter | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-14**, after remotely merged claim `62dc1b3`. A reusable public adapter enumerates every imported analysis card independently and wraps only existing `Circuit.operatingPoint()`, `BoardImpl.runAc()` and `Circuit.advanceTo()` APIs. OP runs immediately even beside other cards; strict bounded DEC AC and integer-nanosecond UIC transient grids run independently. Source-condition errors, importer-fidelity blockers, canonical-mapping gaps, solver refusals, unavailable APIs and unwired integration forms remain distinct outcomes. AC refuses authored current or multiple excitations rather than dropping them. No solver or importer physics changed. | Anonymous n0/s0 identities follow source topology order without exposing names; SPICE G polarity uses its native outn/outp mapping, and topology describes actual engine grounding so independent hashes expose alias drift. Repeated AC cards retain distinct IDs. Transient success checks the public engine convergence snapshot at every sample, and an RC regression proves each UIC run starts from a fresh uncharged state. Focused adapter/registration tests pass 15/15; integrated OP/AC/SPICE gate passes 90/90 and production build passes. |
| strict SPICE Shockley diode DC exposure | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-14**, implementation landed through `494930a` after remotely merged claim `6596fbb`. Exact explicit finite `D(IS,N,RS)` reaches the native fixed-thermal DC model; omitted temperature is disclosed as analysis-adapted, while exactly matched TEMP/TNOM is accepted. Malformed/duplicate model declarations, instance tails, unsupported diode physics and mismatched temperature remain structured blockers through Circuit JSON and are refused on re-export. Existing native LED/Vf-derived export is preserved. | Board pin `e175bf4` descends from diode `daf090c` and ideal-L `9fe7ced`. Self-authored signed diode/KCL and export/re-import tests agree with ngspice at the explicit 26.8267934421 C profile. Native junction regressions and 16/16 SPICE oracle decks pass. Exact candidate `26bdb71` CI run `34805709497` passed test, interaction, KiCad-oracle and SPICE-oracle jobs. |
| imported singleton electrical nets | `/root/sol_lane_coordination` (Codex Sol) | **DONE 2026-09-13.** SPICE and LTspice ASC imports annotate only source terminals whose named electrical node has one unique member. Circuit materializes each valid annotated terminal as an independent stable net only while no resolved wire, strip or externally supplied net owns it. The opt-in annotation survives JSON; wiring wins and disconnect restores it. No ordinary unwired pin, solver, source waveform, GUI/CLI or Lite behavior changed. | Self-authored unloaded voltage sources and a dangling resistor solve with their independent nodes retained; the resistor has only the engine's gmin leakage. Export consumes `resolvedNets` and recreates the singleton membership on SPICE re-import. Duplicate annotations, net-ID collision, invalid metadata, input-net immutability, JSON round trip, connect/disconnect, external-net sync and absence of self-loop wires are covered. Focused singleton tests pass 7/7; integrated SPICE/ASC/PULSE/registration gate passes 69/69 and production build passes atop PULSE master `6f8ebf7`. |
| exact seven-argument voltage PULSE import/export | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-13**, after remotely merged claim `c196cfb`; implementation landed through `18c29bb`. ASC and SPICE voltage cards retain strict finite `PULSE(V1 V2 TD TR TF PW PER)` parameters through Circuit and SPICE export/re-import on board `041d82d`, a descendant of waveform engine `8049eff`. TR/TF/PER must be positive, TD/PW non-negative, and TR+PW+TF <= PER. Defaulted, zero-edge, extra, expression, overlap, current-wave and non-ideal variants remain explicit losses/refusals. | Focused plus integrated ASC/SINE/SPICE/EAGLE/registration gate passes 128/128 and production build passes. A self-authored imported 1 ns-edge RC compares 16 source/output observations to ngspice 42 with worst sampled output error 0.000397 V; asymmetric TR/TF mutation fails. Exact candidate `6d53e0c` CI run `34783587639` passed test, interaction, KiCad-oracle and SPICE-oracle checks. Fixed private-corpus coverage and numerical evidence are recorded separately. |
| LTspice ASC three-argument voltage SINE | `/root/sol_lane_coordination` (Codex Sol) | **DONE 2026-09-13 in `d4e2172`**, after remotely merged claims `39704e6` and `6e72ba3`. ASC and SPICE voltage cards retain strict finite three-argument `SINE(offset amplitude frequency)` through Circuit and lossless SPICE export/re-import. Defaulted/extra/non-finite/non-positive-frequency forms and current waves remain explicit losses. | Focused tests cover signed waveform/resistor-current samples against ngspice 42, refusal boundaries, export and re-import; exact-head CI run `34780541943` passed. The fixed 8,280-row private receipt records mapping and bounded generated-transient evidence separately. |
| controlled-source operating-point CLI/GUI/export exposure | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-13 in `769fe7e`**, after remotely merged claim `360974c` and polarity amendment `3e68bc4`. CUI pins board `51c3c91`, exposes the engine's ideal E/G scope and supported kinds in `bwc op` and the existing Instruments panel, and exports only explicit finite ideal E/G cards. SPICE G first-to-second output current now maps to native `outn`→`outp`; E polarity is unchanged. Missing/non-finite gain or gm and any declared non-ideal rail/output/current-limit field are named export skips. | A self-authored imported E/G deck solves through the shipping CLI, preserves graph/parameters on export→import, and matches ngspice for signed nonzero node voltages, controlled-source currents, resistor current and KCL. Reverting the G mapping reverses the named regression. Integrated hierarchy/EAGLE/ASC/E/G/registration gate: 211/211 green; production build green. Exact-head CI `34777516098` green, including full tests, SPICE/KiCad oracles and the generic browser interaction gate. The controlled OP panel itself has source-level/unit reachability coverage, not a dedicated browser click smoke. No Lite package/deployment claim. |
| EAGLE unknown electrical-pin semantic-loss guard | `/root/zenodo_access_diagnosis` (Codex Sol) | **DONE 2026-09-13**, after remotely merged claim `a4980c7`. Unknown mapped-part pinrefs and pinrefs dropped because the engine model is narrower now retain source/net context as structured semantic losses. Existing warnings remain for display, while informational/geometry warnings are not promoted. No mapping or solver behavior changed. | Self-authored unknown-pin plus narrowed-model positives; shipped CLI and GUI analysis adapter both refuse before engine invocation. Focused suites pass 19/19. The fixed private 254-case rerun completes 254/254: 6,602 unknown + 26 narrowed-terminal losses across 220 files; all 37 formerly analysis-unblocked affected files now have blockers. Another 2,959 warnings remain warning-only. Structural denominators are unchanged; 0 simulations/numerical comparisons. |
| LTspice ASC capacitor/current-source extension | `/root/sol_lane_coordination` (Codex Sol) | **DONE 2026-09-13**, after remotely merged claim `dc196bd`. Added only provenance-backed standard `cap` and static `current` symbol rules. Capacitors retain order 1/2 as `a/b`; LTspice current order 1→2 maps to the established native `neg`→`pos` contract. Mirrors, dynamic/semantic attributes and unverified symbols remain loud losses or unmapped. | Rotated 2 mA source plus 1 kOhm load produces −2 V and signed KCL, independently matching ngspice 42 voltage/resistor current. A 10 µF parallel capacitor is zero-current in the native DC operating point while its divider remains 4 V/2 mA. Focused importer/reachability/registration suites pass 32/32 and production build passes. The fixed 8,280-row private census grows from 28 to 42 lossless mapped inputs; that is mapping reachability, not 42 numeric oracle passes. |
| KiCad one-level hierarchy import | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-13.** Modern KiCad import accepts an explicit map of direct basename-only child sheets. Component/net identity is sheet-UUID scoped; local and hierarchical names remain instance-local, exact parent sheet pins bind child hierarchical labels, and only global/power names cross all sheets. Missing, unsafe, ambiguous, deep and cyclic inputs are structured semantic losses that block numeric analysis while retaining the safe partial display. The existing API, `bwc` CLI and multi-file GUI picker share the same resolver; it performs no file/network reads. | Self-authored repeated-child parent/child fixtures preserve the three-net partition through `Circuit` save/load and use separate display offsets. Removing instance scope makes the positive topology regression fail. Focused importer/registry/OP/report suites pass 149/149 and production build passes. The external recovered Water Sump Pump root now imports 86 mapped parts, 102 wires and 35 nets from two children, with 7 components explicitly unmapped and 0 hierarchy losses. Import/connectivity evidence only: 0 simulations and 0 numeric oracle comparisons. |
| EAGLE exponent-form passive value round-trip | `/root/zenodo_access_diagnosis` (Codex Sol) | **DONE 2026-09-13**, after remotely merged claim `82681d3`. `parseEagleValue` accepts a complete decimal exponent grammar emitted by the existing exporter while incomplete exponent strings remain invalid. No exporter, pin mapping, or solver behavior changed. | Self-authored `1e-9` and uppercase `2.2E-6` positives plus malformed `1e` negative; focused EAGLE import/round-trip suites pass 26/26 with the real bw-board sibling. The fixed private 254-case corpus rerun is recorded separately. |
| static operating-point GUI visibility | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-13.** The existing Instruments simulation controls now run the engine-owned one-shot DC operating point and display convergence, supported scope, C/source semantics, node voltages and signed terminal currents. Import `unmapped[]`/`losses[]` become persisted analysis blockers; a blocked import shows a refusal without calling the engine. No live transient state is adopted. | Actual engine RC action returns 6 V / 2 V, 2 mA and C-open while the before/after board snapshot stays equal. Self-authored `wavefile=` loss preserves its source card through save/load and refuses pre-engine; unmapped LM193-style input is also blocked. Focused suites pass 39/39 and production build passes. |
| static operating-point CLI reachability | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-13.** `Circuit.operatingPoint()` is a thin engine proxy and `bwc op` imports a circuit, refuses any unmapped or semantic-loss input, and prints the engine's independent static-DC voltages and signed terminal currents without adopting them into transient state. The pinned engine is the landed API SHA. | Self-authored RC deck solves to 6 V / 2 V and 2 mA with the capacitor open; external `wavefile=` is refused before simulation. Focused model/import/registration suites pass 86/86 and production build passes. |
| SPICE external-waveform semantic loss | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-13.** Independent V/I cards using `wavefile=` remain partially importable at the existing fixed fallback, but now emit a loud warning and a structured `losses[]` entry retaining the full logical source card, reason, and fallback. `bwc info` displays the loss, and both numeric-oracle re-import paths refuse lossy imports before simulation. No waveform file is read or executed; numeric DC/SINE/PULSE paths remain loss-free. | Self-authored nonexistent-file positive and three supported-form negatives; focused importer/corpus/reachability suites pass 62/62 and the existing SPICE oracle passes 16/16 supported decks. The actual local `wavein.net` remains 2 parts/1 wire/0 unmapped but is now explicitly 1 semantic loss and therefore not simulation/oracle evidence. |
| single-element SPICE dispatch | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-13.** A one-element file is recognized as SPICE only when it also has both a recognized analysis/model card and an exact `.end`; one-card fragments missing either marker remain refused, and structured KiCad `(export ...)` still wins before SPICE. | Self-authored `.net` fixture, two near-miss negatives, genuine KiCad negative, and shipping `bwc info`; focused suites 53/53 pass. Symbench dispatch is now 4,342/4,342 `.net` files to SPICE, with the actual `wavein.net` importing 2 parts/1 wire/0 unmapped; 145 incomplete `.cir2/.cir3` files remain unrecognized. Dispatch/import evidence only: waveform semantics are not modeled and 0 simulations/0 numeric comparisons were run. |
| controlled-source slug-coverage CI repair | `/root/sol_lane_coordination` (Codex Sol) | **DONE 2026-09-13.** The reasoned coverage exceptions now record `vcvs`/`vccs` as importer-only engine-native primitives with explicit terminal contracts and deliberately no UI sidecar/palette entry. No production behavior changed. | Exact prior-head CI failure was confined to two stale-slug assertions; focused slug coverage and SPICE integration suites pass after the test-only correction. |
| SPICE independent-current polarity contract | `/root/sol_lane_coordination` (Codex Sol) | **DONE 2026-09-13.** SPICE positive I-card flow (first node to second) now maps symmetrically to bw-board positive `isource` flow (`neg` to `pos`) on import and export. Source magnitude stays positive; V-source semantics and engine code are unchanged. | Both card orientations solve through `Circuit.fromJSON` to the analytical -2 V/+2 V results for 2 mA through 1 kOhm, satisfy KCL, and preserve topology/direction on export/import. Focused SPICE suites: 52/52 pass; production build passes. |
| KiCad legacy verified rescued resistors | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-13.** `R-RESCUE-<project>` maps to a resistor only when its exact supplied library definition is exactly passive pins 1/2; the original libsource is retained. An extra-pin definition is refused, and no generic suffix or comparator mapping was added. | Self-authored positive/ambiguous-negative fixture and shipping CLI path; focused merged-head suites 107/107 pass. Both local PySpice legacy schematics now map 12/13 placements (three rescued resistors each), retain all 14/14 KiCad-exported SPICE topology partitions, and leave only LM193 explicitly unmapped. Import evidence only: 0 simulations and 0 numeric oracle comparisons. |
| KiCad legacy hidden-definition lookup | `/root/schematic_corpus_import` (Codex Sol) | **DONE 2026-09-13.** Cache-library lookup now accepts the format's exact leading-`~` hidden-symbol spelling only after exact-name lookup, restoring rescued power-symbol pin geometry without fuzzy symbol matching. | Self-authored connected-rail and near-name negative fixtures plus shipping `bwc info`; focused suites 74/74 pass. Both local PySpice KiCad legacy schematics match their independent KiCad-exported SPICE topology: 2/2 files, 14/14 multi-node partitions. This is import topology evidence only: 0 simulations, and unsupported comparator/rescued resistor mappings remain reported. |
| controlled-source terminal contract | `/root/sol_lane_coordination` (Codex Sol) | **DONE 2026-09-13.** Core `vcvs`/`vccs` parts now retain bw-board's `outp/outn/inp/inn` contract through SPICE import and `Circuit.fromJSON`; stale `a/b` input remains a loud rejection. No solver or importer-card mapping changed. | Focused Node suite: 105/105 pass. The reviewed private PhyChip case now reaches all three finite comparisons on clean bw-board `838492f`; two agree and the resistor-current observable exposes a separate sign-orientation manifest correction. |
