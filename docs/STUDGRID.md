# Stud Grid — circuits on a press-stud plate

**Working name.** "Stud Grid" lives in one constant (`STUDGRID_NAME` in
`src/model/studgrid/catalogue.js`) until the product name is chosen.

## What it is, and what we may use

A press-stud electronics kit has three parts: a base plate with a square grid
of studs, modules that carry a snap at each terminal, and modules that stack
on each other's snaps. The mechanism is off-patent. Other kits' **names, part
codes and artwork are trademarks and trade dress**, and they are not off-patent.
So this system uses

- our own name, our own part codes (`R`, `LED`, `QN`, `W3`, …, see the
  catalogue), and our own faces;
- a generic grid and generic stacking, which any compatible kit shares.

Facts are free to use: pinouts, what a melody IC does, a module's electrical
behaviour. Copying text, artwork or ROM contents is not. Behavioural models
written from datasheets and measurements are fine.

## The converter

`convertToStudGrid(parts, resolvedNets, {vcc})` → `{ok, layout, bom, verification, reasons}`.

| stage | module | does |
|---|---|---|
| parts | `extract.js` | Maps each part to a plate module, a clip-on instrument, or a breadboard bridge. Merges `vcc`/`gnd` posts into one supply and one ground node, and adds a battery module for them. |
| layout | `layout.js` | Beam search over placements, A* wire routing, clips. |
| verify | `verify.js` | Independent judge: rebuilds every cell and net from the piece list. |
| preview | `svg.js` | Deterministic top-down SVG: each piece a rimmed plate with its schematic symbol printed on it. |

### Physical rules (`board.js`, re-checked by `verify.js`)

The plate is W × H points × 4 levels. Each (point, level) cell is empty, a stud
(it carries a net) or a body.

1. One thing per cell.
2. One net per point. Everything stacked on a point touches, so two nets on one point is a short.
3. A stud at level L needs levels 1..L-1 at its point to be studs. Inert
   **spacers** fill the gaps. A stud never stands on a body.
4. A body at level L can bridge over lower things, but nothing may snap above
   it at that point.
5. Diagonal edges (the transistor chevrons) claim the unit square they cross,
   so two diagonals cannot cross each other.

Rigid wires come in two kinds. A **bus wire** (`wire2`..`wire7`) has a stud at
every point it covers, so it can be tapped anywhere but crosses nothing. A
**bridge wire** (`bridge3`..`bridge7`) has studs at its two ends only; the
points between are body, so it passes one level above whatever lies there,
other nets included. That is how one net crosses another. Flexible jumper
leads join any two studs and are the last resort. Clip leads attach bench instruments and
breadboard bridges on top of a stack.

### Algorithm (`layout.js`)

1. **Order:** the supply first, then repeatedly the part that shares the most
   nets with parts already placed.
2. **Beam search** (width 8, within 3 points of what is placed; a circuit that still needs a jumper is searched again at width 12 and the cheaper layout kept): for every layout in the beam, all legal
   placements of the next part are enumerated (point × rotation × level).
   Each gets a cheap score: stacking onto its own net is a bonus, the distance
   to each net's existing points is a cost, and so is crowding a terminal
   whose net still has parts to come. The best 4 are then placed for real,
   their joins routed, and the whole layout re-costed.
3. **Routing:** A* over (point, level used there). One move lays one straight
   wire at one level. It costs one piece, plus its spacers, plus a little per
   level, and steeply more from level 3 up (towers of wires on wires are hard
   to build and hide the parts). Parts and rigid wires use levels 1–3 only:
   level 4 is kept for jumper ends and clips, so a point a piece has capped
   can always still take a jumper. The heuristic is a lower bound on the wire count. A jumper lead is
   the fallback, and it is priced high enough that it only appears when the
   plate is truly blocked.
4. **Clips:** each clip goes on top of a stud of its net. If every such stud is
   covered, a wire runs out to an open point and the clip goes there.
5. If the beam dies, the search retries on the next plate size: 10×7, 14×10,
   then 20×14. A plate that succeeded but needed a jumper also gets one try
   on the next size, and the cheaper layout is kept.

A point carries one net at every level, so a bus wire cannot cross anything;
a bridge wire, a part body or a jumper lead gets one net past another. The
router considers bus and bridge spans at every level (a bridge costs a little
more, because it cannot be tapped). Two rules keep bridges from stranding
anything:

- A bridge passes over points of FINISHED nets only (every terminal placed
  and joined, and no clip still to come), or over empty points. A stud under
  a bridge body can never be reached from above.
- Rarely a later part still lands under a bridge where nothing can reach it.
  A circuit that then fits no plate is laid out once more with bridges over
  finished nets only.

The beam also looks ahead: for every part still to come, the nets it shares
with what is placed must border one common free region of the plate; a
layout that walls such a part in is charged now, not two parts later.

The jumper count is mostly a property of the PLACEMENT. `scripts/studgrid-metrics.mjs` measures
it (with tower height, buried parts and time) over a corpus sample; use it to
judge any change to the costs, not one screenshot.

