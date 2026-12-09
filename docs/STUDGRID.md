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
| parts | `extract.js` | Maps each part to a plate module, a clip-on instrument, or a chip on the breadboard. Merges `vcc`/`gnd` posts into one supply and one ground node, and adds the kit's battery holders for them (the wall plug on request). |
| layout | `layout.js` | Beam search over placements, A* wire routing, clips. |
| verify | `verify.js` | Independent judge: rebuilds every cell and net from the piece list. |
| preview | `svg.js` | Deterministic top-down SVG: each piece a rimmed plate with its schematic symbol printed on it. |

### Physical rules (`board.js`, re-checked by `verify.js`)

The plate is W × H points × 5 levels. Each (point, level) cell is empty, a stud
(it carries a net) or a body.

1. One thing per cell.
2. One net per point. Everything stacked on a point touches, so two nets on one point is a short.
3. A stud needs support. Either everything below it at its point is studs
   (**single snaps**, one-stud conductors, fill the gaps; the code calls them
   spacers), or it **rests on a body**: the
   cell just below is a part's plastic and there is no stud under that
   plastic. A point's studs are therefore one unbroken column.
4. A body at level L may pass over lower things, but nothing may snap into it
   from below.
5. Diagonal edges (the transistor chevrons) claim the unit square they cross,
   so two diagonals cannot cross each other.
6. **Nothing lies along a part** (didactic rule, ruling 2026-12-08): a piece
   stacked over a part shares at most ONE point with it, a stud stacked on one
   of its studs or a bar crossing its middle. A bar laid on a battery holder,
   or a resistor stacked on a resistor, would hide it.

Wires are the kit's bars (`wire2`..`wire7`), a stud at every point. A bar
crosses another net the way a builder does it: raised on pins, with its stud
resting on the middle of a part (rule 3). It can never cross another bar or a
stud. Flexible jumper leads join any two studs and are the last resort. Clip
leads attach bench instruments, and snap-to-pin leads the breadboard, on top
of a stack.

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
   to build and hide the parts). Parts and rigid wires use levels 1–4 only:
   level 5 is kept for jumper ends and clips, so a point a piece has capped
   can always still take a jumper. The heuristic is a lower bound on the wire count. A jumper lead is
   the fallback, and it is priced high enough that it only appears when the
   plate is truly blocked.
4. **Clips:** each clip goes on top of a stud of its net. If every such stud is
   covered, a wire runs out to an open point and the clip goes there.
5. If the beam dies, the search retries on the next plate size: 10×7, 14×10,
   then 20×14. A plate that succeeded but needed a jumper also gets one try
   on the next size, and the cheaper layout is kept.

A point carries one net, so a bar gets one net past another only by resting
on a part's middle; a part body passing over lower pieces, or a jumper lead,
are the other ways. A stud resting on plastic is priced a little (it covers
part of a face). A clip goes on last, so no plastic may cap the only stud of
a net that still needs one.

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
  sound, motor, meters), 3-lead parts (BJTs, MOSFETs, pot, SPDT slide),
  relay, transformer, RGB LED, the battery holders and the wall plug.
- **Chips go on a breadboard.** The kit has no IC pieces (no 555, no LM386),
  so a chip, and any other part with no plate module (an Arduino, a display),
  sits on one small breadboard beside the plate. Each net it shares with the
  plate gets ONE snap-to-pin lead, snap on a stud, pin in the chip's column;
  pins of that net on the breadboard are joined there with jumpers. Up to 3
  such parts and 16 leads; anything bigger stays a breadboard circuit.
- **Clip-on instruments:** oscilloscope, function generator, logic and field
  probes, and AC signal sources.
- **Sound modules:** a melody module (`MEL`, 2 × 2: + and − down one edge,
  OUT beside +) and a sound-effect module (`SFX`, 3 × 2: +, OUT, − along the
  front, the effect selects S1 and S2 at the back corners). With S1 and S2
  open the sound-effect module is the siren; tied to + they pick the other
  three effects. Both behave as the engine's behavioural models
  (`bw-board` `devices/audio-parts.js`: written from the public datasheets,
  the tune a public-domain melody written out note by note, no chip ROM),
  and both drive a speaker or piezo from OUT. In the palette they are
  "Melody module" and "Siren module"; plate codes and faces are our own,
  and no chip marking is printed on the plate.

