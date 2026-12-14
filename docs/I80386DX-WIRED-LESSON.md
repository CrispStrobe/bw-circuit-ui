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

## Circuit Editor Run

Give CircuitDesigner the bw-board factory as the `createWired386DXBoard`
prop. Load the document from `createI80386DXLesson(factory)` through the
existing `circuitData` prop or the circuit file picker. A marked lesson owns
the editor's SIM toggle and host Run/Stop requests while no external emulator
board is active. The run takes a fresh copy of the current topology and
reports the POST byte or the solver fault beside the canvas. Build, Stop,
document replacement, and edits cancel an in-progress run. Execution yields
between batches of at most 16 bus phases and stops at 512 phases if the ROM
has yet to halt.

The standalone Circuit Editor opens this circuit at `/?lesson=386dx`.
Start the editor with `npm run dev` and add the query to the URL printed by
Vite. Use Run beside the canvas to see POST `0x5A`. You can also open a saved
lesson through the standalone editor's file picker.

## COM1 echo lesson

The Circuit Editor uses the saved `com1-echo-v1` profile to select the
optional UART and the host's echo ROM. The COM1 block has editable bus
wires. The runner uses that exact document on Run and discards scheduled
work and queued input on Stop or when the circuit changes.

With a Board engine that supplies the COM1 echo ROM, open
`/?lesson=386dx-com1` in the standalone editor, press Run and type in the
COM1 terminal. The ROM polls the UART and echoes the received bytes. The
runner advances only when input is queued. `/?lesson=386dx` still loads
the SRAM and POST lesson.

Embedded hosts pass `createWired386DXEchoROM` with their board factory.
`onWired386DXTerminal` supplies `onSerial(listener)` and
`sendSerial(byte)` and atomic `sendSerialBytes(bytes)` for the host's Controller. The subscription returns
an unsubscribe function, and the callback receives `null` when the
terminal is detached. Send returns false when the run is stopped or
the input queue is full. The embedded editor leaves display placement
to the host.