Same circuit, same layout: every tie-break is explicit.

**Why trust it:** `verifyLayout` was written from the rules above, not from
the searcher. It shares only the catalogue geometry. A layout it rejects is
reported as stage `verify`, never as a success. The tests feed it hand-built
shorts, opens, unsupported studs and off-plate pieces, and expect each one to
be caught.

### Scope

- **Plate modules:** 2-lead parts (R, C, diodes, LEDs, switches, sensors,
  sound, motor, meters, batteries), 3-lead parts (BJTs, MOSFETs, pot, SPDT
  slide), relay, transformer, RGB LED. Every DIP ≤ 16 pins with a breadboard
  footprint becomes a **carrier** shaped like the chip: pin 1 top-left, down
  the left column and up the right. The plastic is a U that joins the columns
  only at the notch, so the middle column stays open and wires can cross the
  chip.
- **Clip-on instruments:** oscilloscope, function generator, logic and field
  probes, and AC signal sources.
- **Breadboard bridges:** one off-plate part (an Arduino, a display) with at
  most 6 connected leads goes on a breadboard beside the plate, joined by
  bridge leads. Anything bigger stays a breadboard circuit.

## Running it

```
node scripts/studgrid-convert.mjs --circuit <circuit.json> --out DIR
node scripts/studgrid-convert.mjs --examples <brickwright checkout> --out DIR
EXAMPLES_DIR=<brickwright checkout> node --test test/studgrid.test.js
```

### Supplies (ruling 2026-12-08)

A plate uses supplies a builder can buy. 1.5, 3, 4.5 and 6 V are AA packs
(1–4 cells), 9 V is a 9 V block, and 5 V is a USB supply module. Any other
voltage runs on the NEAREST pack: 3.3 V on 2×AA, 12 V on the 9 V block. That
change is never silent: it is listed in `netlist.voltageChanges`, printed on
the pack ("circuit: 3.3 V") and shown in the Plate view. The round trip and
the equivalence check use the plate's voltages, so a plate still compares
cleanly with its original; the effect of the change itself shows in
`supplySwap`.

### Preview

Every piece is a plate in its category colour with a light rim, metal snaps
exactly over the plate's holes, and the part's standard symbol printed in
white, with traces from the symbol's leads out to its snaps. The symbol is the
Schematic view's own (`schematic-symbols.js` `shapeFor`), fitted to the snaps
by a similarity transform, so plate and schematic always show the same symbol.
Snaps are drawn at their grid point at every level: height shows only as
shadow depth and a "▴n" tag. Names are short human labels where the circuit
has them ("r1", "TUNE") and designators from our part codes otherwise (R2,
QN1). Own colours and codes throughout; no other kit's markings.

## Checking a plate with the circuit tools

`verifyLayout` proves the plate CONNECTS the right terminals.
`scripts/studgrid-equivalence.mjs` proves it BEHAVES the same:

1. **Rebuild** (`roundtrip.js`): the plate becomes an ordinary circuit.json
   whose wires come from plate geometry only (stacked studs, wire studs,
   jumper ends, clips), never from the original netlist. The few joins that
   are conventions and not pieces (the ground reference post, `earth`
   markers, optical paths) are listed as `conventionJoins`.
2. **Engine transient**: the original, with its supply posts swapped for the
   same battery module, and the rebuilt plate run side by side. At 1, 10 and
   100 ms every shared terminal's voltage and every part current must agree to
   1e-6 relative (+1 µV / 1 nA). The post→battery swap alone shifts a
   transient by parts in 1e5, so it is reported separately (`supplySwap`).
3. **Strict DC operating point** with `junctions: 'engine'` (vf-only LEDs
   solved with the engine's own calibrated card), and the KCL conservation
   audit on the plate's solution.
4. **ngspice** (`--ngspice`): the plate circuit goes through the shipping SPICE
   exporter and `scripts/spice-oracle.mjs`'s `judgeCase`.

`studgrid-convert` also writes `<name>.plate-circuit.json`, so every `bwc`
instrument (`op --kcl --derive-junctions`, `measure`, `dc-sweep`,
`convert --to spice`, `render`) runs on a plate directly. Pass `-o` to
`bwc convert`: without it, the deck is written next to its input.

```
node scripts/studgrid-equivalence.mjs --circuit <circuit.json> --ngspice
node scripts/studgrid-equivalence.mjs --examples <brickwright checkout> [--ngspice]
```

## Next

- Large circuits (40+ parts) still need many jumpers and several seconds; a
  size limit that sends them to the breadboard instead may be the honest
  answer.

## In the designer

The Plate view converts in a module worker (`studgrid/client.js` +
`worker.js`), so the page stays live during a multi-second layout. The client
sends plain parts and nets plus the part sidecars they use (the parts registry
is filled at runtime on the main thread). Where no worker can run, the same
conversion runs on the main thread; `data-studgrid-engine` on the panel says
which one did.
- Interactive editor view and simulation on the plate (nets are already exact).
- Behavioural sound modules (melody / siren / sound effects), written from
  public datasheets and with our own tunes.
