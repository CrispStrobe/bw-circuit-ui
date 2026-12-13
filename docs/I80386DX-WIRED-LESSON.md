# Intel386 DX wired memory lesson

The `src/model/i80386dx-wired-lesson.js` adapter exchanges the fixed 386DX
memory lesson with the Circuit Editor's JSON format. The circuit uses the
Intel PGA-132 face, four 62256 SRAMs, four 28C256 EEPROMs, and four fixture
blocks for power and reset inputs, address decode, bus control and POST.
Fixture blocks expose the board's terminals and stand in for circuitry that
still needs to be built from individual components.

Supply `createI80386DXMemoryBoard` from a bw-board revision with the
`describeTopology()` and `editWires(stockWires, parts)` interfaces.
`createI80386DXLesson` generates an editable document.
`createI80386DXLessonRunner` requires the fixed set of devices and uses the
document's exact wire endpoints. Position, rotation and labels are editor
metadata. The fixture blocks and installed boot ROM have fixed behavior.
This lesson uses direct pin-to-pin wires. Board-hole wiring and replacement
devices require a more general board execution model.

Run the headless proof from this checkout:

```sh
node scripts/verify-i80386dx-wired-lesson.mjs /path/to/bw-board/src/experimental/i80386dx-memory-board.js
```

Append `--write lesson.json` to save a new circuit document. Open that
document in Circuit Editor to move or edit wires. Append
`--run edited-lesson.json` to run a saved document and print its POST byte.
The default proof reloads a Circuit Editor save and checks both net solvers.
The original ROM halts with POST `0x5A`. Swapping the first two POST data
wires changes it to `0x59`. Cutting the D0 wire from the ROM faults at the
actual PGA pin H12.