### Size limit

A plate is a build, not a puzzle. `STUDGRID_LIMITS` (in
`src/model/studgrid/index.js`, one named constant) says where it stops:

| limit | value | checked |
|---|---|---|
| `maxModules` | 40 plate modules (parts and the supply holders added for them) | before the layout search, so a big circuit costs nothing |
| `maxJumpers` | 12 flexible jumper leads | after the layout |

The owner set these values (2026-12-09), up from the first measured 32 / 8.
A circuit over either limit is refused with stage `size` and a plain reason
("41 plate modules; a plate stays easy to build up to 40"). The Plate view
says the circuit stays on the breadboard, and why. Both numbers can be
overridden per call (`opts.limits`), and they should be re-measured when the
layout costs change.

The corpus benches between 31 and 40 modules, converted with these limits
(lite-work, distinct circuits; Node, `nice -n 19` on a busy machine; in the
designer the conversion runs in a worker, so the page stays live):

| bench | modules | result | jumpers | time |
|---|---|---|---|---|
| lab-opamp-key-finder-leds | 32 | plate | 3 | 6.8 s |
| lab-clap-toggle-relay | 34 | plate | 9 | 15.7 s |
| lab-trip-wire-siren | 36 | plate | 12 | 27.0 s |
| lab-opamp-binary-counter | 37 | refused: 13 jumpers | — | 15.6 s |
| lab-barrier-counter | 40 | plate | 8 | 22.3 s |

Below 30 modules a layout needs at most 5 jumpers and a few seconds.

## Running it

```
node scripts/studgrid-convert.mjs --circuit <circuit.json> --out DIR
node scripts/studgrid-convert.mjs --examples <brickwright checkout> --out DIR
EXAMPLES_DIR=<brickwright checkout> node --test test/studgrid.test.js
node scripts/studgrid-precompute.mjs --examples DIR --out DIR   # see "Precomputed plates"
```

### Supplies (ruling 2026-12-08)

A plate uses the kit's supplies: battery holders for 2×AA (3 V) and 3×AA
(4.5 V), up to three in series (two 3×AA = 9 V, 3×AA + 2×AA = 7.5 V), and the
wall plug, a larger two-column piece, for 5 V. No 9 V block, no single cell,
no USB box. Batteries come first: a 5 V circuit runs on 3×AA (4.5 V), and the
wall plug is used only when the caller asks (`wallPlug: true`). The holders
take alkaline cells (1.5 V) or rechargeable NiMH cells (1.2 V), never mixed in
one chain; NiMH is chosen only where it is exact and alkaline is not, so
2.4 V runs on 2×AA NiMH and 3.6 V on 3×AA NiMH (green cells on the plate). Any
other voltage runs on the NEAREST alkaline combination: 3.3 V on 2×AA. A single cell
(under 2 V) is never swapped for a holder: in the circuits that have one it is
what is studied (a cell under test, a reference, the weak source next to a
strong one), so it stays off the plate and clips on with leads. That change is never silent: it is listed in
`netlist.voltageChanges`, printed on the holder ("circuit 3.3 V") and shown in
the Plate view. A source built from several holders keeps its id on the first
one; `netlist.chains` lists the rest for the round trip. The round trip and
the equivalence check use the plate's voltages, so a plate still compares
cleanly with its original; the effect of the change itself shows in
`supplySwap`.

Supply posts get one holder per post voltage, to one ground, in each
electrical circuit of the canvas (see "Several circuits on one canvas").

### Preview

Every piece is a plate in its category colour with a light rim, metal snaps
exactly over the plate's holes, and the part's standard symbol printed in
white, with traces from the symbol's leads out to its snaps. The symbol is the
Schematic view's own (`schematic-symbols.js` `shapeFor`), fitted to the snaps
by a similarity transform, so plate and schematic always show the same symbol.
Snaps are drawn at their grid point at every level: height shows only as
shadow depth and a "▴n" tag. A label goes in the gap between the printed
symbol and the plate's rim, on whichever side has more room, so it never
covers the symbol; the pot gets an in-line symbol of its own (resistor through
the wiper stud, tap arrow beside it). Chips appear on a breadboard drawn
beside the plate, each lead in its own colour from stud to pin. Names are short human labels where the circuit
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

