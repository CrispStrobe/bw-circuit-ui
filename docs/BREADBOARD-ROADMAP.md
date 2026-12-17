# Breadboard roadmap for the circuit editor

The [Brickwright plan](https://github.com/CrispStrobe/brickwright/blob/main/docs/BREADBOARD-ROADMAP.md)
sets priorities and lists the lessons. This backlog covers their editable circuits,
instruments, generated fixtures and browser tests. Each checkbox describes future
work. Existing examples and test suites are starting points.

## Ownership and acceptance

- [bw-board](https://github.com/CrispStrobe/bw-board/blob/master/docs/BREADBOARD-ROADMAP.md)
  supplies electrical values, decoded regions, execution capabilities, events
  and diagnostics through [engine injection](../src/engine.js). Keep chip
  behavior and the simulation clock there. Display unavailable readings explicitly.
- Obtain pin geometry from [bw-parts](https://github.com/CrispStrobe/bw-parts/blob/main/docs/BREADBOARD-ROADMAP.md)
  and sync through `scripts/sync-parts-data.mjs`. Show the actual carrier,
  connectors and external modules in both views and the bill of materials.
- Edit the [ladder generators](LADDERS.md) and test the wire-level circuits
  here. [sb3-creator](https://github.com/CrispStrobe/sb3-creator/tree/main/examples)
  owns enrolled, seated examples and bilingual lessons. Brickwright owns project
  storage, target selection, toolchains and adoption of exact revisions.
- For each task, [register the tests](TEST-REGISTRATION.md) in the applicable
  package scripts and CI. Exercise new controls in English and German on desktop
  and a narrow touch layout. Save and reopen the edited circuit, compare its
  effective connections, break a relevant wire and verify the resulting symptom
  or diagnostic. Repair it and rerun. Record the engine and UI revisions and any
  skips. A skipped browser check leaves that interaction open.

## P0 — Complete two lessons and build two working computers

- [ ] **UI-01 · BB-TTL · Stack and subroutine calls.** Recheck both
  [sibling revisions](https://github.com/CrispStrobe/sb3-creator/blob/main/test/fixtures/siblings.json)
  against the 74LS193 model and [package data](../src/parts-data/74ls193.json).
  Sync the corrected DIP-16 artwork and footprint from PART-02. Check pin 16
  opposite pin 1, every lead on the second row against its physical pin number,
  the center gap and pin labels after rotation. In
  [gen-logic-examples.mjs](../scripts/gen-logic-examples.mjs) retire the two
  `BLOCKED_ON_SIBLING_PIN` entries once seating works. Generate `pc115-the-stack`
  and `pc116-call-and-return`.
  **Done when** the seated copies reproduce the c14 push, pop and wrap sequence
  and c15 CALL and RET control words. Check both idle
  clocks high and fail a fixture that shorts two nets on a strip. Update
  [LADDERS.md](LADDERS.md) when the gallery entries are enrolled.

- [ ] **UI-02 · BB-BASE · Explain the decoded circuit.** Start with the
  [extractor tests](../test/extractor-ladder.test.js) and existing engine
  diagnostics. Display memory and I/O separately, including aliases, selects,
  unmapped ranges and conflicts where reported. Select a row to highlight the
  part, pin and net in both views.
  **Done when** the E6 and Z5 maps survive reload and a disconnected select
  identifies the terminal. Editing invalidates the old
  map, running machine and output. Extend the same view to generic decoders as
  their metadata becomes available.

- [ ] **UI-03 · BB-MUSIC · W65C02 music computer.** Using UI-02 and the
  combined engine fixture, stage VIA keys and LEDs, AY-3-8912 sound and
  TMS9918 video. Show the register addresses and selected voice beside
  [VdpScreen](../src/components/VdpScreen.jsx).
  **Done when** the reference program produces `$55` at VIA port B, 13
  foreground pixels and varying audio samples.
  Moving MODE from A0 to A1 must identify the offending pin. Then
  verify a key press, release and tracker edit change the guest's output.
  Label machine audio separately from a voltage captured at a probe.

- [ ] **UI-04 · BB-Z80 · Text terminal.** Extend Z5 with UI-02, MC6845 and
  an original or licensed font. Keep the [serial console](../src/components/SerialConsole.jsx)
  usable alongside the screen.
  **Done when** selecting 40 columns via ports `$00/$01` yields a 320 × 200
  frame and a recognizable A from `$41` in RAM at `$F000`. Missing font data
  must be visible to the user. Test a disconnected chip select. Once the
  engine and guest support PS/2, type a BASIC expression, verify the displayed
  result and prove blur releases keys without duplicate serial input.

## P1 — Reusable modules, graphics and memory

- [ ] **UI-05 · BB-BASE · Connectors and interchangeable cards.** Extend
  [Circuit](../src/model/circuit.js), [carriers](../src/model/carriers.js)
  and the inter-board wire bundles in [BoardCanvas](../src/components/BoardCanvas.jsx).
  Preserve ordered pin identities, orientation, polarity and instance IDs.
  Expand a ribbon into individual wires for probing.
  **Done when** a connected two-board example matches its flat netlist.
  Rotate, unplug, undo, clone and
  reconnect a card without cross-connecting the copies. Expose a reversed
  connector and missing ground. Legacy loose wires must round-trip unchanged.

- [ ] **UI-06 · BB-Z80 · Modular backplane.** After UI-04 and UI-05, seat
  clock, CPU, RAM, ROM, serial and video cards on an RC2014-style bus.
  Show how the MC6850 alias range `$80–$FF` collides with `$98/$99`.
  **Done when** moving active-low CS2 from ground to A4 keeps serial at
  `$80/$81` and frees the video ports. With engine support for extracting a wired TMS9918,
  verify a VRAM write and a changed frame from that same drawing. Add sound
  and storage cards independently and verify removing either leaves serial
  working. A predefined port map cannot qualify this test.

- [ ] **UI-07 · BB-VIDEO · Build a display from counters.** Based on the
  74LS161, 74HC138, 28C256 and 8×8 matrix, expose active-low column selection,
  glyph bytes, scan position and a frame bank switch.
  **Done when** the trace shows one selected column at a time and the
  display shows lit pixels at 1/8 duty over the integration window. Swapping address
  bits must change the expected pattern. Reuse the glyph inspector for UI-04
  and a tile viewer. Verify changing one tile index affects only its cell.

- [ ] **UI-08 · BB-LAB · EEPROM programmer and storage.** With UI-02 and
  engine read/write support, expose address, data, output enable and write
  enable alongside a byte comparison.
  **Done when** a pattern reads back correctly and changing one byte reveals
  the first mismatch. A protected write leaves the image
  intact. Reopen using the host's persistence contract. Later cassette, SD,
  CompactFlash and floppy fixtures each require a transfer, readback and a
  missing-media case using that medium's own signals.

## P2 — Instruments, links and larger buses

- [ ] **UI-09 · BB-BASE · Execution and trace controls.** Use UI-02 and
  engine capability reports to distinguish electrical simulation, logical
  bus execution and accelerated execution. Label the active model, timing
  limits and unsupported probes. Integrate [roadmap X2.5](../ROADMAP.md)
  transition lanes with [scope cursors](../src/model/scope-tools.js).
  **Done when** eligible modes on the same digital fixture agree on ordered
  reads, writes, final output and a wiring failure. Show the first divergence.
  Test pause, single-step, Stop and reset during a long run. Record wall time,
  simulated time, mode and Stop latency on identical inputs.

- [ ] **UI-10 · BB-LAB · Two communicating boards.** After UI-05 and the
  shared engine scheduler, show endpoint identities and synchronized TX/RX
  traces for serial, optical, FSK, parallel and packet links. For each, transfer
  a known payload, disconnect the path and replay the recorded input.
  **Done when** each trace confirms byte order and the expected failed transfer.
  Pausing either processor
  must follow the engine's declared clock policy.

- [ ] **UI-11 · BB-CPU · Terminal and front-panel kits.** Reuse UI-04,
  UI-05 and the respective engine targets. For a 68000 show reset vectors and
  upper/lower byte strobes on a known word transfer. For a CDP1802 ELF deposit
  two bytes via DMA, examine them and run to a Q output change. For the P3
  Apple-1-style PIA terminal, trace one key through the input handshake
  to a displayed character.
  **Done when** each kit produces its expected output, loses it when its
  strobe is disconnected and recovers after the repair.

- [ ] **UI-12 · BB-PC · Wired 8088.** With UI-05 and UI-09, trace multiplexed
  address/data lines through ALE, latched address and a ROM fetch. Add an
  8255 switch-to-LED exercise and PIT to PIC interrupt acknowledgement.
  Compare an ADC0809 input sweep with DAC0832 reconstruction when modeled.
  Check a loopback packet on the NE2000 interface.
  **Done when** the capture matches the expected fetch, LED state, interrupt,
  conversion codes and packet bytes. Removing each extension's select must
  suppress the corresponding action.

- [ ] **UI-13 · BB-VIDEO · Discrete VGA raster monitor.** After UI-09 and an
  engine signal capture interface, add a separate input for pixel clock, RGB,
  blanking and horizontal and vertical sync. Display measured periods,
  line count and lock state.
  **Done when** the monitor reproduces the reference color bars, loses lock
  on missing sync and recovers after repair. Keep machine-generated frames
  separately labeled. Compare the captured frame and trace after reload.

## P3 — Programmable trainers and banked machines

- [ ] **UI-14 · BB-TTL · Extend c17.** After UI-01 and UI-09, generate
  separate fixtures for flag-dependent branches, stack calls, 256 bytes,
  a 16-bit address path to external SRAM, I/O and IRQ return. Display each
  microstep, active bus driver and register changes.
  **Done when** traces verify both branch paths, nested return addresses,
  distinct writes at `$00FF` and `$0100`, and one interrupt return.
  Connect display and sound to real outputs. Use host
  assembler and compiler symbols to highlight the instruction at a breakpoint.

- [ ] **UI-15 · BB-CPU · Extend the bus inspector.** After UI-11, use
  target-specific fixtures for 6809 E/Q phases, 8085 ALE and a 65C816 bank
  latch.
  **Done when** each target shows a valid access and one wrong-phase or
  missing-latch failure. The same offset in two banks must show two independent bytes.

## P4 — Advanced graphics, experiments and hardware comparison

Use the [lab fixtures](https://github.com/CrispStrobe/brickwright/blob/main/docs/BREADBOARD-LABS.md)
to test each new control when its model becomes available. Earlier lessons
can use the existing meters and scopes before the P4 extensions.

- [ ] **UI-16 · BB-VIDEO · Shared graphics memory.** Extend UI-13 with bus
  ownership, frame boundaries, sprite priority and 2D blitter transfers.
  Test a simultaneous CPU/display request, overlapping sprites and a clipped
  copy.
  **Done when** the grants follow the reference order, the expected pixel
  region changes and guard bytes stay intact.
  Use the same capture on a Gigatron-style discrete computer.

- [ ] **UI-17 · BB-LAB · Reusable experiment controls.** Use the existing
  [scope](../src/components/ScopePanel.jsx), FFT, audio and meter views.
  Add probe sets for wavetable, drum, sampler, vocoder and DSP experiments.
  Verify waveform bank changes, impulse response or pitch against captured
  samples. Compare a student-built meter, scope, analyzer, spectrum display
  and component tester against known stimuli. For calculators, analog
  integrators, trajectories, PID, PLC, CNC and discrete robot controls, plot
  inputs and outputs on the same timeline.
  **Done when** each enrolled circuit reproduces its expected measurement
  and shows the predicted change in response to a wiring fault.

- [ ] **UI-18 · BB-CPU · Additional processor families.** Extend UI-11 and
  UI-14 per available core. Check front-panel deposit/examine on an 8080,
  nibble order on a 4004, word width on PDP-8 and PDP-11 fixtures, and bus
  sizing on a 68020. For relay, transistor, one-bit, bit-serial, stack and
  RV32I datapaths show one instruction from fetch to the expected state change.
  **Done when** every target passes its reference sequence and its view
  detects an interrupted control path.

- [ ] **UI-19 · BB-FPGA · Compare implementations.** With UI-09, UI-14 and
  the host's FPGA export, show connector-to-pin assignments, clock domain
  and unsupported elements. Reject duplicate assignments. Align a captured
  hardware or RTL trace with the reference at reset.
  **Done when** the aligned reference matches and a deliberately changed
  trace reveals the first differing cycle and net. Label hardware and RTL
  evidence separately.

## Parallel — Wired 386DX

- [ ] **UI-20 · BB-PC · W386 milestones.** Follow the existing
  [W386 sequence](https://github.com/CrispStrobe/brickwright/blob/main/docs/TARGET-EMULATOR-PERFORMANCE.md#wired-386dx-breadboard)
  and preserve the [PGA-132 memory and COM1 lessons](../src/model/i80386dx-wired-lesson.js).
  Retest POST, byte lanes, waits and COM1 echo after rewiring. For W386-08–09
  verify the IRQ editor integration and test registration, then display PIC,
  PIT, ISA, DMA, locking and pipelined transfers as each engine feature lands.
  **Done when** the editor reproduces ordered ownership transitions and
  identifies a missing acknowledgement for each supported profile. W386-10–12
  require the wired traces for boot and protected mode, followed by reference
  and compiled parity with Stop latency. Label the functional PC and W386-13–14
  alternative profiles independently.
