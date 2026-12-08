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
| preview | `svg.js` | Deterministic top-down SVG (placeholder faces). |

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

Rigid wires are 2..7 studs with a stud at every point they cover. Flexible
jumper leads join any two studs. Clip leads attach bench instruments and
breadboard bridges on top of a stack.

### Algorithm (`layout.js`)

1. **Order:** the supply first, then repeatedly the part that shares the most
   nets with parts already placed.
2. **Beam search** (width 6): for every layout in the beam, all legal
   placements of the next part are enumerated (point × rotation × level).
   Each gets a cheap score: stacking onto its own net is a bonus, the distance
   to each net's existing points is a cost, and so is crowding a terminal
   whose net still has parts to come. The best 10 are then placed for real,
   their joins routed, and the whole layout re-costed.
3. **Routing:** A* over (point, level used there). One move lays one straight
   wire at one level. It costs one piece, plus its spacers, plus a little per
   level. The heuristic is a lower bound on the wire count. A jumper lead is
   the fallback, and it is priced high enough that it only appears when the
   plate is truly blocked.
4. **Clips:** each clip goes on top of a stud of its net. If every such stud is
   covered, a wire runs out to an open point and the clip goes there.
5. If the beam dies, the search retries on the next plate size: 10×7, 14×10,
   then 20×14.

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

- Faces: one per catalogue module (`allModules()` lists them), in our own style.
- Interactive editor view and simulation on the plate (nets are already exact).
- Behavioural sound modules (melody / siren / sound effects), written from
  public datasheets and with our own tunes.