- Own tunes for the melody module: the engine's model plays one fixed
  public-domain melody. More tunes (ours) need a `tune` parameter on the
  bw-board model, outside this repository.
- Chips are not plate pieces: a plate edit cannot add a chip. Add it in the
  realistic view; it goes on the breadboard beside the plate. The parts
  palette on the Plate view lists only parts that have a kit piece.

## In the designer

The Plate view converts in a module worker (`studgrid/client.js` +
`worker.js`), so the page stays live during a multi-second layout. The client
sends plain parts and nets plus the part sidecars they use (the parts registry
is filled at runtime on the main thread). Where no worker can run, the same
conversion runs on the main thread; `data-studgrid-engine` on the panel says
which one did.

### Precomputed plates

A 40-module bench takes up to ~27 s to convert. Gallery examples do not change
between releases, so they are converted ahead of time and the Plate view shows
them at once. Only circuits the user built or changed convert live.

**Key.** `plateCacheKey(parts, nets, opts)` (`studgrid/precomputed.js`) hashes
exactly what the converter consumes, in the order it consumes it. Part and net
order decide net numbering and tie-breaks, so they are not sorted. The hash
covers:

- the plain parts the client posts to the worker: id, kind, params, label,
  declName, terminals;
- each net's terminals, but not the net's id, which is only a name and never
  reaches a layout;
- the options (`vcc`), `STUDGRID_LIMITS`, and `STUDGRID_CONVERTER_VERSION`.

Keys look like `sg1-0123456789abcdef` and are safe to use as file names.
`plateInput(circuit)` gives the input the Plate view converts. Hosts and
scripts use it so that their keys match the designer's. Moving a part on the
canvas keeps the key. Changing a value, a label, a wire, a seat that changes a
net, or a part changes it.

**Bump rule.** Raise `STUDGRID_CONVERTER_VERSION` in the same commit as any
change that can change a conversion's output for the same input. That includes
layout costs, the search, routing, the catalogue (module shapes, codes,
supplies), extraction, refusal rules, the limits' defaults, and footprints the
catalogue reads. Then regenerate the precomputed plates. The guard is
`test/studgrid-precomputed.test.js`: it pins a fingerprint of three reference
conversions (two plates and one refusal) next to the version, and it fails
when the output changes but the pinned pair does not. Fix it by bumping the
version and updating both values in `PINNED`. The version is part of the key,
so every old plate becomes a miss.

**Generating.** On a machine with cores to spare:

```
nice -n 19 node scripts/studgrid-precompute.mjs --examples <checkout>/overlay/scratch-gui/examples \
    --out <dir> --workers 3 [--timeout 900]
nice -n 19 node scripts/studgrid-precompute.mjs --manifest circuits.json --out <dir>   # [{name, file}]
```

The script writes `plates/<key>.json` for each distinct circuit. Each file is
compact and holds `{key, converterVersion, ok, stage, reasons, layout?, bom?,
metrics}`. Refusals are stored too (size, no kit piece, no layout), so the
view says so without converting. It also writes `index.json`: example name →
`{key, status, stage, reasons, ms}`, plus the source commits and a summary.

Before a plate counts, it is served back through the designer's hit path. The
run is resumable: an existing `plates/<key>.json` for the current version is
skipped. Errors and timeouts are not stored, so a rerun retries them. Each
circuit runs in a worker process with a timeout, and the biggest circuits go
first.

**Lookup in the designer.** The host passes
`getPrecomputedPlate(key) → entry | null`, sync or async, as a
`CircuitDesigner` prop. `StudGridPanel` hands it to `resolvePlate`
(`studgrid/client.js`). An entry is used only if all of these hold:

- its key is the circuit's key;
- its `converterVersion` is the current one;
- for a plate, it passes `verifyLayout` against a freshly extracted netlist.
  This takes a few milliseconds, and the netlist the moves and the live overlay
  need comes from the same extraction.

Anything else is a miss and goes to the live worker: no hook, `null`, a throw
or a rejection, or a stale or foreign entry. `data-studgrid-engine="precomputed"`
on the panel marks a hit. Piece moves stored as overrides, and a plate stored
with the circuit, apply on top exactly as they do on a live conversion. An
edit changes the key, so the next conversion is live.

