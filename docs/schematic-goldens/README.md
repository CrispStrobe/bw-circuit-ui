# Schematic goldens (C2 quality panel, oracle O3)

Hand-designed reference drawings: for one corpus circuit, what a competent
person would draw for the SAME netlist. They exist so the gap between the
auto-layout and a human drawing can be measured by structure, not by pixels.
See `docs/SCHEMATIC-READABILITY-PLAN.md` (Oracles O3, Corpora C2).

The plan says goldens would be drawn in KiCad as `.kicad_sch`. These are
JSON instead, in the app's own sheet coordinates and symbol set, so the
comparator needs no importer and the renderer draws the same artwork as the
app. Converting them to `.kicad_sch` later is possible; nothing here depends
on it.

## Tools

```
node scripts/golden-check.mjs              # every golden must be electrically equivalent; exit 1 otherwise
node scripts/golden-check.mjs --mutate move-wire-end|drop-junction|rotate-symbol|relabel|short [--verbose]
                                           # applies one in-memory defect per golden; exit 0 only if ALL are caught
node scripts/golden-render.mjs [--out DIR] [--no-auto] [files]
                                           # golden SVG/PNG + the current auto-layout beside it
```

Corpus root: `--dir`, else `$EXAMPLES_DIR`, else
`../lite-work/overlay/scratch-gui/examples` relative to this repo.

## File format: `<example>.<variant>.golden.json`

`<variant>` is the circuit file's basename without `.json`
(`circuit`, `circuit.arduino-uno`, ...). Coordinates are sheet px, y down,
the same space `projectSchematic` uses.

| key | meaning |
|---|---|
| `format` | `"bw-schematic-golden/1"` |
| `source` | `{corpus, path, sha256}`: circuit path relative to the examples root and the sha256 of its bytes. The check fails if the file moved. |
| `stratum`, `why` | C2 stratum (1 analog loop, 2 MCU + 1-3 peripherals, 3 LED/segment bank, 4 I2C/SPI + pull-ups, 5 discrete logic, 6 dense bus machine) and why this circuit represents it |
| `sheet` | `{x, y, width, height}`: the drawing's extent (renderer viewBox) |
| `symbols[]` | one per drawn part, `id` = circuit part id; `kind`; `x, y` = symbol origin; `rot` in {0, 90, 180, 270}, clockwise on screen (SVG `rotate`); optional `mirror: true` (x -> -x, applied BEFORE rotation); optional `pinLayout` (below); optional `textSide` (render hint only); `pins[]` = `{name, x, y}`, the sheet position of every pin the app draws for this part |
| `omitted[]` | `{id, kind, reason}` for vcc/gnd parts not drawn as symbols (they become power ports). Only vcc/gnd parts may be omitted. |
| `wires[]` | `{netId, points: [[x,y], ...]}`: one orthogonal polyline each |
| `junctions[]` | `{x, y, netId}`: a dot at every T / 3-way meeting, never at a crossing |
| `powerPorts[]` | `{kind: 'gnd'|'vcc', name, x, y, rot, netId}`: a local supply symbol attached at a pin or a wire end. Ports with the same `kind`+`name` are one net. `rot` 0 = vcc bar up / gnd bars down. |
| `netLabels[]` | `{text, netId, x, y, side}`: only for buses and genuinely long runs, named from pins (`A0`, `D7`, `/RD`). Same text = same net. `(x, y)` must lie on copper or a pin; `side` is where the text extends (render hint). |
| `notes` | free text: the drawing choices and every deviation from the conventions |

`pinLayout` (generic labelled boxes only): `{left: [name|null, ...], right: [...]}`
re-orders the SAME pins the app draws onto the box's two sides, on the
projection's 18 px pitch, `null` = empty slot. Slot `i` of `n = max(len(left), len(right))`
sits at local `y = (i - (n-1)/2) * 18`, `x = -30` (left) / `+30` (right); the
box half-height is `max(20, (n-1)*9 + 16)`, as in `schematic-svg.js`. This is
how a person places an MCU's supply pins at the top/bottom and a bus in bit
order; a symbol with bespoke art cannot be re-pinned.

