# Membrane keypad breadboard adapter

The `keypad_4x4` part is a membrane keypad. Its flexible tail is not a DIP
package and has no bare breadboard footprint. The Circuit Editor offers an
explicit **Keypad ribbon to 1×8 header adapter** in the selected part's
carrier menu. The persisted carrier ID is `keypad-ribbon-header8`.

This assembly connects eight individually identified ribbon leads to a
straight male header at 2.54 mm pitch. The model does not prescribe a membrane
tail pitch, connector socket, supplier, PCB outline or pad dimensions. Check
the physical keypad's documentation or continuity before attaching its leads.
The adapter's assigned header order is:

| Header contact | Circuit terminal | Matrix connection |
| --- | --- | --- |
| 1 | `r0` | First row |
| 2 | `r1` | Second row |
| 3 | `r2` | Third row |
| 4 | `r3` | Fourth row |
| 5 | `c0` | First column |
| 6 | `c1` | Second column |
| 7 | `c2` | Third column |
| 8 | `c3` | Fourth column |

Select the adapter, then drag the keypad body until the header reaches the
breadboard. All eight contacts occupy adjacent columns on one terminal row;
the membrane remains above it, connected by eight visible ribbon leads.
The complete straight header cannot rotate vertically through the breadboard
gutter, whose gap is wider than one pin pitch. Free assemblies may be rotated
and mirrored, while a saved seated drawing takes its orientation from the
actual occupied holes.

Removing the adapter releases all occupied holes. Save and reopen preserve
the carrier, terminal names and complete lead map. Invalid, partial or
non-contiguous header maps are not restored as physical seats. `autoSeatCircuit`
uses an already selected carrier and leaves a bare membrane unseated. It
keeps the authored row/column wires and reserves clearance above the membrane
for off-board controllers and supply posts.

The electrical part remains `keypad_4x4`. In Sim mode, pressing key index 9
(the key labelled **8**) bridges `r2` to `c1`; releasing the pointer opens it.
The carrier adds no simulated device or alternate keypad implementation.
The BOM includes one separate adapter and its downloadable assembly legend,
with all eight contact names and the unspecified input pitch left blank.

## Qualification

The existing carrier/land-pattern tests cover seating, conductivity through
real breadboard strips, a neighbouring-key negative control, release,
adapter removal, two save/reopen cycles, auto-seating, body clearance,
header geometry and invalid stored maps. The interaction gate includes
`carrier-keypad-ribbon`: palette placement, carrier selection, a real drag
onto the board, all eight rendered contacts at their holes, two reopens,
engine-observed press/release, and removal through the carrier menu.

The consumer backport is based on Circuit Editor
`985238f943ff79dae0ad227b0faa8f7746f74925`. It changes no dependency pins.
Brickwright qualifies its exact consumer Board separately; merging this
branch into Circuit Editor's current master preserves master's newer work
and its standalone development pin.