### One editor, two surfaces

The Plate view is a surface under the designer's own toolbar (owner,
2026-12-09), not a second editor. With the Plate view shown, the realistic
canvas stays mounted but hidden, and the toolbar, its ⋯ menu, the keyboard
shortcuts and the editor actions it publishes act on the plate:

- **Build / SIM** is the toolbar's own toggle;
- **undo / redo** are the toolbar's buttons and Ctrl+Z / Ctrl+Shift+Z;
- **rotate** (R, or ⋯ → Rotate), **delete** (Delete, or ⋯ → Delete
  selection) and the **arrow keys** (one stud per press) act on the selected
  piece; the toolbar shows the plate's selection;
- the **parts palette** is the same palette, narrowed to the parts that have
  a kit piece (`catalogue.js plateModuleFor`: a DC source becomes the battery
  holder that makes its voltage; chips, single cells, posts and instruments
  are left out).

The plate keeps only what is its own: the mode switch, a piece's level up /
down, the bars (plate-only pieces), the value field, "reset moves", Rebuild /
discard, and the SVG download.

### Simulation on the plate

The plate is never simulated on its own. Its nets are the circuit's nets
(`verifyLayout` proves that), and every part piece keeps its circuit
component id, so the Plate view reads the same board the editor reads
(`studgrid/live.js`, drawn in an overlay with the plate's own viewBox):

- LEDs and the RGB LED glow with the editor's brightness reading, a lamp with
  its device brightness;
- a motor's rotor turns at its device speed (held to what the eye can follow);
- a buzzer, piezo, speaker, earphone, melody or sound-effect module shows
  sound rings while its tone is on (the designer already plays the audio);
- buttons are pressed and released, switches and slide switches toggled,
  right on the plate, through the designer's own handlers, so a press on the
  plate IS the editor's press;
- current dots run along the bars and jumper leads in SIM only, with the
  editor's rule (speed from the net's distance to mid-rail).

The toolbar's Build / SIM toggle switches the plate too.

### Moving pieces (the default mode)

The Plate view has two editing modes, switched explicitly in Build: **Move
pieces** (this section) and **Edit plate (rebuilds circuit)** (next
section). Decided by the owner (2026-12-09): Move pieces is the default.

- The **circuit stays the source of truth.** A part picked in the palette is
  added to the circuit, and Delete removes the selected part from the
  circuit, exactly as in the realistic view; the plate is converted again.
- In Build, a piece (a part or a bar) may be **dragged** to another point
  (or moved a stud with the arrow keys), **rotated** (R), or moved a
  **level** up or down. The move
  is accepted only if the re-verified plate keeps exactly the circuit's nets
  (`verifyLayout`); otherwise the piece snaps back and a short message names
  the connection that would break ("r1.a would lose its connection to b1.pos").
- Accepted moves are stored with the circuit as **layout overrides**
  (`circuit.studgrid.overrides`, saved in the circuit file), and each move is
  ONE step of the editor's undo history. A piece is named by where the
  converter put it (a part by its component id, a bar by its module and
  original position), so later conversions find it again and re-apply the
  override while it still verifies; one that no longer does is left out, and
  the view says how many were. A piece moved back to its converted place
  drops its override; "reset moves" drops them all.
- **No group moves** (decided, 2026-12-09): every part and every bar stays
  its own piece and is moved on its own, and each move must be valid on its
  own. Moving a part away from the bars that join it is refused, even if
  moving the bars too would fix it.

### Editing the plate (rebuilds the circuit)

The second mode works like Brickwright's blocks ⇄ code: circuit and plate
are two views of one thing, translated both ways. Circuit → plate is the
converter. Plate → circuit is `studgrid/translate.js` `plateToCircuit`:

- The plate is edited freely (`PlateEditor.jsx`): a part picked in the
  palette is placed on a stud point, bars come from the plate's own bar
  list, and pieces are dragged, rotated (R), moved a stud (arrows), raised or
  lowered, removed (Delete), and a resistor, pot or capacitor gets a new
  value. Nothing reaches the circuit until **Rebuild circuit**; **discard
  edits** goes back to the plate as it was.