`netId` tags everywhere are the engine's `resolvedNets` ids. They are
METADATA for comparators: the checker never connects anything through a
tag, it recovers connectivity from geometry and then verifies every tag.

### Pin geometry: where it comes from

Pin-local offsets are NOT redefined here. `golden-check.mjs` runs
`projectSchematic(c.parts, c.resolvedNets)` (exactly as
`scripts/schematic-readability.mjs` loads circuits) and takes each symbol's
pins as `pin - symbol origin`. That reuses the app's three rules at once:
which terminals are visible (`connectedTerms`), art `anchors` (transistor,
gate, pot, SPDT), and the `artReachesPins` ruling that sends a part to the
generic box. The golden then applies mirror -> rot -> translate. The only
golden-side pin geometry is `pinLayout`, documented above.

## What the checker proves (all fatal)

- `sha`: the source file is byte-identical to what was drawn.
- `sym`: every part the projection draws is drawn, except vcc/gnd posts.
- `pin`: every stored pin is where placement + mirror + rot puts it, and the
  golden draws exactly the app's pin set for that part.
- `geo`: orthogonal, no zero-length or collinear-overlapping segments, no
  dangling wire end, no wire through a pin, no wire through a symbol body,
  a dot at every T and every point where 3+ conductors meet, no dot where
  fewer than 3 meet, ports and labels touch copper.
- `net`: geometric connectivity (shared wire vertices; T only with a dot;
  ports by kind+name; labels by text) partitions the live drawn pins exactly
  as `resolvedNets` does: no split, no merge, no live pin unconnected, no
  dead pin connected. "Live" = the pin's net has >= 2 terminals on
  electrical parts (breadboards and meters excluded, as in the projection).
- `pwr`: gnd ports only on a gnd part's net or on the implicit-ground net
  (a vsource `neg` net when the circuit has no gnd part, the projection's
  rule restated); vcc ports only on a net holding a vcc part; every undrawn
  vcc/gnd part's net carries a port of its kind.
- `tag`: every wire, junction, port and label `netId` equals the net its
  geometry lands on.

It does NOT check text placement (names, values, labels overlapping
copper or each other); the PNGs are reviewed by eye for that.

## Drawing conventions (deviations go in `notes`)

Supply at top, ground at bottom, as local ports at pins rather than routed
rails; signal flow left to right; series chains collinear; two-terminal
parts between a rail and a node vertical; MCU/IC in the middle with
peripherals on the side of the pin they use, in pin order; no wire through a
body or a foreign pin; a dot at every T, none at a crossing; names and values
off copper; net labels only for buses or long runs, named from pin names.

## Panel (batch 1)

| stratum | golden | circuit |
|---|---|---|
| 1 | `38-npn-switch.circuit` | low-side NPN switch with LED load and push-button base drive |
| 1 | `47-battery-led.circuit` | battery + R + LED, no gnd part (implicit ground) |
| 2 | `01-blink.circuit.arduino-uno` | one pin -> R -> LED |
| 2 | `10-motor-speed.circuit.arduino-uno` | pot into A0, PWM -> NPN -> motor with flyback diode |
| 3 | `disp-sevenseg.circuit` | MCU -> 7 resistors -> seven-segment |
| 3 | `arduino-05-arrays.circuit` | six LED+R rows on D2..D7 |
| 4 | `74-ammeter.circuit` | I2C LCD + pull-ups, shunt ammeter loop |
| 4 | `55-oled-hello.circuit.arduino-uno` | I2C OLED + pull-ups |
| 5 | `pc28-logic-interlock.circuit` | two switch/pull-down inputs -> AND gate -> LED |
| 5 | `pc90-74hc08-and-gate.circuit` | DIP switch -> 74HC08 package, unused inputs grounded |
| 6 | `z80-bench.circuit` | Z80, ROM, RAM, ACIA, 2x 74HC00 |
| 6 | `eater6502-blink.circuit` | W65C02, ROM, RAM, VIA, 2x 74HC00, 8-LED bank |
