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

- [x] **UI-01 · BB-TTL · Stack and subroutine calls.** Recheck both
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

- [x] **UI-02 · BB-BASE · Explain the decoded circuit.** Start with the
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

## Retrocomputer and console breadboards

This is the circuit editor's open task list for the
[retrocomputer and console breadboard plan](https://github.com/CrispStrobe/brickwright/blob/main/docs/BREADBOARD-ROADMAP.md#retrocomputer-and-console-breadboards).
Follow the corresponding engine and parts tasks in their
[bw-board](https://github.com/CrispStrobe/bw-board/blob/master/docs/BREADBOARD-ROADMAP.md)
and [bw-parts](https://github.com/CrispStrobe/bw-parts/blob/main/docs/BREADBOARD-ROADMAP.md)
roadmaps. The retro phases order this lane independently of P0–P4 above.
Reuse UI-02, UI-05, UI-09, UI-10, UI-16 and the existing generators where possible.
All items below are planned work.

### Retro P0 — Common controls and provenance

- [ ] **RB-UI-01 · Permissive-only editor fixtures and assets.** Depend on the
  Brickwright strict license profile and the agreed engine and parts catalogs.
  For this lane require an explicit license allowlist (MIT, BSD, Apache-2.0
  with approved exceptions, zlib, and approved equivalents). Require provenance
  for directly and transitively used code, UI assets, fonts, palettes, artwork,
  ROMs, tests, fixtures, and their generation/build tools. The repository's
  present [root license](../LICENSE) is MPL-2.0. Under Brickwright RB-LIC-02,
  inventory actual file-level author/contributor rights, installed dependency
  tree, injected engine, bundled helper code and generated outputs. Obtain
  explicit rights and contributor authorization for permitted dual licensing
  where possible, or scope an independently authored permissive editor subset
  or replacement. Record evidence per selected file; preserve notices and
  existing license obligations. A blanket license-file change cannot qualify
  existing code. Use original artwork,
  unbranded module faces and project-authored diagnostic programs. Exclude
  GPL/LGPL/MPL, share-alike, NC, unknown-license material, stock firmware, logo
  bytes and commercial titles from the strict profile. Consume host-provided
  identified, versioned media with hash and license; do not fetch or silently
  substitute external binaries.
  **Done when** CI inventories the strict editor, including file-level licensing,
  and fixture/build/installed dependency closure and rejects
  a deliberately disallowed or missing-license fixture before consumption.
  The strict build remains pending until every selected UI component is cleared
  or replaced, and its licensed dependency closure is reproducibly verified.
  The editor identifies the active boot image, revision and compatibility profile
  and reports a missing/blocked image explicitly. An offline blank install
  opens the original diagnostic fixture without vendor assets. Keep existing
  functional target compatibility and user-file handling under the host's
  separate policy; do not claim permissive clearance from a core's root license.

- [ ] **RB-UI-02 · Editable kit progression and bus instrumentation.** Extend
  UI-02, UI-05 and UI-09 using the injected engine capability contract. Generate
  a preassembled editable kit (beginner), a kit assembled from CPU/memory/video/
  audio modules (intermediate), and an IC/decoder-level kit (advanced) for
  circuits whose qualified engine/parts coverage permits that granularity.
  For integrated devices, expose real external pins on the carrier and label
  internal teaching abstractions. Add reversible bundle expansion, address
  and data bus views, active driver and bank/slot/mapper selection, chip
  enable, interrupts, wait/contention, clock domains and supported DMA events.
  Cross-highlight trace entries, selected memory/port and actual terminal.
  Use original diagrams; physical BOM and seating require a verified package
  and carrier from bw-parts. Label behavioral modules and FPGA possibilities as
  such until physical verification. The engine owns scheduling, decoded maps,
  probes and CPU/video/audio behavior; the host owns boot choice, media bytes,
  code compilation, debugging orchestration, project persistence and installed
  versions.
  **Done when** on a qualifying kit all available construction levels produce
  the same documented reset-to-output sequence and each uses the edited nets.
  Unplugging a required select or changing a decoded address yields the
  predicted change in the trace and peripheral output; repair/undo restores it.
  Save/reopen preserves individual wire endpoints, carrier orientation, stable
  pin identities, original ROM reference and circuit meaning. Legacy fixtures
  still pass. Distinguish electrical, pin/logical and functional machine output;
  unavailable probes remain explicitly unavailable. Never run a hidden fixed
  machine following a wiring edit.

### Retro P1 — Spectrum and Z80 cartridge/slot machines

- [ ] **RB-UI-03 · ZX Spectrum 48K.** After RB-UI-01–02 and the engine's full
  16-bit Z80 I/O extraction and ULA adapter, seat the Z80, ROM, RAM, ULA,
  keyboard matrix and beeper. Expose active-low A8–A15 keyboard row selection,
  A0-based port selection, screen and attribute RAM, border, interrupt and
  contention trace. Use an original small boot/monitor ROM and distinct
  diagnostic graphics. OpenSE BASIC (GPL or CC BY-SA) cannot supply this profile.
  **Done when** the editor shows the generated bitmap, attributes and border;
  a key press reads the selected row and toggling the speaker output changes
  captured audio. Disconnect one row signal and verify its keys become
  inaccessible while unaffected rows still read; reconnect and verify recovery.
  Show actual 16-bit I/O addresses and engine contention events where supported.

- [ ] **RB-UI-04 · MSX1-style computer and Sega SG-1000.** Reuse the Z80 cards
  from UI-06, plus wired TMS9918 video and the target's qualified sound and I/O
  parts. MSX1-style requires AY, 8255, slot selection and original monitor
  firmware. SG-1000 requires SN76489, cartridge interface and controller input
  using original cartridge programs. Present slots, cartridge edge connections
  and screen/sound/controls without reproducing commercial UI or artwork.
  **Done when** a slot switch in the MSX1-style circuit reads distinct test
  bytes at the same address; disconnecting its select changes the observed
  access. In SG-1000, a known cartridge program updates a tile/sprite, sound and
  controller state; removing the modeled cartridge select prevents its
  execution and reconnecting restores it. Each fixture separately passes
  VDP-select fault and restoration checks.

### Retro P2 — Home computers with shared graphics and banking

- [ ] **RB-UI-05 · Amstrad CPC 464/6128.** After RB-UI-02, UI-04 and UI-16,
  and qualified Z80, Gate Array, 6845, 8255 and AY pin adapters, generate an
  initial 64 KiB board and then the 6128 RAM-banking variant. Show CRTC
  address/timing and video mode, screen RAM, keyboard/PSG path, memory and
  expansion ROM selection. Use Brickwright's audited replacement firmware
  or a small original diagnostic; gate disk support on a wired FDC/media
  contract and permissive firmware/toolchain.
  **Done when** a guest register write changes the expected rendered raster or
  mode and a key reads through the modeled keyboard/PPI/PSG path. Disconnect
  a CRTC signal and check the documented display change; disconnect a modeled
  PPI-to-PSG control signal and verify the keyboard failure, repair both.
  The banked fixture distinguishes two bytes at one address and displays
  the selected bank; disk work, when enabled, shows a sector transfer and a
  missing-media diagnostic from its own signals.

- [ ] **RB-UI-06 · Commodore 64 and VIC-20.** After RB-UI-02 and UI-16, use the
  qualified 6510, PLA, VIC-II, SID and CIA parts in C64. Show the processor
  port, memory mapping and bus ownership (including supported BA/AEC events),
  keyboard I/O, graphics fetch and sound register changes. Start with original
  diagnostic ROMs and adopt audited open KERNAL/BASIC/character assets only
  once their dependency closure is cleared, including palette and sound-model
  provenance. Build a separate VIC-20 layout with 6502, VIC-I, two VIAs, memory
  and optional expansion connectors.
  **Done when** a changed bank-select state alters the guest's visible memory,
  disconnecting SID chip select prevents new sound register updates while
  video continues, and one keyboard-row fault changes the expected CIA reading;
  repair each. The VIC-20 independently renders a diagnostic character/pattern,
  plays a generated tone and reads a VIA input; a broken select suppresses
  the corresponding output. Both layouts retain their own memory and I/O maps.

### Retro P3 — Cartridge consoles

- [ ] **RB-UI-07 · NES/Famicom and NROM cartridges.** After RB-UI-02 and UI-16
  and the engine's 2A03/APU/DMA and 2C02 PPU adapters, seat the console CPU,
  work RAM, PPU, cartridge PRG/CHR ROM, CIRAM and controller shift interface.
  Inspect CPU and PPU memory spaces separately. Expose NMI, DMA timing and
  cartridge-controlled nametable routing. Start with original mapper-0
  (NROM-128 or NROM-256) code and tiles, with no stock system ROM or game.
  Treat any alternative engine or bundled shader/palette/database as subject
  to RB-UI-01; do not import a full emulator frontend into the editor.
  **Done when** a repeatable cartridge writes a tile, updates a sprite and
  reads controller buttons; inspect one actual DMA and one NMI event.
  Reconnect CIRAM A10 to the alternative PPU A10/A11 line and observe the
  expected nametable aliasing and visible diagnostic pattern. Disconnect NMI
  and verify a deliberately interrupt-driven counter stops updating while
  scanout continues; repair and rerun. Preserve edited wiring on reload.

- [ ] **RB-UI-08 · Atari 2600 and Sega Master System.** Depend on the qualified
  6507, RIOT and TIA engine/parts for the first, and RB-UI-04 plus extended
  VDP, mapper and PSG capability for the second. Use original tiny game-like
  diagnostics, cartridge ROM and generated video/audio. Trace scanline timing,
  CPU stalls and controller path for the Atari layout, and bank switch, tile
  rendering and control input for Master System.
  **Done when** the Atari circuit changes a reference scanline pattern on
  a guest write and shows its line wait in the supported execution trace;
  breaking the controller input or TIA select changes the documented result.
  The Master System independently loads two different signatures in a banked
  address window and updates an original tile; disabling its mapper or VDP
  select suppresses the expected behavior. Restore both and rerun offline.

### Retro P4 — Handheld and linked systems

- [ ] **RB-UI-09 · Game Boy DMG.** Depend on RB-UI-02 and the qualified
  SM83/PPU/APU/clock/bus model and package. Represent the integrated SoC on
  a breakout carrier with separate work and video RAM, cartridge, buttons,
  LCD, audio and serial connector. A separately visualized CPU/graphics core
  must be labeled as a teaching abstraction. Show cartridge and DMA accesses
  at the applicable external pins, memory ranges and permitted display/audio
  events. Start with an unbranded original logo-free boot profile or documented
  post-boot state and original ROM-only cartridge. Label any divergence from
  stock DMG startup; do not distribute Nintendo boot code, logo data or games.
  **Done when** the diagnostic produces the expected pixels and audio samples
  and reads button state. Disable the cartridge path and verify the documented
  read/boot failure; reconnect and reset. Verify a video RAM write or DMA
  transfer through the exposed bus and report unsupported internal probes
  explicitly. Add MBC1 only with a bank-selection trace and distinct
  diagnostic data.

- [ ] **RB-UI-10 · DMG serial link and Game Boy Color.** After RB-UI-09, UI-10
  and the shared engine scheduler, expose two independent DMG boards and a
  wired serial connector with source clock, endpoint IDs, bit/byte traces and
  deterministic start/pause/reset behavior. CGB follows with new VRAM/WRAM
  bank views, original color palette data, double-speed clock labeling and
  its own cartridge/boot profile.
  **Done when** two original programs exchange a known byte sequence, a
  disconnected data/clock line causes the predicted failed transfer, and
  recovery plus replay reproduces the exchange. A CGB diagnostic shows
  distinct bank contents and changed original pixels after a palette write;
  the trace distinguishes the modes and speed setting. Each board and its
  link topology survive save/reopen independently.

### Retro P5 — Extensions and 16-bit systems

- [ ] **RB-UI-11 · Cartridge extensions, Apple II and Amiga 500.** Depend on
  each target's qualified engine, original boot/media, verified parts and
  RB-UI-02. Add one mapper per testable capability increment e.g. further NES
  mapper IRQ/banking or Game Boy mapper save RAM. Apple II-style exercises
  use a 6502, address decode, memory and video logic, keyboard and expansion
  slots with original monitor/display firmware. Scope an Amiga 500 OCS
  layout to a wired 68000, memory, custom chips and independently licensed
  boot path before advanced graphics/storage; consult the existing
  [NES/Amiga roadmap](https://github.com/CrispStrobe/brickwright/blob/main/docs/NES-AMIGA-ROADMAP.md)
  for functional-target work. A separately licensed core (including MPL)
  cannot qualify this strict lane without a permitted alternative.
  **Done when** each mapper shows a known bank/IRQ/save-RAM event and
  a wiring fault; save RAM round-trips via the host contract when modeled.
  Apple II renders an original text/pixel pattern and reacts to a broken
  slot select or video address path. The Amiga fixture traces reset/vector
  fetches and a custom-chip memory or DMA transaction with expected original
  raster output; a disconnected handshaking/select signal causes a measured
  trace/output difference. Separate milestones allow enrolling each target
  only at demonstrated capability.

### Enrollment and verification

- [ ] **RB-UI-12 · Reusable fixture and regression gate.** Start in Retro P0,
  applying it to every enrolled kit rather than waiting until Retro P5.
  Generate editable wire-level fixtures from original sources here and provide
  seated, numbered, bilingual teaching examples through the existing
  [sb3-creator enrollment](LADDERS.md). Reuse browser and circuit tests and
  explicitly [register](TEST-REGISTRATION.md) new test files in package scripts
  and CI. The host chooses compatible revisions of engine, catalog and editor;
  use their pinned versions to exercise the editor and installed app.
  **Done when** each kit ships with source and hashes/provenance for its
  circuit, diagnostic program and visual/audio fixtures, expected reads/
  writes/frame/sample results and a documented one-wire failure/repair test.
  For each claimed granularity independently test load/run, stepping, pause/
  Stop, reset, trace selection, edit/undo, save/reopen, unaffected signals,
  desktop and touch interactions, and EN/DE controls. Compare deterministic
  trace and output with the engine's independent reference for that profile.
  Keep unsupported/untested variants marked open, and record actual results
  and skips. Declare simulated wiring coverage separately from any future
  physical prototype or FPGA validation.