- The netlist comes from the **plate's geometry alone** (stacked studs touch,
  a bar is one conductor, a lead joins its ends, a clip touches its stack;
  `roundtrip.js plateConductors`), not from the converter's labels.
- Written back as a circuit: a part piece **keeps its component id** (and
  its other params); a new piece becomes a **new component**; a part piece
  removed removes its component. The holders the converter added for supply
  posts map back onto the posts of their own circuit, and a source built as
  a chain of holders back onto the source.
- **A new battery holder becomes supply posts** (owner, 2026-12-09). Posts
  are the editor's global rails (every gnd post 0 V, every vcc post its
  voltage), so holders become posts by potential: in a group of holders
  joined at their terminals the lowest node is a gnd post and every other
  node a vcc post at its voltage. That covers several holders: **in series**
  (two 3 V holders: one 6 V post; no post at the join between them), **in
  parallel** (one post), and **feeding different nets** (a post per
  voltage, one ground). Where posts would join what the plate keeps apart,
  the holder stays a battery (`vsource`) of its own and the report says
  why: voltages that disagree (4.5 V and 3 V in parallel), a node below
  ground, or a second holder group in one circuit (posts would join the two
  grounds).
- Parts that are never on the plate (chips on the breadboard beside it,
  instruments, meters, earth markers) stay. They join the plate through
  their clips, or else the plate net their old net reached; with none left,
  their old off-plate joins are kept, or the report says the terminal is
  now unconnected.
- If only values changed, the circuit keeps its own wiring and breadboard.
- If the connections changed, **the parts the edit did not touch keep their
  breadboard places** (owner, 2026-12-09; `studgrid/keep-seats.js`). The
  touched parts are the smallest set that explains the change, read from
  the nets: a part moved to another net changes its own view of its net
  most. Only new and touched parts are seated again, in free columns; the
  bench's jumpers stay, wires stay between untouched parts, and the joins
  still missing become wires (and a jumper between parts on one board). The
  result is used only if it has exactly the plate's nets. Otherwise, or
  when no free columns are left, the whole bench is laid out again by the
  auto-placer (`seat-circuit.js autoSeatCircuit`), and the report says so.
- The whole rebuild is **one undo step**. Undo history now also carries the
  breadboard jumpers, and boards are rebuilt on undo/redo when seats or
  jumpers differ, so undoing a rebuild restores the old bench exactly.
- The plate as built is stored with the circuit (`circuit.studgrid.plate`)
  and shown while it still has exactly the circuit's nets; an edit in the
  editor that changes them shows a fresh conversion instead, and says why.

### Several circuits on one canvas

Two or more independent circuits on one canvas stay separate both ways
(owner, 2026-12-09). They go on **one plate as separate islands**: an island
is the parts joined through their own terminals and nets, and supply posts
join only within an island. Each island gets its own holder for each post
voltage and its own ground (`supply_5`, `supply_3_i2`, …; the netlist's
`supplies` lists each one's island and posts), so no bar or holder joins two
circuits. Plate → circuit maps each holder back to its own island's posts,
and new holders in two separate circuits become two sets of posts. One
plate per circuit was the alternative; islands keep one view, one bill of
materials and one size limit, and need nothing new in the layout.

### Where it cannot translate

It changes nothing and says what failed:

| Case | Why |
|---|---|
| over the size limit, or parts with no kit piece | there is no plate to edit (circuit → plate refused first) |
| a building rule broken (two pieces on a cell, a piece on nothing, a hidden part) | the plate could not be built |
| a supply's holders split up or tapped between | the circuit has one source there |
| the holder for supply posts removed | remove the posts in the editor |
| a piece naming no component | the plate came from another circuit |

Parts are never dropped silently: every removal is a piece the user removed,
and the report lists what was added (+), removed (−) and changed (~).

Holders that posts cannot express are not refused: they stay batteries,
with a note (see above).

**Round trip.** circuit → plate → circuit gives the same nets with the
wiring kept, rebuilt with the places kept, and rebuilt with the whole bench
laid out again. `test/studgrid-translate.test.js` checks it on a fixture and
on two-circuit canvases (posts and batteries); with `EXAMPLES_DIR=<brickwright
checkout>` it runs over the example benches the converter handles
(`STUDGRID_ROUNDTRIP_STEP` samples every n-th).
