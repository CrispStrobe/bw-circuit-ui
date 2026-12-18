/**
 * CircuitDesigner — the top-level React component for embedding.
 *
 * Props:
 *   project: { device?, clock?, pins: StcPin[] }
 *     Pin declarations from the project. The circuit is re-inferred
 *     whenever this prop changes (shallow compare on pins array).
 *
 *   board?: BoardImpl
 *     Optional external board instance. When provided, the component
 *     uses it instead of creating its own. The host connects the
 *     emulator adapter to this board; the component subscribes to
 *     onChange for re-rendering. The scripted simulation loop is
 *     skipped — the emulator drives pin events.
 *     When omitted, the component creates its own board and runs
 *     a scripted demo simulation.
 *
 *   debugState?: { halted: boolean, skewNs?: bigint }
 *     When the debugger halts the program, advanceTo stops being called
 *     and the board freezes coherently. setControl stays live (user intent,
 *     not physics). On resume, time continues from where it stopped — no
 *     wall-clock catch-up. skewNs > 0 means a live target whose hardware
 *     kept moving while the program was halted; the panel must render that
 *     differently from a genuinely frozen simulation.
 *
 *   createWired386DXBoard?: (options) => Board
 *   createWired386DXEchoROM?: () => Uint8Array
 *   onWired386DXTerminal?: (serial | null) => void
 *     Factory from bw-board for the wired 386DX memory lesson.
 *
 *   circuitData?: { vcc, parts, wires }
 *     When set to a non-null value, loads the circuit (replacing the
 *     current one). Previous state is pushed to history, so Ctrl+Z
 *     recovers unsaved work. The designer tolerates a circuit without
 *     matching pin declarations — standalone circuits have no MCU.
 *     Set to null/undefined after loading to allow the next load.
 *
 *   onProgramChange?: (program: {source: string, device?: string, pins?: Array}) => void
 *     Called when an example with both circuit AND program is loaded.
 *     The host uses this to load the program into the blocks/runtime
 *     (without it, examples with program.bw load only the circuit half
 *     and the debugger says "no pins declared").
 *
 * Every electrical value comes from bw-board. Nothing is fabricated.
 */

import {useWired386DXLesson} from '../hooks/useWired386DXLesson.js';
import React, { useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import ReactDOM from 'react-dom';
import { BoardCanvas, FileMenu } from './BoardCanvas.jsx';
import { PartPalette } from './PartPalette.jsx';
import { InferPanel } from './InferPanel.jsx';
import { ExamplesBrowser } from './ExamplesBrowser.jsx';
import { CodexBrowser } from './CodexBrowser.jsx';
import { t } from '../i18n/strings.js';
import { demoPinScriptApplies, armBoardForRun, classifyRunPins, greenFlagArmsOwnBoard, designerClockPlan, createDesignerLiveClock, designerDemoPhase } from '../model/simulation.js';
import { Multimeter } from './Multimeter.jsx';
import { ScopePanel } from './ScopePanel.jsx';
import {ComponentMeasurements} from './ComponentMeasurements.jsx';
import {componentMeasurementAnnotations} from '../model/component-measurements.js';
import { SweepPanel } from './SweepPanel.jsx';
import { OperatingPointPanel } from './OperatingPointPanel.jsx';
import { SourceAnalysisPanel } from './SourceAnalysisPanel.jsx';
import { SchematicPanel } from './SchematicPanel.jsx';
import BoardPanel from './BoardPanel.jsx';
import { StudGridPanel } from './StudGridPanel.jsx';
import { plateModuleFor } from '../model/studgrid/catalogue.js';
import TransferReport from './TransferReport.jsx';
import { useCircuit } from '../hooks/useCircuit.js';
import { useBoard } from '../hooks/useBoard.js';
import { inferCircuit } from '../model/inference.js';
import { generatePartName, circuitToDeclarations } from '../model/declarations.js';
import { circuitSignature } from '../model/circuit-signature.js';
import { footprintOf } from '../interaction/hittest.js';
import { find6502LcdWiring, make6502LcdHelloRom } from '../model/m6502-lcd-preset.js';
import { flatWire, isLegacyFlatWire, wireEndpoint } from '../model/wire-endpoints.js';
import { updateBuzzerAudio, stopBuzzer, stopAllBuzzers } from '../audio/buzzer-audio.js';
import { CubeScanAccumulator } from '../model/cube-scan.js';
import { DebugStatus } from './DebugStatus.jsx';
import { VdpScreen } from './VdpScreen.jsx';
import { DecodedMapPanel } from './DecodedMapPanel.jsx';
import { AyFace } from './AyFace.jsx';
import { shouldInvalidateExtraction, selectionForDecodedRow, selectionForDecodedConflict } from '../model/decoded-map.js';
import { Circuit } from '../model/circuit.js';
import { canBootZ80SwitchMirror, extractMachine, machineBootDetail } from '../model/machine-extract.js';
import { OrientationInput } from './OrientationInput.jsx';
import { SerialConsole } from './SerialConsole.jsx';
import { ArchitectureFace } from './ArchitectureFace.jsx';
import { FramebufferFace } from './FramebufferFace.jsx';
import { StimulusControls } from './StimulusControls.jsx';
import { MicrotronicPanel } from './MicrotronicPanel.jsx';
import { CardiacPanel } from './CardiacPanel.jsx';
import { CARDIAC_KIND, CARDIAC_PROGRAM_EVENT, acceptedCardiacProgram, saveCardiacProgram } from '../model/cardiac-controls.js';
import { cardiacDemoCircuit } from '../model/cardiac-demo.js';
import { Kim1Panel } from './Kim1Panel.jsx';
import { KIM1_KIND, saveKim1Program } from '../model/kim1-controls.js';
import { kim1DemoCircuit } from '../model/kim1-demo.js';
import { MICROTRONIC_KIND, microtronicControl, saveMicrotronicExecutionMode, saveMicrotronicProgram } from '../model/microtronic-controls.js';
import { microtronicDemoCircuit } from '../model/microtronic-demo.js';
import { getEngine } from '../engine.js';
import { FOOTPRINTS as BB_FOOTPRINTS, computeLeadMap } from '../model/footprints.js';
import { breadboardFootprintForPart } from '../model/carriers.js';
import { freeSeatHole } from '../model/auto-seat.js';
import { buildSeatedFromDeclarations, makeCodeBoardFor } from '../model/infer-seated.js';
import { isEsp32S040Device } from '../model/esp32-s040-face.js';
import { runDrc } from '../model/drc.js';
import { migrateStarterAutosave } from '../model/starter-migration.js';
import { autosaveRecord, carriesFileNets } from '../model/autosave-record.js';
import './circuit-theme.css';
import { narrowScreenNow } from '../hooks/narrow-screen.js';
import useNarrowScreen from '../hooks/useNarrowScreen.js';

const MS = 1_000_000n;
const GRID = 20;
const profilePerformanceSubtree = (probe, ReactModule, id, child) => (
  probe ? probe.profile(ReactModule, id, child) : child
);

function snapToGrid(v) {
  return Math.round(v / GRID) * GRID;
}

/**
 * Parts whose board.buzzerTone(id) is played through buzzer-audio: piezo,
 * speaker and earphone share the buzzer's tone surface, and the two coil
 * transducers also report `level` (0..1), which scales the gain.
 */
const TONE_KINDS = new Set(['buzzer', 'piezo', 'speaker', 'earphone']);


function Wired386DXStatus({receipt, onRun, lang}) {
  const de = /^de/i.test(lang);
  const status = receipt?.status;
  const label = {
    running: de ? 'Läuft' : 'Running',
    halted: de ? 'Angehalten' : 'Halted',
    stopped: de ? 'Gestoppt' : 'Stopped',
    faulted: de ? 'Fehler' : 'Fault',
  }[status];
  const post = receipt?.postByte;
  return (
    <div data-wired-386dx-status style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '4px 8px', fontSize: 12}}>
      <strong>386DX</strong>
      <button type="button" onClick={() => onRun(status !== 'running')}>
        {status === 'running' ? (de ? 'Stopp' : 'Stop') : (de ? 'Start' : 'Run')}
      </button>
      {receipt && <span role={status === 'faulted' ? 'alert' : 'status'}>
        {label}{post != null && ` · POST 0x${post.toString(16).padStart(2, '0').toUpperCase()}`}
        {receipt.error && ` · ${receipt.error}`}
      </span>}
    </div>
  );
}

export function CircuitDesigner({ cpxState, onCpxInput, esp32S040PartId, onEsp32S040Input, kim1Instruments = true, microtronicInstruments = true, project, stc, board: externalBoard, debugState, debuggerOn = false, debuggerPanel = null, benchOpen = false, simulationOnly, onDeclarationChange, onCircuitEdit, onBoardReady, onCircuitReady, onWiredBootReady, onCircuitFileLoaded, circuitData, canvasFocusToken, getPrecomputedPlate = null, runToken, stopToken, onSimulationStart, onSimulationStop, panelNav, embedded = false, examples, examplesError, curriculum, onOpenExamples, onLoadExample, onOpenMachineLibrary, onProgramChange, lang = 'en', debugDock = 'top', onDebugDockChange, onEditorMenuActions, performanceProbe = null, createWired386DXBoard, createWired386DXEchoROM, onWired386DXTerminal, benchTemperature, onBenchTemperatureChange }) {
  // Accept both `project` and `stc` props (backward compat with lite integration)
  const projectData = project || stc;
  const {
    parts, wires, powered, rev,
    addPart, removePart, nudgeSeated, movePart, duplicatePart, rotatePart, flipPart, updateParams, setPartLimits, bindPhysicalPackage, setCarrier, setPcbOverrides, setStudGrid, replaceFromPlate,
    addWire, removeWire, addHoleWire, addTapWire, updateWire,
    setControl, setPartParam, setPin, advanceTo, advanceBy, advanceToLive, setPower,
    loadInferred, undo, redo, canUndo, canRedo, saveHistory,
    ledBrightness, buzzerTone, nodeVoltage,
    circuit,
  } = useCircuit(5.0);

  // Brickwright: publish a live-drive handle while the designer is mounted, so
  // another surface (lite's FPGA tab) can push a synthesised design's pin values
  // onto the placed board. drive.js / applyPortValues consume
  // {setPin(pin, mode, driveHigh)}; advanceBy lets a caller step a clocked design
  // over time. The consumer checks for the handle and no-ops when it is absent,
  // so a build without this simply cannot drive the board — fail-closed by
  // presence, the same shape pico-sim-run's window.__bwPicoSim uses.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    window.__bwCircuit = { setPin, advanceBy, advanceTo };
    return () => { try { delete window.__bwCircuit; } catch { /* noop */ } };
  }, [setPin, advanceBy, advanceTo]);

  // The active board: external (from host/emulator) or internal (from circuit model)
  const activeBoard = externalBoard || circuit.board;
  const [mode, setMode] = useState(externalBoard ? 'simulate' : 'build');
  const wired386DX = useWired386DXLesson(circuit, rev, externalBoard, createWired386DXBoard, createWired386DXEchoROM);
  const wiredTerminal = wired386DX.terminal;
  useLayoutEffect(() => {
    if (!wiredTerminal || !onWired386DXTerminal) return;
    onWired386DXTerminal(wiredTerminal);
    return () => onWired386DXTerminal(null);
  }, [wiredTerminal, onWired386DXTerminal]);
  const setWired386DXRunning = wired386DX.setRunning;
  const wired386DXRunning = wired386DX.receipt?.status === 'running';

  // Subscribe to board changes for automatic re-rendering
  const { renderState, refresh } = useBoard(activeBoard, performanceProbe);

  // Instrument reads follow the ACTIVE board. useCircuit's readers are bound
  // to circuit.board — the designer's own instance — and that is the LAST
  // link that kept "Blink does not blink" alive (2026-08-10): the emulator
  // drove its (correctly netlisted, correctly grounded) board while every
  // rendered LED still asked the idle internal board and read 0. One board,
  // one truth applies to READS as much as writes.
  const readLedBrightness = useCallback((id) => {
    // When the clock is stopped, a rolling current window still contains
    // samples from the previous run. Render the settled current in Build.
    if (mode === 'build' && activeBoard.ledBrightnessNow) {
      try { return activeBoard.ledBrightnessNow(id); } catch { return 0; }
    }
    if (externalBoard && externalBoard.ledBrightness) {
      try { return externalBoard.ledBrightness(id); } catch { return 0; }
    }
    return ledBrightness(id);
  }, [mode, activeBoard, externalBoard, ledBrightness]);

  // Seven-segment faces follow the ACTIVE board, same rule as every
  // other read. The face used to render HARDCODED segments — a running
  // counter always showed "0" (owner: displays must SHOW something).
  const readSevenSegment = useCallback((id) => {
    const b = (externalBoard && externalBoard.sevenSegmentBrightness) ? externalBoard
      : (circuit && circuit.board && circuit.board.sevenSegmentBrightness) ? circuit.board : null;
    if (!b) return null;
    try { return b.sevenSegmentBrightness(id); } catch { return null; }
  }, [externalBoard, circuit]);
  const readSevenSeg3 = useCallback((id, digits = 3) => {
    const b = (externalBoard && externalBoard.sevenSeg3Brightness) ? externalBoard
      : (circuit && circuit.board && circuit.board.sevenSeg3Brightness) ? circuit.board : null;
    if (!b) return null;
    try { return b.sevenSeg3Brightness(id, digits); } catch { return null; }
  }, [externalBoard, circuit]);
  const readBuzzerTone = useCallback((id) => {
    if (externalBoard && externalBoard.buzzerTone) {
      try { return externalBoard.buzzerTone(id); } catch { return null; }
    }
    return buzzerTone(id);
  }, [externalBoard, buzzerTone]);
  const readNodeVoltage = useCallback((netId) => {
    if (externalBoard && externalBoard.nodeVoltage) {
      try { return externalBoard.nodeVoltage(netId); } catch { return null; }
    }
    return nodeVoltage(netId);
  }, [externalBoard, nodeVoltage]);

  // ── Emit declaration changes to host ──────────────────────────
  const lastDeclRef = useRef(null);
  useEffect(() => {
    if (!onDeclarationChange) return;
    // Pass the RESOLVED nets: a seated bench connects through breadboard
    // rows and jumpers, which the wire-walk alone cannot see — without
    // this, every seated board-kind bench derived zero pins and the
    // host's declaration merge wiped the program's pins with the empty
    // list (owner report, 2026-08-17).
    const decls = circuitToDeclarations(parts, wires, circuit.resolvedNets);
    const json = JSON.stringify(decls);
    if (json !== lastDeclRef.current) {
      lastDeclRef.current = json;
      if (performanceProbe) performanceProbe.mark('designer:declaration');
      onDeclarationChange(decls);
    }
  }, [parts, wires, onDeclarationChange, circuit, performanceProbe]);

  // ── Tell the host the CIRCUIT changed, as against the declarations ──
  //
  // `onDeclarationChange` above fires only when the DERIVED PIN DECLARATIONS
  // move. On a bench with no microcontroller they never do —
  // `{"pins":[],"ports":[],"parts":[]}` before and after every edit — so on
  // those benches the host was told nothing, ever. Changing a resistor value,
  // breaking a wire, deleting a part: all silent.
  //
  // That cost three of brickwright-lite's lesson waves a checkpoint each
  // (`starter-circuit-path`, `signals-resonance`, `machines-contention`), all of
  // which ask the learner to edit the circuit and watch for a response, and all
  // three of whose benches are MCU-less by design — a battery and an LED, an RLC
  // network, a 6502 bus. Their reviews found it independently, one wave at a
  // time.
  //
  // The signature is deliberately STRUCTURAL rather than a reference compare on
  // `parts`/`wires`: those arrays are rebuilt on every render, so a reference
  // compare would fire continuously. `circuitSignature` says what is in it and
  // what is left out, and is tested directly.
  const lastEditRef = useRef(null);
  useEffect(() => {
    if (!onCircuitEdit) return;
    const signature = circuitSignature(parts, wires);
    if (signature === lastEditRef.current) return;
    const first = lastEditRef.current === null;
    lastEditRef.current = signature;
    // The first signature is the circuit ARRIVING, not the learner editing it.
    // A host that treats it as an edit gets one spurious event per load, which
    // is precisely the false positive `circuit-ready` already covers.
    if (!first) onCircuitEdit({ parts: parts.length, wires: wires.length });
  }, [parts, wires, onCircuitEdit]);

  // ── Expose the Board to the host (for the circuit extension) ──
  useEffect(() => {
    if (onBoardReady && circuit.board) {
      if (performanceProbe) performanceProbe.mark('designer:board-ready');
      onBoardReady(circuit.board);
    }
  }, [circuit.board, onBoardReady, parts, wires, performanceProbe]); // re-fire when netlist changes (board rebuilt)

  const [selectedParts, setSelectedParts] = useState(new Set());
  const [selectedWire, setSelectedWire] = useState(null);
  const [fitToken, setFitToken] = useState(0); // bumps on file load → BoardCanvas auto-fits

  // Convenience: first selected part (for single-selection UI like property editor)
  const selectedPart = selectedParts.size === 1 ? [...selectedParts][0] : null;

  const handleSelectPart = useCallback((id, additive) => {
    if (!id) { setSelectedParts(new Set()); return; }
    setSelectedParts(prev => {
      if (additive) {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      }
      return new Set([id]);
    });
    setSelectedWire(null);
  }, []);
  // The mode is the power switch (owner, 2026-12-08): SIM powers the board,
  // Build switches it off. Leaving SIM goes through setPower(false), whose
  // bw-power-off ends anything still running; the first Build on load is
  // silent, so opening a circuit stops nothing.
  const powerSynced = useRef(false);
  useEffect(() => {
    const on = mode === 'simulate';
    if (!powerSynced.current) {
      powerSynced.current = true;
      if (circuit.powered !== on) { circuit.setPower(on); }
      return;
    }
    if (circuit.powered !== on) setPower(on);
  }, [mode, circuit, setPower]);
  const lastRunToken = useRef(0);
  const lastStopToken = useRef(0);
  useEffect(() => {
    if (!runToken || runToken === lastRunToken.current) return;
    lastRunToken.current = runToken;
    if (setWired386DXRunning(true)) return;
    setMode('simulate');
  }, [runToken, setWired386DXRunning]);
  useEffect(() => {
    if (!stopToken || stopToken === lastStopToken.current) return;
    lastStopToken.current = stopToken;
    if (setWired386DXRunning(false)) return;
    setMode('build');
  }, [stopToken, setWired386DXRunning]);
  // THE RAIL STARTS CLOSED ON A PHONE, and only starts closed — the ‹/›
  // toggle below is untouched, so the palette is one tap away.
  //
  // It is this state and not partsOpen/examplesOpen that buys canvas width:
  // those two only split the rail VERTICALLY (the rail stays 0 0 190px either
  // way), whereas this one takes it to 0. At 430pt the browser already has to
  // shrink the page to ~0.42 to fit a 1024 layout, so 190 of those points is
  // 45% of the width the reader can actually see, spent on a palette they have
  // not asked for yet.
  const narrowScreen = useNarrowScreen();
  const [selectorsOpen, setSelectorsOpen] = useState(!embedded && !narrowScreenNow());
  const [partsOpen, setPartsOpen] = useState(!embedded);
  // Hosts that provide onOpenExamples opt in to loading this rail on demand.
  const [examplesOpen, setExamplesOpen] = useState(!onOpenExamples);
  const openExamples = () => {
    setExamplesOpen(true);
    onOpenExamples?.();
  };
  const [selectorSplit, setSelectorSplit] = useState(0.68);
  const [codexMode, setCodexMode] = useState(false);
  // Owner requirement: every fresh designer prioritizes bench space. A
  // debugger or lesson/bench context may explicitly demand Instruments;
  // simulation opens the column at the moment it is used.
  // Instruments start collapsed unless a debugger lives here or the incoming
  // example explicitly needs the column. Users can always use the ‹ toggle.
  const [rightOpen, setRightOpen] = useState(!!debuggerOn);
  const debuggerOnRef = useRef(!!debuggerOn);
  debuggerOnRef.current = !!debuggerOn;
  useEffect(() => {
    if (debuggerOn) setRightOpen(true);
  }, [debuggerOn]);
  // A host may keep ONE designer alive while it moves between its embedded
  // preview and the full Circuit tab (board, camera and owner survive). The
  // panels follow the surface on arrival, as a fresh mount there would: the
  // full designer opens its Parts selectors, the preview starts compact, and
  // Instruments stay open only for a debugger docked into them.
  const embeddedRef = useRef(embedded);
  useEffect(() => {
    if (embeddedRef.current === embedded) return;
    embeddedRef.current = embedded;
    setSelectorsOpen(!embedded && !narrowScreenNow());
    setPartsOpen(!embedded);
    setRightOpen(debuggerOnRef.current);
  }, [embedded]);
  // The host can present a newly loaded example with the canvas unobstructed.
  // A token scopes this to the handoff so the user can reopen either rail.
  useEffect(() => {
    if (canvasFocusToken == null) return;
    setSelectorsOpen(false);
    if (!debuggerOnRef.current && circuitData?.openInstruments !== true) setRightOpen(false);
  }, [canvasFocusToken]);
  const [showScope, setShowScope] = useState(() => {
    try { return localStorage.getItem('bw-instr-scope') === '1'; } catch { return false; }
  });
  const [showMeter, setShowMeter] = useState(() => {
    try { return localStorage.getItem('bw-instr-meter') === '1'; } catch { return false; }
  });
  const toggleScope = () => setShowScope(v => { const n = !v; try { localStorage.setItem('bw-instr-scope', n ? '1' : '0'); } catch {} return n; });
  const toggleMeter = () => setShowMeter(v => { const n = !v; try { localStorage.setItem('bw-instr-meter', n ? '1' : '0'); } catch {} return n; });
  const [showComponents, setShowComponents] = useState(false);
  const [annotateComponents, setAnnotateComponents] = useState(true);
  const [componentReadings, setComponentReadings] = useState({board: null, rows: []});
  const onComponentReadings = useCallback((board, rows) => setComponentReadings({board, rows}), []);
  const [showSweep, setShowSweep] = useState(() => {
    try { return localStorage.getItem('bw-instr-sweep') === '1'; } catch { return false; }
  });
  const toggleSweep = () => setShowSweep(v => { const n = !v; try { localStorage.setItem('bw-instr-sweep', n ? '1' : '0'); } catch {} return n; });
  // warningsOpen state removed — warnings now live in the toolbar chip (BoardCanvas)
  const hasMcuPins = !!(projectData?.pins?.length > 0);
  const [machineResult, setMachineResult] = useState(null); // extractMachine result
  const activeExtraction = useRef(null);
  const builtSignatureRef = useRef(null);
  const machineHelp = useRef(null);
  const mediaRequest = useRef(0);
  const [loaderNote, setLoaderNote] = useState(null); // Machine Loader feedback line
  const replaceMachineResult = useCallback(result => {
    activeExtraction.current = result;
    if (!result) builtSignatureRef.current = null;
    mediaRequest.current += 1;
    setMachineResult(result);
    setLoaderNote(null);
  }, []);

  // UI-02: an edit to parts or wires invalidates the previously built map and
  // machine output. The host gets an event so a booted wired machine can stop.
  useEffect(() => {
    if (!machineResult) return;
    const current = circuitSignature(parts, wires);
    if (!shouldInvalidateExtraction(machineResult, builtSignatureRef.current, current)) return;
    replaceMachineResult(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bw-machine-invalidated', {
        detail: { reason: 'circuit-edited', kind: machineResult.kind || null },
      }));
    }
  }, [parts, wires, machineResult, replaceMachineResult]);

  // Detect retro CPU on the board for the Build Machine action
  const hasCp1 = parts.some(p => p.kind === 'kosmos-cp1');
  const microtronics = parts.filter(p => p.kind === MICROTRONIC_KIND);
  const kim1s = parts.filter(p => p.kind === KIM1_KIND);
  const cardiacs = parts.filter(p => p.kind === CARDIAC_KIND);
  const trainerIds = [...(microtronicInstruments ? microtronics : []), ...kim1s, ...cardiacs].map(p => p.id).join('\0');

  useEffect(() => {
    // The six-column keypad needs the phone's instrument width. A palette
    // opened on desktop must not consume half that width after rotation.
    if (trainerIds && rightOpen && narrowScreen) setSelectorsOpen(false);
  }, [trainerIds, rightOpen, narrowScreen]);
  const hasRetroCpu = hasCp1 || parts.some(p => p.kind === 'w65c02' || p.kind === 'z80'
    || p.kind === 'i8086' || p.kind === '8086' || p.kind === 'i8088' || p.kind === '8088');

  // Build Machine action: run the extractor, show result, boot on success.
  // Extractors come from the engine (injected via setEngine) or via the
  // onBuildMachine prop. The host wires the bw-board extractors at boot.
  const handleBuildMachine = useCallback((scene = circuit, clearLoadedMedia = false, runLoadedMedia = false) => {
    const flatCircuit = {
      parts: scene.parts.map(p => ({ id: p.id, kind: p.kind, params: p.params })),
      // flatWire is the canonical dialect reader; this used to be a
      // fifth private copy of it (`w.from?.part || w.from`), which
      // handed a breadboard-hole endpoint straight through as the
      // extractor's `from` string.
      wires: scene.wires.map(flatWire),
    };

    // Try extractors from the engine injection
    const eng = typeof getEngine === 'function' ? getEngine() : {};
    const extractors = {
      extract6502Machine: eng.extract6502Machine,
      extractZ80Machine: eng.extractZ80Machine,
      extract8086Machine: eng.extract8086Machine,
      extractCp1Machine: eng.extractCp1Machine,
    };

    const result = extractMachine(flatCircuit, extractors);
    replaceMachineResult(result);
    builtSignatureRef.current = result ? circuitSignature(scene.parts, scene.wires) : null;

    // On success, notify the host so it can boot the machine. The two
    // extractors shape their bus differently — 6502 memory-maps its
    // chips, the Z80 decodes I/O ports — so both fields travel and the
    // machine constructor reads the one its architecture has.
    if (result.ok && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bw-machine-extracted', {
        detail: machineBootDetail(result, {clearLoadedMedia, runLoadedMedia}),
      }));
    }
    return result;
  }, [circuit, replaceMachineResult]);

  // Breadboard model (persistent across renders)
  const [bbRev, setBbRev] = useState(0);
  const bbBump = useCallback(() => setBbRev(r => r + 1), []);
  const bbWireIdRef = useRef(0);

  const [annotations, setAnnotations] = useState([]);

  // LED cube scan accumulator
  const cubeScanRef = useRef(new CubeScanAccumulator());
  const [cubeScans, setCubeScans] = useState({});

  // Sample pin states for cube when renderState updates
  useEffect(() => {
    if (!renderState || !renderState.pins) return;
    const hasCube = parts.some(p => p.kind === 'led_cube');
    if (!hasCube) return;

    cubeScanRef.current.sample(renderState.timeNs || 0n, renderState.pins);
    const history = cubeScanRef.current.getHistory();
    // Build cubeScans map for all cube parts
    const scans = {};
    for (const p of parts) {
      if (p.kind === 'led_cube') scans[p.id] = history;
    }
    setCubeScans(scans);
  }, [renderState, parts]);

  // Multimeter
  const [placingProbe, setPlacingProbe] = useState(null);
  const [placingPart, setPlacingPart] = useState(null); // {kind, params} riding the cursor
  const [showSchematic, setShowSchematic] = useState(false);
  // Third view: the projected BOARD (docs/PCB-SUPPORT-PLAN.md). Placement
  // edits land in circuit.pcb through setPcbOverrides, so they bump rev
  // and ride the same autosave as every structural change.
  const [showBoard, setShowBoard] = useState(false);
  // Plate view: the circuit as Stud Grid press-stud modules (read-only).
  const [showPlate, setShowPlate] = useState(false);
  const plateActions = useRef(null);
  const [plateSelection, setPlateSelection] = useState(() => new Set());
  // The Plate view (Stud Grid) is opt-in for now: the host's settings turn it
  // on with `bw-settings-change` {key: 'bw-plate-view', value: '1'}, kept in
  // localStorage under the same key.
  const [plateEnabled, setPlateEnabled] = useState(() => {
    try { return localStorage.getItem('bw-plate-view') === '1'; } catch { return false; }
  });
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('bw-circuit-theme') || 'light'; } catch { return 'light'; }
  });
  useEffect(() => {
    const onSettings = event => {
      const {key, value} = event.detail || {};
      if (key === 'bw-plate-view') {
        const on = value === '1';
        setPlateEnabled(on);
        if (!on) setShowPlate(false);
        try { localStorage.setItem('bw-plate-view', on ? '1' : '0'); } catch { /* private mode */ }
        return;
      }
      if (key !== 'bw-circuit-theme' || (value !== 'light' && value !== 'dark')) return;
      setTheme(value);
      try { localStorage.setItem('bw-circuit-theme', value); } catch { /* private mode */ }
    };
    window.addEventListener('bw-settings-change', onSettings);
    return () => window.removeEventListener('bw-settings-change', onSettings);
  }, []);
  const [simPaused, setSimPaused] = useState(false);
  const [simSpeed, setSimSpeed] = useState(1); // target rate; computation can run slower
  const [simStepping, setSimStepping] = useState(false);
  const [simClockError, setSimClockError] = useState(null);
  const [probePlacement, setProbePlacement] = useState(null);
  const handleStartPlacing = useCallback((which) => {
    // Multimeter consumes a placement receipt whenever a probe is armed.
    // Never let the preceding click masquerade as this probe's new click.
    setProbePlacement(null);
    setPlacingProbe(which);
  }, []);
  const handleStopPlacing = useCallback(() => setPlacingProbe(null), []);

  const handleTerminalClickForProbe = useCallback((partId, terminal) => {
    if (!placingProbe) return false;
    const wire = wires.find(w => ['from', 'to'].some(side => {
      const e = wireEndpoint(w, side);
      return e && e.part === partId && e.terminal === terminal;
    }));
    setProbePlacement({ netId: wire?.netId || null, partId, terminal });
    return true;
  }, [placingProbe, wires]);

  // ── Project prop → infer circuit ────────────────────────────────
  // Re-infer when the project's pins change.
  const prevPinsRef = useRef(null);
  const prevCpxRef = useRef(false);
  const prevS040Ref = useRef(false);
  // Set the moment a circuitData FILE is applied (the effect below).
  // Loading an example loads its PROGRAM first; the resulting project
  // change ripples new pins into THIS effect, which used to rebuild
  // the bench from declarations and WIPE the just-loaded file — a race
  // the thermostat happened to win and the blinkenrocket pendant lost
  // (owner screenshot: the inferred 8-of-18-pins bench where the
  // curated seated build should be). A loaded file wins until another
  // file loads or the user explicitly rebuilds via the Infer panel.
  //
  // The ref used to reset to false on every remount, opening a race
  // window where the inference effect could rebuild an "mcu1" bench
  // between mount and the circuitData load. Seeding it from a
  // localStorage flag (written beside the autosave) closes that window.
  // Whether the file that owns the canvas brought its own engine nets.
  const fileNetsRef = useRef(false);
  const fileLoadedRef = useRef(
    // Seed from localStorage so the flag survives remounts.
    (() => { try { return localStorage.getItem('bw-circuit-file-loaded') === '1'; } catch { return false; } })()
    // If the host already has a circuitData prop waiting, inference must
    // not run — the circuitData effect will load the file momentarily.
    || !!circuitData
  );
  const fileRestoreAttemptedRef = useRef(false);
  useEffect(() => {
    const pins = projectData?.pins;
    // The ownership marker protects a loaded file from declaration feedback,
    // but a fresh Circuit starts empty. Restore its paired snapshot BEFORE
    // that marker suppresses inference. A new host file takes precedence.
    // Attempt this only on mount, never after a later File → Open operation.
    if (!fileRestoreAttemptedRef.current) {
      fileRestoreAttemptedRef.current = true;
      if (fileLoadedRef.current && !circuitData) {
        let restored = false;
        try {
          const saved = localStorage.getItem('bw-circuit-autosave');
          restored = !!saved && handleLoad(JSON.parse(saved));
        } catch { /* missing or corrupt storage cannot claim an empty canvas */ }
        if (!restored) {
          fileLoadedRef.current = false;
          try { localStorage.removeItem('bw-circuit-file-loaded'); } catch { /* blocked */ }
        }
      }
    }
    // Onboard-only CPX programs still need their board. A device selection
    // can change while reusing the empty pins array.
    const onboardCpx = makeCodeBoardFor(projectData?.device)?.kind === 'circuit_playground_express';
    const onboardS040 = isEsp32S040Device(projectData?.device);
    if (pins === prevPinsRef.current && onboardCpx === prevCpxRef.current && onboardS040 === prevS040Ref.current) return;
    prevPinsRef.current = pins;
    prevCpxRef.current = onboardCpx;
    prevS040Ref.current = onboardS040;
    if (fileLoadedRef.current) return;

    // No declared pins: the last session's autosaved wiring beats the
    // canned demo - losing an evening's circuit to a reload was the bug.
    if (!onboardCpx && !onboardS040 && !(pins?.length > 0) && typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem('bw-circuit-autosave');
        if (saved) {
          const data = JSON.parse(saved);
          if (data && Array.isArray(data.parts) && data.parts.length > 0) {
            if (handleLoad(migrateStarterAutosave(data), { fileAuthority: false })) return;
          }
        }
      } catch { /* corrupt autosave: fall through to the demo */ }
    }
    // First-open starter: a COMPLETE no-MCU bench circuit, seated and lit.
    // The battery taps directly into the two component strips so this simple
    // example has one visible positive wire and one visible return wire. A
    // rail-plus-jumper layout is electrically equivalent, but unnecessarily
    // draws four wires and makes the starter look duplicated.
    if (!onboardCpx && !onboardS040 && !(pins?.length > 0)) {
      try {
        const bb = addPart('breadboard', {}, 470, 300);
        const bat = addPart('vsource', { variant: '9v', volts: 5 }, 130, 150);
        const r1 = addPart('resistor', { ohms: 1000 }, 0, 0);
        const led = addPart('led', { color: 'red' }, 0, 0, 'led1');
        circuit.seatPart(r1.id, bb.id, computeLeadMap(BB_FOOTPRINTS.resistor, 'b5'));
        circuit.seatPart(led.id, bb.id, computeLeadMap(BB_FOOTPRINTS.led, 'c9'));
        addTapWire(bat.id, 'pos', bb.id, 'a5', '#e74c3c');
        addTapWire(bat.id, 'neg', bb.id, 'a10', '#2c3e50');
        setAnnotations([{ x: 470, y: 130, key: 'starterCircuitNote', text: t('starterCircuitNote', 'en'), color: '#7f8c8d' }]);
        return;
      } catch { /* fall through to the inferred demo */ }
    }
    if (onboardCpx || onboardS040 || pins?.length > 0) {
      // The code PREFILLS the bench: declared pins arrive as a seated
      // breadboard build - chip above the board, parts in the strips,
      // taps from the pins, rails powered. Derivable is derived.
      try {
        circuit.parts.length = 0;
        circuit.wires.length = 0;
        circuit.breadboards = new Map();
        const { notes } = buildSeatedFromDeclarations(circuit, projectData);
        setAnnotations(notes.map((text, i) => ({ x: 470, y: 585 + i * 14, text, color: '#7f8c8d' })));
        return;
      } catch { /* fall through to abstract inference */ }
    }
    const inferStc = onboardCpx || onboardS040 || pins?.length > 0
      ? projectData
      : {
          device: 'STC12C5A60S2',
          clock: 11059200,
          pins: [{ name: 'led1', port: 1, bit: 0, direction: 'output', activeLow: true }],
        };

    const { parts: ip, nets: in_, annotations: ann } = inferCircuit(inferStc);
    loadInferred(ip, in_);
    setAnnotations(ann || []);
  }, [projectData, loadInferred]);

  // ── Buzzer audio ────────────────────────────────────────────────
  // Direct import (no dynamic import — the module guards against
  // missing AudioContext in non-browser environments).
  // Autosave: every structural change lands in localStorage (debounced);
  // a fresh mount with an empty canvas restores the last session's work.
  // Save/load-to-file stays explicit; this is the safety net under it.
  const autosaveTimer = useRef(null);
  useEffect(() => {
    if (typeof localStorage === 'undefined') return undefined;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => {
      try {
        if (parts.length > 0 || fileLoadedRef.current) {
          // File imports may describe connectivity with engine-format nets
          // instead of wires. Keep that connectivity across later autosaves,
          // in the same record shape handleLoad wrote (model/autosave-record.js).
          localStorage.setItem('bw-circuit-autosave', autosaveRecord(circuit.toJSON(),
            { fileNets: fileLoadedRef.current && fileNetsRef.current, nets: circuit.resolvedNets }));
        }
      } catch { /* storage full/blocked: the explicit save still works */ }
    }, 800);
    return () => { if (autosaveTimer.current) clearTimeout(autosaveTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev]);

  // Publish the circuit to the host (harness/integration) once on mount.
  useEffect(() => {
    if (onCircuitReady) onCircuitReady(circuit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onTheme = event => {
      const next = event.detail && event.detail.value;
      if (next !== 'light' && next !== 'dark') return;
      setTheme(next);
      try { localStorage.setItem('bw-circuit-theme', next); } catch { /* private mode */ }
    };
    window.addEventListener('bw-circuit-theme', onTheme);
    return () => window.removeEventListener('bw-circuit-theme', onTheme);
  }, []);

  useEffect(() => {
    return () => stopAllBuzzers();
  }, []);

  // The Scratch green flag is the shared start affordance. Pure circuits do
  // not have an MCU board to drive them, so the flag explicitly enters the
  // designer's simulation mode and opens Instruments; MCU-backed circuits are
  // already externally clocked and simply continue to receive the VM's pin writes.
  useEffect(() => {
    const onGreenFlag = () => {
      // The CLEAR of the run happens HERE, synchronously, not in the [mode]
      // effect below: the host dispatches this event before it starts the
      // VM, so the program's first write lands on a board that has already
      // been reset and armed (armBoardForRun says why that order is the
      // contract). The effect the mode change triggers is told not to clear
      // again; a run restarted while already simulating clears here too.
      //
      // The OWN board is armed even while an external (debugger) board is on
      // screen: the host's VM writes this board, and the host hands the display
      // back to it when that debugger stops (greenFlagArmsOwnBoard says why).
      // The arming is left for the effect to reuse whenever the effect will run
      // again — on the mode change, or on the external board's release.
      const live = liveRef.current;
      if (live.setWired386DXRunning(true)) return;
      simClock.current?.pause(); // discard any target from the previous run
      // SIM is the power: switch it on before arming, so the program's first
      // write lands on a powered board (the mode effect follows after render).
      if (live.circuit && !live.circuit.powered) live.circuit.setPower(true);
      if (greenFlagArmsOwnBoard({ ownBoard: live.board, externalBoard: live.externalBoard })) {
        const armed = armBoardForRun({ board: live.board, parts: live.parts, wires: live.wires, setPin: live.setPin });
        runArmedRef.current = live.mode === 'simulate' && !live.externalBoard ? null : { board: live.board, armed };
      }
      // A run switches to SIM but leaves the instruments as the user left
      // them: a collapsed column stays collapsed (owner, 2026-12-08).
      setMode('simulate');
      simPausedRef.current = false;
      setSimPaused(false);
      if (simClock.current?.restartAfterError()) setSimClockError(null);
      else simClock.current?.wake();
    };
    const onStopAll = () => {
      if (liveRef.current.setWired386DXRunning(false)) return;
      simClock.current?.pause();
      setMode('build');
      // Leaving SIM here makes the host end a coupled run through this same
      // event; that stop is the mode switch, which keeps the pause choice.
      if (leavingSimRef.current) return;
      simPausedRef.current = false;
      setSimPaused(false);
    };
    window.addEventListener('bw-green-flag', onGreenFlag);
    window.addEventListener('bw-stop-all', onStopAll);
    return () => {
      window.removeEventListener('bw-green-flag', onGreenFlag);
      window.removeEventListener('bw-stop-all', onStopAll);
    };
  }, []);

  useEffect(() => {
    if (mode !== 'simulate') return;
    const buzzers = parts.filter(p => TONE_KINDS.has(p.kind));
    if (simPaused && !externalBoard) {
      for (const bz of buzzers) stopBuzzer(bz.id);
      return;
    }
    for (const bz of buzzers) {
      try {
        const tone = readBuzzerTone(bz.id);
        updateBuzzerAudio(bz.id, tone);
      } catch {}
    }
  }, [rev, parts, readBuzzerTone, renderState, simPaused, externalBoard, mode]);

  useEffect(() => {
    if (mode !== 'simulate') stopAllBuzzers();
  }, [mode]);

  // Spectrum beeper: poll debugState.audio() and pipe to updateBuzzerAudio
  useEffect(() => {
    if (!debugState || typeof debugState.audio !== 'function') return;
    const BEEPER_ID = '__spectrum_beeper';
    let raf;
    const poll = () => {
      // The machine audio contract is per-voice. The board's single beeper can
      // render the first voice; multi-voice mixing belongs in readAudio rather
      // than in this one-oscillator helper.
      const voices = debugState.audio() || [];
      const list = Array.isArray(voices) ? voices : [voices];
      updateBuzzerAudio(BEEPER_ID, list[0] || null);
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => { cancelAnimationFrame(raf); stopBuzzer(BEEPER_ID); };
  }, [debugState]);

  // ── Simulation loop ─────────────────────────────────────────────
  // Only runs when no external board is provided (demo mode).
  // When an external board is present, the emulator drives pin events
  // and the UI re-renders via onChange subscription.
  const simClock = useRef(null);
  // What the green-flag handler (above) reads synchronously, and the run it
  // already armed — consumed by the next run of the effect below.
  const liveRef = useRef({});
  liveRef.current = { board: circuit.board, circuit, parts, wires, setPin, externalBoard, mode, setWired386DXRunning };
  const runArmedRef = useRef(null);
  // Whether the previous run of the effect below had an external board: its
  // release is a hand-back mid-run, not a fresh start (designerClockPlan).
  const hadExternalRef = useRef(!!externalBoard);
  const hasExternalBoard = !!externalBoard;

  useEffect(() => {
    // Any run of this effect consumes the green flag's arming: it belongs to
    // the transition that flag caused and to no later edit.
    const armedByFlag = runArmedRef.current;
    runArmedRef.current = null;
    const released = hadExternalRef.current && !hasExternalBoard;
    hadExternalRef.current = hasExternalBoard;
    // Skip scripted sim when external board drives the simulation
    setSimStepping(false);
    setSimClockError(null);
    if (hasExternalBoard || wired386DX.ownsRun) return;

    const mcu = parts.find(p => ['mcu', 'arduino_uno', 'arduino_nano', 'arduino_mega', 'pi_pico', 'pybadge'].includes(p.kind));
    // A project that declares PINs has a program, and the program is the
    // authority on what those pins do. Its writes arrive through the consumer's
    // pin blocks onto this same board, so a demo blink on top of them is two
    // authors on one pin. The rule is a named predicate in model/simulation.js
    // because inside this effect there is no way to test it but to render the
    // whole designer.
    const demoBlinkApplies = !hasCp1 && demoPinScriptApplies({ hasMcu: !!mcu, stc });
    // No MCU is NOT "no simulation": pure circuits (battery+LED, FG+scope,
    // RC charge) need the clock just as much. Only the demo pin script
    // below is MCU-conditional.

    // Reset stale board state (cap voltages, LED history) for EVERY circuit and
    // arm the MCU pins — unless the green flag already did, before the program
    // started; doing it again here, after the program's first write, wiped it.
    // A board handed back by an external engine mid-run resumes its clock with
    // what the program wrote to it intact.
    const plan = designerClockPlan({ armedByFlag, board: circuit.board, released });
    const { outputPins } = mode !== 'simulate' ? {outputPins: []}
      : plan === 'reuse' ? armedByFlag.armed
        : plan === 'resume' ? classifyRunPins({ parts, wires })
          : armBoardForRun({ board: circuit.board, parts, wires, setPin });

    // A demo pin script is only a placeholder for projects WITHOUT a program.
    // Both its phase and its transitions follow processed simulation time.
    let lastDemoLevel = null;
    const applyDemo = timeNs => {
      if (!demoBlinkApplies || mode !== 'simulate') return;
      const {high} = designerDemoPhase(timeNs);
      if (high === lastDemoLevel) return;
      lastDemoLevel = high;
      for (const pin of outputPins) setPin(pin, 'quasi', high);
    };
    const clock = createDesignerLiveClock({
      getTime: () => circuit.board.getTime(),
      advanceToLive,
      isPaused: () => mode !== 'simulate' || simPausedRef.current,
      getSpeed: () => simSpeedRef.current,
      limitTarget: (now, target) => {
        if (!demoBlinkApplies || mode !== 'simulate') return target;
        const {nextNs} = designerDemoPhase(now);
        return nextNs < target ? nextNs : target;
      },
      onBeforeAdvance: applyDemo,
      onProgress: receipt => applyDemo(BigInt(receipt.processedTimeNs)),
      onStepping: setSimStepping,
      onError: error => {
        simPausedRef.current = true;
        setSimPaused(true);
        setSimClockError(error.message);
      },
    });
    simClock.current = clock;
    clock.start();
    return () => {
      clock.stop();
      if (simClock.current === clock) simClock.current = null;
    };
    // hasExternalBoard: the clock must restart when an external board is
    // released, or the board handed back stays unclocked (task B8).
  }, [mode, parts, wires, stc, hasExternalBoard, wired386DX.ownsRun, advanceToLive]);

  // Refs so pause/speed act immediately without rebuilding the clock.
  const simPausedRef = useRef(false); simPausedRef.current = simPaused;
  // True while this designer's own Build switch asks the host to stop (onStopAll).
  const leavingSimRef = useRef(false);
  const simSpeedRef = useRef(1); simSpeedRef.current = simSpeed;

  const handleSimStep = useCallback(() => {
    // One 50ms simulated tick, yielded asynchronously while remaining paused.
    simClock.current?.step();
  }, []);

  const handleSimPause = useCallback(() => {
    const paused = !simPausedRef.current;
    simPausedRef.current = paused;
    setSimPaused(paused);
    if (paused) simClock.current?.pause();
    else simClock.current?.wake();
  }, []);

  const requestControlSettling = useCallback(() => {
    // An external emulator alone owns its clock. UI edits never advance it.
    if (!externalBoard) simClock.current?.requestAdvance(1n * MS);
  }, [externalBoard]);

  // ── Part placement — find empty space ────────────────────────────
  const handleAddPart = useCallback((kind, params) => {
    // Find a position whose BODY does not overlap an existing body and does
    // not hang off the canvas.
    //
    // This used to compare centre points with a fixed 60x50 clearance and
    // clamp the CENTRE to the working area. Both are size-blind, and a
    // controller board is 400x294: an Uno's centre at the (40, 40) corner
    // spans x -160..240, so most of the board sat outside the canvas, and
    // "not within 60px of another centre" called a spot free that the board
    // then completely covered — the other part's wires still running to it
    // underneath. Small parts never showed it because 60x50 is about their
    // size; every dev board did.
    //
    // footprintOf is the canvas's OWN sizer — it is what hit-testing and the
    // placement ghost already use, and it knows that a dev board's size comes
    // from boardVisualGeometry rather than its sidecar (an Uno's sidecar says
    // 180x120, which is not what gets drawn). Adding a fourth opinion about
    // how big a part is would be how these drift apart again.
    const AREA = { left: 40, top: 40, right: 660, bottom: 460 };
    const GAP = 20;
    const size = footprintOf({ kind });
    const boxes = parts.map(p => ({ x: p.x, y: p.y, ...footprintOf(p) }));
    // Clamp so the BODY fits the area. A part wider than the area cannot,
    // so it centres instead of being pushed to an edge it overhangs anyway.
    const span = (lo, hi, extent) => {
      const a = lo + extent / 2;
      const b = hi - extent / 2;
      return a <= b ? [a, b] : [(lo + hi) / 2, (lo + hi) / 2];
    };
    const [minX, maxX] = span(AREA.left, AREA.right, size.w);
    const [minY, maxY] = span(AREA.top, AREA.bottom, size.h);
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

    let x = clamp(200, minX, maxX), y = clamp(200, minY, maxY);
    const spacing = 80;
    let found = false;
    // Spiral outward from center to find empty spot
    for (let ring = 0; ring < 10 && !found; ring++) {
      for (let dx = -ring; dx <= ring && !found; dx++) {
        for (let dy = -ring; dy <= ring && !found; dy++) {
          if (Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue; // only border
          const cx = snapToGrid(200 + dx * spacing);
          const cy = snapToGrid(200 + dy * spacing);
          if (cx < minX || cy < minY || cx > maxX || cy > maxY) continue;
          const overlaps = boxes.some(o =>
            Math.abs(o.x - cx) < (o.w + size.w) / 2 + GAP &&
            Math.abs(o.y - cy) < (o.h + size.h) / 2 + GAP
          );
          if (!overlaps) { x = cx; y = cy; found = true; }
        }
      }
    }
    // Generate a declaration name for parts that produce blocks
    const declarable = ['led', 'buzzer', 'button', 'potentiometer'];
    const existingNames = parts.filter(p => p.declName).map(p => p.declName);
    const declName = declarable.includes(kind) ? generatePartName(kind, existingNames) : undefined;
    addPart(kind, params, x, y, declName);
  }, [addPart, parts]);

  // Snap-to-grid on move (drag)
  const handleMovePart = useCallback((partId, x, y) => {
    movePart(partId, snapToGrid(x), snapToGrid(y));
  }, [movePart]);

  // Raw move without snap (fine nudge with Shift+arrow)
  const handleNudgePart = useCallback((partId, x, y) => {
    movePart(partId, x, y);
  }, [movePart]);

  // ── Copy/paste ────────────────────────────────────────────────────
  const clipboardRef = useRef(null);
  const [canPaste, setCanPaste] = useState(false);

  const handleCopy = useCallback((partIds) => {
    if (!partIds || partIds.size === 0) return;
    const idSet = partIds instanceof Set ? partIds : new Set(partIds);
    const copiedParts = parts.filter(p => idSet.has(p.id)).map(p => ({ ...p, params: { ...p.params } }));
    // Wires where both ends are in the copied set
    // wireEndpoint already returns a fresh object per side, so the copy the
    // clipboard needs falls out of reading through the canonical accessor.
    const copiedWires = wires.flatMap(w => {
      const from = wireEndpoint(w, 'from');
      const to = wireEndpoint(w, 'to');
      if (!from || !to || !idSet.has(from.part) || !idSet.has(to.part)) return [];
      return [{ ...w, from, to }];
    });
    clipboardRef.current = { parts: copiedParts, wires: copiedWires };
    setCanPaste(copiedParts.length > 0);
  }, [parts, wires]);

  const handlePaste = useCallback(() => {
    if (!clipboardRef.current) return;
    const { parts: srcParts, wires: srcWires } = clipboardRef.current;
    if (srcParts.length === 0) return;

    const OFFSET = 40;
    const idMap = new Map(); // old id → new id
    const newIds = [];

    for (const src of srcParts) {
      const existingNames = parts.map(p => p.declName).filter(Boolean);
      let declName;
      if (src.declName) {
        const base = src.declName.replace(/\d+$/, '');
        for (let i = 1; ; i++) {
          const candidate = base + i;
          if (!existingNames.includes(candidate) && ![...idMap.values()].some((_, idx) => srcParts[idx]?.declName === candidate)) {
            declName = candidate;
            existingNames.push(candidate);
            break;
          }
        }
      }
      const p = addPart(src.kind, { ...src.params }, snapToGrid(src.x + OFFSET), snapToGrid(src.y + OFFSET), declName);
      if (p) {
        if (src.rotation) p.rotation = src.rotation;
        if (src.carrier) setCarrier(p.id, src.carrier);
        idMap.set(src.id, p.id);
        newIds.push(p.id);
      }
    }

    // Re-create internal wires with new IDs
    for (const w of srcWires) {
      const f = wireEndpoint(w, 'from');
      const t = wireEndpoint(w, 'to');
      if (!f || !t) continue;
      const fromId = idMap.get(f.part);
      const toId = idMap.get(t.part);
      if (fromId && toId) {
        addWire(fromId, f.terminal, toId, t.terminal);
      }
    }

    // Select the pasted parts
    setSelectedParts(new Set(newIds));
  }, [parts, addPart, addWire, setCarrier, setSelectedParts]);

  // Node voltages and warnings from getRenderState (if available)
  const nodeVoltages = {};
  const warnings = [];
  if (renderState) {
    for (const { net, voltage } of renderState.nodeVoltages || []) {
      nodeVoltages[net] = voltage;
    }
    warnings.push(...(renderState.warnings || []));
  } else if (rev >= 0) {
    // Fallback for boards without getRenderState
    const seenNets = new Set();
    for (const w of wires) {
      if (!seenNets.has(w.netId)) {
        seenNets.add(w.netId);
        try { nodeVoltages[w.netId] = readNodeVoltage(w.netId); } catch {}
      }
    }
  }

  const handleControlChange = useCallback((partId, value) => {
    setControl(partId, value);
    // One board, one truth — for WRITES too: while the debugger drives an
    // external board, the pot the user rolls must reach THAT board or the
    // emulator's ADC keeps reading the untouched internal one.
    if (externalBoard && externalBoard.setControl) {
      try { externalBoard.setControl(partId, value); } catch { /* board mid-rebuild */ }
    }
    requestControlSettling();
  }, [setControl, requestControlSettling, externalBoard]);

  // Buttons follow the same one-board-one-truth WRITE rule as the pot
  // above. They didn't, and it was the last link in the pendant chain
  // (owner report 2026-08-16): with the debugger driving an external
  // board, a press reached only the idle internal board — the firmware
  // polled a pin the press never touched, on every target kind.
  const handleButtonDown = useCallback((partId) => {
    setControl(partId, 1);
    if (externalBoard && externalBoard.setControl) {
      try { externalBoard.setControl(partId, 1); } catch { /* board mid-rebuild */ }
    }
    requestControlSettling();
  }, [setControl, requestControlSettling, externalBoard]);

  const handleButtonUp = useCallback((partId) => {
    setControl(partId, 0);
    if (externalBoard && externalBoard.setControl) {
      try { externalBoard.setControl(partId, 0); } catch { /* board mid-rebuild */ }
    }
    requestControlSettling();
  }, [setControl, requestControlSettling, externalBoard]);

  // A keypad key press/release: sets the device's `pressed` param so the
  // engine stamps/unstamps the row-column bridge (-1 = none). Same
  // one-board-one-truth rule as buttons for an external board.
  const handleKeypadKey = useCallback((partId, key) => {
    if (key && typeof key === 'object' && key.ps2) {
      const verb = key.down ? 'keyDown' : 'keyUp';
      const localBoard = circuit && circuit.board;
      if (localBoard && localBoard.setDeviceControl) localBoard.setDeviceControl(partId, verb, key.ps2);
      if (externalBoard && externalBoard.setDeviceControl) {
        try { externalBoard.setDeviceControl(partId, verb, key.ps2); } catch { /* board mid-rebuild */ }
      }
      requestControlSettling();
      return;
    }
    setPartParam(partId, 'pressed', key);
    if (externalBoard && externalBoard.setPartParam) {
      try { externalBoard.setPartParam(partId, 'pressed', key); } catch { /* board mid-rebuild */ }
    }
    requestControlSettling();
  }, [setPartParam, requestControlSettling, externalBoard, circuit]);

  const handleSetPartParam = useCallback((partId, param, value) => {
    setPartParam(partId, param, value);
    if (externalBoard && externalBoard.setPartParam) {
      try { externalBoard.setPartParam(partId, param, value); } catch { /* board mid-rebuild */ }
    }
    requestControlSettling();
  }, [setPartParam, requestControlSettling, externalBoard]);

  const handleMicrotronicProgram = useCallback((partId, source) => {
    if (saveMicrotronicProgram(circuit, partId, source)) {
      // The hook publishes an edit revision for autosave. The canonical source
      // is already in the model; the device treats this repeat as idempotent.
      setPartParam(partId, 'program', source);
      if (externalBoard && externalBoard !== circuit.board) externalBoard.setPartParam?.(partId, 'program', source);
    }
  }, [circuit, setPartParam, externalBoard]);

  const handleMicrotronicExecutionMode = useCallback((partId, mode) => {
    if (saveMicrotronicExecutionMode(circuit, partId, mode)) {
      handleSetPartParam(partId, 'executionMode', mode);
    }
  }, [circuit, handleSetPartParam]);

  const handleKim1Program = useCallback((partId, source) => {
    if (saveKim1Program(circuit, partId, source)) {
      setPartParam(partId, 'program', source);
      if (externalBoard && externalBoard !== circuit.board) externalBoard.setPartParam?.(partId, 'program', source);
    }
  }, [circuit, setPartParam, externalBoard]);

  const handleCardiacProgram = useCallback((partId, program) => {
    if (saveCardiacProgram(circuit, partId, program)) {
      const accepted = circuit.getPart(partId).params.program;
      setPartParam(partId, 'program', accepted);
      if (externalBoard && externalBoard !== circuit.board) externalBoard.setPartParam?.(partId, 'program', accepted);
    }
  }, [circuit, setPartParam, externalBoard]);

  useEffect(() => {
    const persistAccepted = event => {
      const partId = event.detail?.partId;
      if (typeof partId !== 'string') return;
      const program = acceptedCardiacProgram(activeBoard, circuit.getPart(partId), event.detail?.program);
      if (program) handleCardiacProgram(partId, program);
    };
    window.addEventListener(CARDIAC_PROGRAM_EVENT, persistAccepted);
    return () => window.removeEventListener(CARDIAC_PROGRAM_EVENT, persistAccepted);
  }, [activeBoard, circuit, handleCardiacProgram]);

  const handleTrainerRun = useCallback(() => {
    if (!externalBoard && mode !== 'simulate') {
      // The device has already accepted RUN. Reusing this board is essential:
      // normal fresh simulation arming resets it, erasing that accepted run.
      runArmedRef.current = {board: circuit.board, armed: classifyRunPins({parts, wires})};
    }
    setMode('simulate');
    simPausedRef.current = false;
    setSimPaused(false);
    if (!externalBoard) simClock.current?.wake();
  }, [circuit, parts, wires, mode, externalBoard, microtronicInstruments, microtronics.length]);

  useEffect(() => {
    const handle = event => {
      if (event.detail?.board !== activeBoard || circuit.getPart(event.detail.partId)?.kind !== 'kim-1') return;
      if (typeof event.detail.program === 'string') handleKim1Program(event.detail.partId, event.detail.program);
      if (event.detail.run) handleTrainerRun();
    };
    window.addEventListener('bw-kim1-control', handle);
    return () => window.removeEventListener('bw-kim1-control', handle);
  }, [activeBoard, circuit, handleKim1Program, handleTrainerRun]);

  useEffect(() => {
    const handle = ({detail}) => {
      if (detail?.board !== activeBoard || circuit.getPart(detail.partId)?.kind !== MICROTRONIC_KIND) return;
      if (typeof detail.program === 'string') handleMicrotronicProgram(detail.partId, detail.program);
      if (detail.executionMode) handleMicrotronicExecutionMode(detail.partId, detail.executionMode);
      if (detail.run) handleTrainerRun();
      // HALT on the Microtronic ends the circuit run: back to Build.
      if (detail.halt) {
        simClock.current?.pause();
        setMode('build');
      }
    };
    window.addEventListener('bw-microtronic-control', handle);
    return () => window.removeEventListener('bw-microtronic-control', handle);
  }, [activeBoard, circuit, handleMicrotronicProgram, handleMicrotronicExecutionMode, handleTrainerRun]);

  const handleLoadCircuit = useCallback((inferredParts, inferredNets, ann) => {
    loadInferred(inferredParts, inferredNets);
    circuit.analysisBlockers = [];
    circuit.sourceDocuments = [];
    circuit.sourceAnalysis = null;
    // An EXPLICIT rebuild hands the canvas back to inference: future
    // declaration edits may re-derive again.
    fileLoadedRef.current = false;
    try { localStorage.removeItem('bw-circuit-file-loaded'); } catch { /* ok */ }
    setAnnotations(ann || []);
    setSelectedParts(new Set());
    setSelectedWire(null);
    setMode('build');
  }, [loadInferred, circuit]);

  // Clear everything: wipe parts/wires/boards/annotations, save history
  // so Ctrl+Z recovers, and clear the autosave slot deliberately.
  const handleClear = useCallback(() => {
    circuit._saveHistory();
    circuit.parts.length = 0;
    circuit.wires.length = 0;
    circuit.breadboards = new Map();
    circuit.analysisBlockers = [];
    circuit.sourceDocuments = [];
    circuit.sourceAnalysis = null;
    // A cleared canvas is a new circuit: no engine state, time 0.
    circuit._syncNetlist({ fresh: true });
    setAnnotations([]);
    setSelectedParts(new Set());
    setSelectedWire(null);
    setMode('build');
    fileLoadedRef.current = false;
    try { localStorage.removeItem('bw-circuit-autosave'); } catch { /* ok */ }
    try { localStorage.removeItem('bw-circuit-file-loaded'); } catch { /* ok */ }
  }, [circuit]);

  // Save circuit to JSON file download
  const handleSave = useCallback(() => {
    const json = JSON.stringify(circuit.toJSON(), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'circuit.json';
    a.click();
    URL.revokeObjectURL(url);
  }, [circuit]);

  // Load circuit from JSON file
  const handleLoad = useCallback((data, { fileAuthority = true } = {}) => {
    if (!data || !Array.isArray(data.parts)) return false;
    // fromJSON owns the parsing: it normalizes the gallery's legacy flat
    // wire format, drops malformed wires instead of crashing, and restores
    // breadboard occupancy AND hole wires (this inline copy used to lose
    // the hole wires, so loaded saves stopped conducting through the rails).
    let parsed;
    try {
      parsed = Circuit.fromJSON(data);
    } catch (e) {
      console.error('circuit load rejected:', e);
      return false; // a bad file must never take the designer down
    }
    replaceMachineResult(null);
    // File-menu and canvas loads also use this handler directly.
    // Establish file authority before publishing any model change: a host
    // can echo the derived device/pins back during that publication, and
    // inference must not replace the circuit the user just opened.
    // Inferred autosaves keep their existing lower priority than new pins.
    if (fileAuthority) {
      fileLoadedRef.current = true;
      try {
        // Pair the marker with this successfully parsed file synchronously:
        // an immediate reload, or an intentionally empty file, must not
        // recover the previous circuit while the debounce is still pending.
        fileNetsRef.current = carriesFileNets(data);
        localStorage.setItem('bw-circuit-autosave', autosaveRecord(parsed.toJSON(),
          { fileNets: fileNetsRef.current, nets: data.nets }));
        localStorage.setItem('bw-circuit-file-loaded', '1');
      } catch {
        // In-memory ownership still protects this session. A failed write
        // must not leave an older snapshot marked as the newly opened file.
        try { localStorage.removeItem('bw-circuit-file-loaded'); } catch { /* blocked */ }
      }
    }
    // Save current state first so Ctrl+Z recovers the previous circuit
    circuit._saveHistory();
    circuit.vcc = parsed.vcc;
    circuit.parts = parsed.parts;
    circuit.wires = parsed.wires;
    circuit.breadboards = parsed.breadboards;
    circuit.analysisBlockers = parsed.analysisBlockers;
    circuit.sourceDocuments = parsed.sourceDocuments;
    circuit.sourceAnalysis = parsed.sourceAnalysis;
    // Generated per-device benches carry {parts, nets} (engine-format nets,
    // no wires). syncWithExternalNets feeds these directly to setNetlist,
    // which is strictly more truthful than the wire→net derivation that
    // _syncNetlist performs — the bench generator already computed the nets.
    //
    // `fresh`: a loaded file is a different circuit, so it starts at time 0
    // with no engine state carried over from the bench it replaces.
    if (Array.isArray(data.nets) && data.nets.length > 0) {
      circuit.syncWithExternalNets(data.nets, { fresh: true });
    } else {
      circuit._syncNetlist({ fresh: true });
    }
    circuit._saveHistory();
    // Inference notes describe the starter, not an independently loaded file.
    // Clear only after parsing and installing the replacement have succeeded.
    setAnnotations([]);
    setSelectedParts(new Set());
    setSelectedWire(null);
    setMode('build');
    // A loaded file always deserves a fresh fit — keying auto-fit on part
    // COUNT skipped it whenever the new file matched the old project's
    // count (SOS opened half off-screen, self-taken screenshot).
    setFitToken(t => t + 1);
    return true;
  }, [circuit, replaceMachineResult]);

  // The host can retire pending work only after a manual replacement succeeds.
  const handleFileLoad = useCallback(data => {
    const loaded = handleLoad(data);
    if (loaded) onCircuitFileLoaded?.();
    return loaded;
  }, [handleLoad, onCircuitFileLoaded]);

  // ── circuitData prop: load an example or saved circuit declaratively ──
  // When circuitData changes to a non-null value, load it. The previous
  // state is pushed to history first, so Ctrl+Z recovers unsaved work.
  // The designer tolerates a circuit without matching pin declarations —
  // standalone circuits have no MCU; the host loads program.bw separately
  // if needed.
  const prevCircuitDataRef = useRef(null);
  useEffect(() => {
    if (!circuitData || circuitData === prevCircuitDataRef.current) return;
    prevCircuitDataRef.current = circuitData;
    // The example gallery's circuit files predate the breadboard world:
    // flat wire records, abstract vcc/gnd symbols, an mcu with no pin list.
    // When such a file arrives WITH declared pins, the declarations carry
    // strictly more truth — build the seated bench from them and let the
    // legacy file inform nothing. Modern files (endpoint objects) load
    // verbatim.
    const legacy = Array.isArray(circuitData.wires) &&
      circuitData.wires.some(isLegacyFlatWire);
    // A file carrying seats or hole wires was deliberately RE-AUTHORED as a
    // breadboard build — the seated-catalog generator keeps the original
    // flat wires as electrical truth, so the wire dialect alone no longer
    // means "predates the breadboard world". Discarding such a file for the
    // declaration-built bench threw away every shipped MCU seat (the owner
    // saw 187 re-authored examples all render the chip floating).
    const reauthored = (Array.isArray(circuitData.holeWires) && circuitData.holeWires.length > 0) ||
      (Array.isArray(circuitData.parts) && circuitData.parts.some(p => p && p.seat));
    // "The declarations carry strictly more truth" is only true when the
    // file holds nothing the declaration bench can rebuild. The bench
    // synthesizes exactly LED+resistor / button / potentiometer per pin —
    // so a legacy file carrying ANY other part kind (an SSD1306, an LCD,
    // a 7-segment block, an LM358, a buzzer…) knows more than the pins
    // do, and rebuilding turned the Pocket Calculator's OLED + 15-key
    // matrix into eight generic LEDs (owner report, and five more
    // instrument examples lost their displays the same way).
    const SYNTHESIZABLE = /^(breadboard|vcc|gnd|vsource|battery|led|resistor|button|potentiometer|slide_switch|mcu|stc_mcu|arduino_(uno|nano)|pi_pico|attiny\d*)/;
    const richFile = Array.isArray(circuitData.parts) &&
      circuitData.parts.some(p => p && p.kind && !SYNTHESIZABLE.test(p.kind));
    const pins = projectData?.pins;
    // fileOnly: the host says this circuit arrived WITHOUT a program — a
    // pure-circuit example. Pins still in the project then belong to
    // whatever was loaded before, and inferring from them would rebuild
    // the PREVIOUS bench over this file (that is exactly what happened:
    // examples 47-53 all showed example 46's 19-part board).
    if (legacy && !reauthored && !richFile && pins?.length > 0 && !circuitData.fileOnly) {
      try {
        circuit._saveHistory();
        circuit.parts.length = 0;
        circuit.wires.length = 0;
        circuit.breadboards = new Map();
        circuit.analysisBlockers = [];
        circuit.sourceDocuments = [];
        circuit.sourceAnalysis = null;
        const { notes } = buildSeatedFromDeclarations(circuit, projectData);
        circuit._syncNetlist({ fresh: true });
        circuit._saveHistory();
        replaceMachineResult(null);
        setSelectedParts(new Set());
        setSelectedWire(null);
        setMode('build');
        setAnnotations(notes.map((text, i) => ({ x: 470, y: 585 + i * 14, text, color: '#7f8c8d' })));
        return;
      } catch { /* fall through: load the file as-is */ }
    }
    // This effect runs outside a React event. Lite still embeds this package
    // under React 16, where the four handleLoad state updates plus this
    // annotation clear would otherwise flush as separate full-designer
    // commits. They describe one atomic file load, so commit them together.
    let loaded = false;
    ReactDOM.unstable_batchedUpdates(() => {
      loaded = handleLoad(circuitData);
      // The file's canvas is CLEAN: annotations from a previous inference
      // run must not survive onto it (the pendant showed the curated
      // build with the inferred bench's '8 of 18 pins' notes still
      // underneath — owner screenshot; they are SVG text, which even the
      // deployed verifier's innerText probe could not see).
      if (loaded) setAnnotations([]);
    });
    // The shared loader owns both precedence and persistence. Do not re-arm
    // a stale marker after a rejected file or a failed storage write.
    if (!loaded) return;
    // Apply the manifest preference once, after the example is accepted.
    setRightOpen(debuggerOnRef.current || circuitData.openInstruments === true);
    // Auto-seat: if a breadboard and an unseated MCU-class part both exist,
    // seat the MCU onto the breadboard. Many legacy examples ship the MCU
    // floating off the breadboard; this is the leveraged fix rather than
    // re-authoring 200 circuits.
    try {
      const mcuKinds = new Set(['mcu', 'stc_mcu', 'arduino_nano', 'arduino_uno', 'pi_pico', 'pybadge', 'attiny85', 'attiny88', 'attiny88_qfn32', 'attiny13', 'attiny2313']);
      const bb = circuit.parts.find(p => p.kind === 'breadboard');
      const unseatMcu = circuit.parts.find(p => mcuKinds.has(p.kind) && !p.seat);
      const footprint = breadboardFootprintForPart(unseatMcu, BB_FOOTPRINTS);
      // Only into columns nothing else uses (model/auto-seat.js): the
      // board's own parts keep their strips, and a full board leaves the
      // MCU where the file put it.
      const board = bb && circuit.breadboards?.get(bb.id);
      const landing = (circuit.wires || []).flatMap(w => [w.from, w.to])
        .filter(end => end && typeof end === 'object' && end.board === bb?.id).map(end => end.hole);
      const ref = bb && unseatMcu && footprint ? freeSeatHole(board, footprint, { extraHoles: landing }) : null;
      if (ref) {
        circuit.seatPart(unseatMcu.id, bb.id, computeLeadMap(footprint, ref));
      }
    } catch { /* seating failed — leave as-is */ }
    if (circuitData.bootWiredExample && onWiredBootReady) {
      const result = handleBuildMachine(circuit, true);
      onWiredBootReady(circuitData, circuit.board, result);
    }
  }, [circuitData, handleLoad, projectData, circuit, handleBuildMachine, onWiredBootReady, replaceMachineResult]);

  const handleBreadboardLayout = useCallback(async (seated) => {
    const {autoSeatCircuit, floatCircuit} = await import('../model/seat-circuit.js');
    const current = circuit.toJSON();
    const parts = new Set(current.parts.filter(part => part.kind !== 'breadboard').map(part => part.id));
    const connectivity = nets => JSON.stringify(nets.map(net => [...new Set(net.terminals
      .filter(pin => parts.has(pin.part)).map(pin => `${pin.part}:${pin.terminal}`))].sort().join(','))
      .filter(net => net.includes(',')).sort());
    const original = connectivity(circuit.board.nets);
    const floating = current.parts.some(part => part.kind === 'breadboard') ?
      floatCircuit(current, circuit.board.nets) : current;
    const result = seated ? autoSeatCircuit(floating).circuit : floating;
    if (!result || connectivity(Circuit.fromJSON(result).board.nets) !== original) return false;
    return handleFileLoad(result);
  }, [circuit, handleFileLoad]);

  // ── Main-menu File/ integration ─────────────────────────────────
  // The host's menu bar dispatches 'bw-circuit-file' CustomEvents with
  // detail.action = 'load'|'save'|'import'|'export'. Map each to the
  // SAME handlers the ⋯ menu uses — one handler set, no duplication.
  // For import/export, set fileAction state so BoardCanvas opens the
  // format-picker submenu.
  const [fileAction, setFileAction] = useState(null);
  const [hostTransferReport, setHostTransferReport] = useState(null);
  useEffect(() => {
    const handler = (e) => {
      const action = e.detail?.action;
      if (action === 'save') { handleSave(); return; }
      if (action === 'load') {
        // Same file-picker as the ⋯ menu's Open
        const input = document.createElement('input');
        input.type = 'file'; input.accept = '.json';
        input.onchange = () => {
          const f = input.files?.[0]; if (!f) return;
          const reader = new FileReader();
          reader.onload = () => { try { handleFileLoad(JSON.parse(String(reader.result))); } catch {} };
          reader.readAsText(f);
        };
        input.click();
        return;
      }
      if (action === 'import' || action === 'export') {
        setFileAction(action); // BoardCanvas FileMenu opens the submenu
      }
    };
    window.addEventListener('bw-circuit-file', handler);
    return () => window.removeEventListener('bw-circuit-file', handler);
  }, [handleSave, handleFileLoad]);

  // All keyboard shortcuts are handled by BoardCanvas (single focus scope).
  const handleUndo = useCallback(() => undo(), [undo]);
  const handleRedo = useCallback(() => redo(), [redo]);
  const handleSelectAll = useCallback(() => {
    setSelectedParts(new Set(parts.map(p => p.id)));
  }, [parts]);

  // What this board IS right now. `LIVE` was shown for any attached board,
  // which is wrong the moment the debugger halts: the pins stop moving and the
  // label still claims the emulator is driving them.
  //
  // The distinction that matters is not running-vs-stopped but WHOSE time
  // stopped (DEBUG-CONTROL-MODEL §3.1). On an emulator, halting stops program
  // time and the board with it — everything on screen is exactly true. On a
  // live chip it stops the program and nothing else: capacitors discharge,
  // motors coast, someone keeps turning the pot. `skewNs` is precisely that
  // difference, so a non-zero one turns this from a frozen world into a
  // SNAPSHOT of one that kept moving, and it has to say so.
  const halted = !!(debugState && debugState.halted);
  const skewNs = (debugState && debugState.skewNs) || 0n;
  const staleBy = Number(skewNs) / 1e6;

  // simulationOnly: true = simulator target (values available),
  // false = live hardware (no nodeVoltage, no branchCurrent, no ledBrightness).
  // undefined = not specified, assume simulator if board exists.
  const hasSimulation = simulationOnly !== false;

  // When simulation is unavailable, don't show voltage labels or meter readings.
  // The wiring is still correct — you can see parts and connections — but
  // the numbers would be fabricated, which is worse than absent.
  const effectiveNodeVoltages = hasSimulation ? nodeVoltages : {};


  // DRC, memoized on TOPOLOGY + a warnings content stamp. This ran as an
  // IIFE on every render, so the 10 Hz renderState tick re-ran the full
  // DRC sweep (deriveNets showed in the run-mode CPU profile). `warnings`
  // is rebuilt per render, so the stamp — not the array identity — is the
  // honest key; engine warnings rarely change, so the memo holds through
  // run-time ticks and re-runs on any edit via rev.
  const warnStamp = warnings.map(w => `${w.type || ''}:${w.partId || ''}:${(w.message || '').length}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drcWarningsMemo = React.useMemo(() => {
    try {
      // Build is unpowered (the mode is the power switch), but Circuit Check
      // reads a powered board: check a powered copy, settled like the DRC
      // tests settle theirs, instead of reporting nothing while editing.
      let drc;
      if (circuit.board?.powered) drc = runDrc(circuit, circuit.board);
      else {
        try {
          const copy = Circuit.fromJSON(circuit.toJSON());
          copy.setPower(true);
          copy.advanceTo(25_000_000n);
          drc = runDrc(copy, copy.board);
        } catch { drc = []; }
      }
      if (circuit.netlistError) {
        drc.unshift({
          severity: 'error',
          rule: 'netlist-rejected',
          partId: parts[0]?.id,
          explanation: `The engine rejected this circuit — the board is ` +
            `inactive until this is fixed: ${circuit.netlistError}`,
        });
      }
      for (const w of warnings) {
        if (w.partIds && w.partIds.length > 0) {
          for (const pid of w.partIds) {
            drc.push({
              severity: w.severity || 'warning',
              rule: w.type || 'engine',
              partId: pid,
              explanation: w.message,
              unratedIds: w.unratedIds,
            });
          }
        } else {
          drc.push({
            severity: w.severity || 'warning',
            rule: w.type || 'engine',
            partId: w.partId || parts.find(p => p.kind === 'mcu')?.id || parts[0]?.id,
            explanation: w.message,
          });
        }
      }
      const partIds = new Set(parts.map(p => p.id));
      return drc.filter(w => !w.partId || partIds.has(w.partId));
    } catch (e) { return []; }
  }, [rev, parts, circuit, warnStamp]);

  let statusText = null;
  if (!hasSimulation && externalBoard) {
    statusText = 'HARDWARE — voltage/current readings need the simulator';
  } else if (externalBoard && halted && staleBy > 0) {
    statusText = `SNAPSHOT — the board kept running for ${
      staleBy < 1000 ? `${staleBy.toFixed(0)} ms` : `${(staleBy / 1000).toFixed(1)} s`
    } while the program was stopped`;
  } else if (externalBoard && halted) {
    statusText = 'PAUSED — program and board are frozen together';
  } else if (externalBoard) statusText = 'LIVE — emulator driving pins';
  else if (mode === 'simulate') {
    statusText = simClockError ? 'STOPPED — simulation error'
      : simStepping ? 'STEPPING — circuit simulation'
      : simPaused ? 'PAUSED — circuit simulation'
      : 'SIMULATING — circuit';
  }
  else if (placingProbe) statusText = `Placing probe ${placingProbe} — click a terminal`;

  const german = /^de/i.test(lang);
  const railToggle = (name, open, onClick) => {
    const label = german ? `${name} ${open ? 'einklappen' : 'ausklappen'}` :
      `${open ? 'Collapse' : 'Expand'} ${name}`;
    return <button type="button" onClick={onClick} aria-label={label} aria-expanded={open} title={label}
      style={{width: 20, height: 20, flex: '0 0 20px', padding: 0, border: '1px solid #94a3b8',
        borderRadius: 6, background: theme === 'dark' ? '#263448' : '#fff',
        color: theme === 'dark' ? '#e2e8f0' : '#334155', cursor: 'pointer'}}>
      {open ? '⌄' : '›'}
    </button>;
  };
  const partsLabel = german ? 'Bauteile' : 'Parts';
  const examplesLabel = german ? 'Beispiele' : 'Examples';
  const partsToggle = railToggle(partsLabel, partsOpen, () => setPartsOpen(value => !value));
  const examplesToggle = railToggle(examplesLabel, examplesOpen, examplesOpen ? () => setExamplesOpen(false) : openExamples);
  const collapsedRail = (toggle, label) => <div style={{display: 'flex', alignItems: 'center',
    gap: 5, padding: '3px 8px', fontSize: 12, fontWeight: 700, color: theme === 'dark' ? '#e2e8f0' : '#334155'}}>
    {toggle}<span>{label}</span>
  </div>;

  // The Build/SIM switch, shared by the canvas toolbar and the Plate view.
  const handleModeChange = nextMode => {
    if (setWired386DXRunning(nextMode === 'simulate')) return;
    setMode(nextMode);
    // Switching SIM on leaves the instrument column as the user left
    // it (owner, 2026-12-08); its ‹ toggle opens it when wanted.
    // SIM runs a Microtronic's program too, and leaving SIM halts it
    // (owner, 2026-12-08): pressing its RUN / HALT keeps the
    // Controller's Busch panel and the circuit in step.
    const pressMicrotronics = verb => {
      for (const part of microtronics) {
        const running = Boolean(activeBoard?.getDeviceState?.(part.id)?.running);
        if (verb === 'run' ? running : !running) continue;
        try {
          microtronicControl({ board: activeBoard, part, verb,
            onProgramChange: (id, source) => handleMicrotronicProgram(id, source) });
        } catch { /* the panel reports device refusals */ }
      }
    };
    // Power on first: the mode effect runs after this render, and a
    // Microtronic refuses RUN on an unpowered board.
    if (nextMode === 'simulate' && !circuit.powered) circuit.setPower(true);
    if (nextMode === 'simulate') pressMicrotronics('run');
    else if (mode === 'simulate') pressMicrotronics('halt');
    if (nextMode === 'simulate') {
      // SIM runs the authored MCU program as well as the circuit.
      if (onSimulationStart) onSimulationStart();
    } else if (mode === 'simulate') {
      leavingSimRef.current = true;
      try { onSimulationStop?.(); } finally { leavingSimRef.current = false; }
    }
  };

  // The Plate view is a surface under the designer's own toolbar (owner,
  // 2026-12-09): the same palette (filtered to kit pieces), Build/SIM,
  // undo/redo, rotate, delete and arrow keys act on the plate through
  // plateActions; the view adds only what is the plate's own.
  const plateSurface = showPlate && plateEnabled ? (
    <div data-plate-view>
      <div style={{ color: '#7f8c8d', fontFamily: 'monospace', fontSize: 10, marginBottom: 4 }}>
        {t('plateCaptionLive', lang)}
      </div>
      <StudGridPanel circuit={circuit} rev={rev} lang={lang}
        studgrid={circuit.studgrid} onStudGridChange={setStudGrid}
        actionsRef={plateActions} onSelectionChange={setPlateSelection}
        onRebuildFromPlate={replaceFromPlate}
        getPrecomputedPlate={getPrecomputedPlate}
        live={{
          // The plate shows THIS designer's simulation: the same
          // active board, readers and press/toggle handlers the canvas
          // uses (one board, one truth). `tick` re-renders it at the
          // board's 10 Hz.
          simulate: mode === 'simulate', tick: renderState, board: activeBoard,
          ledBrightness: readLedBrightness, buzzerTone: readBuzzerTone,
          nodeVoltages: mode === 'simulate' ? effectiveNodeVoltages : null,
          onButtonDown: handleButtonDown, onButtonUp: handleButtonUp,
          onControlChange: handleControlChange, onModeChange: handleModeChange,
        }} />
    </div>
  ) : null;
  const plateCanvasProps = plateSurface ? {
    surface: plateSurface,
    selectedParts: plateSelection,
    onSelectPart: (id) => { if (id == null) plateActions.current?.clear?.(); },
    onRotatePart: () => plateActions.current?.rotate?.(),
    // Edit plate removes the piece from the draft; Move pieces deletes the
    // part from the circuit, exactly as the editor does.
    onRemovePart: (ids) => (plateActions.current?.remove ? plateActions.current.remove() : removePart(ids)),
    onMovePart: (id, x, y) => {
      const p = parts.find(q => q.id === id);
      if (p) plateActions.current?.nudge?.(Math.sign(Math.round(x - p.x)), Math.sign(Math.round(y - p.y)));
    },
    onNudgePart: undefined,
    onNudgeSeated: (id, dcol, drow) => plateActions.current?.nudge?.(Math.sign(dcol), Math.sign(drow)),
    onDuplicatePart: undefined, onFlipPart: undefined, onCopy: undefined, onPaste: undefined, onSelectAll: undefined,
  } : {};

  return (
    <div
      className="bw-circuit-designer"
      data-bw-circuit-theme={theme}
      data-sim-mode={mode}
      data-selectors-open={selectorsOpen ? 'true' : 'false'}
      style={{
        display: 'flex',
        gap: '12px',
        // The Code-tab portal shares the right pane with Scratch's stage
        // controls. Keep this first row below the green flag/stop row.
        padding: embedded ? '56px 12px 12px' : '12px',
        height: '100%',
        minHeight: 0, // allow flex shrinking
        alignItems: 'stretch',
        position: 'relative',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        overflow: 'auto',
        boxSizing: 'border-box',
      }}
    >
      {/* Left sidebar — collapsible. Hidden entirely in schematic view:
          a parts palette next to a read-only projection is dead width,
          and the projection needs every pixel this column can spare. */}
      <div data-selectors-rail style={{position: 'relative', display: 'flex', flex: selectorsOpen ? '0 0 190px' : '0 0 0px', width: selectorsOpen ? 190 : 0, minWidth: selectorsOpen ? 190 : 0, minHeight: 0, height: '100%', overflow: 'visible'}}>
      {selectorsOpen ? (
        <div data-selectors-panel style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: '6px', flex: '1 1 auto', width: '100%', minWidth: 0, minHeight: 0, height: '100%', overflow: 'visible', overscrollBehavior: 'contain' }}>
          <div data-parts-selector style={{position: 'relative', flex: partsOpen ? `${examplesOpen ? selectorSplit : 1} 1 0` : '0 0 30px', minHeight: partsOpen ? 80 : 30, display: 'flex', minWidth: 0, overflow: 'hidden'}}>
            {partsOpen ? (
              <PartPalette theme={theme} lang={lang} headingControl={partsToggle}
                only={plateSurface ? (p) => !!plateModuleFor(p.kind, p.params) : null}
                onAddPart={handleAddPart} onStartPlace={plateSurface
                  // On the plate: Edit plate places the piece; Move pieces
                  // adds the part to the circuit, as the editor does.
                  ? (kind, params) => { if (!plateActions.current?.place?.(kind, params)) handleAddPart(kind, params); }
                  : (kind, params) => setPlacingPart({kind, params})} />
            ) : collapsedRail(partsToggle, partsLabel)}
          </div>
          {partsOpen && examplesOpen && <div data-selector-divider role="separator" aria-label={/^de/i.test(lang) ? 'Größe von Bauteilen und Beispielen ändern' : 'Resize Parts and Examples selectors'} tabIndex={0}
            onKeyDown={event => {
              if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
              event.preventDefault();
              setSelectorSplit(value => Math.max(0.2, Math.min(0.85, value + (event.key === 'ArrowDown' ? 0.05 : -0.05))));
            }}
            onPointerDown={event => {
              event.preventDefault();
              const startY = event.clientY;
              const start = selectorSplit;
              const parent = event.currentTarget.parentElement;
              const total = parent ? parent.getBoundingClientRect().height : 1;
              const move = moveEvent => setSelectorSplit(Math.max(0.2, Math.min(0.85, start + (moveEvent.clientY - startY) / total)));
              const end = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', end, {once: true});
            }}
            style={{height: 10, flex: '0 0 10px', cursor: 'row-resize', borderTop: '2px solid #94a3b8', borderBottom: '2px solid #94a3b8', background: '#e2e8f0', margin: '1px 0'}}>
            <span style={{display: 'block', width: 42, height: 2, margin: '2px auto', background: '#475569', borderRadius: 2}} />
          </div>}
          <div data-examples-rail-section style={{flex: examplesOpen ? `${partsOpen ? 1 - selectorSplit : 1} 1 0` : '0 0 30px',
            minHeight: examplesOpen ? 70 : 30, minWidth: 0, marginTop: examplesOpen ? 0 : 'auto',
            display: 'flex', flexDirection: 'column', overflow: 'hidden'}}>
            {examplesOpen ? (<>
            {/* Codex / Gallery toggle — only shown when both examples and curriculum are available */}
            {examples && onLoadExample && curriculum && (
              <div style={{display: 'flex', alignItems: 'center', gap: 2, padding: '3px 4px 2px', borderBottom: '1px solid #2c3e50', flexShrink: 0}}>
                {codexMode && examplesToggle}
                <button type="button" onClick={() => setCodexMode(false)}
                  style={{flex: 1, padding: '3px 6px', fontSize: 9, fontWeight: codexMode ? 400 : 700,
                    fontFamily: 'system-ui, sans-serif', cursor: 'pointer',
                    background: codexMode ? 'transparent' : 'rgba(59,130,246,0.15)',
                    color: codexMode ? '#8a8a8a' : '#3b82f6',
                    border: 'none', borderRadius: '3px 0 0 3px',
                  }}>{/^de/i.test(lang) ? '▦ Galerie' : '▦ Gallery'}</button>
                <button type="button" onClick={() => setCodexMode(true)}
                  style={{flex: 1, padding: '3px 6px', fontSize: 9, fontWeight: codexMode ? 700 : 400,
                    fontFamily: 'Georgia, "Times New Roman", serif', cursor: 'pointer',
                    background: codexMode ? 'rgba(212,165,116,0.15)' : 'transparent',
                    color: codexMode ? '#d4a574' : '#8a8a8a',
                    border: 'none', borderRadius: '0 3px 3px 0',
                  }}>{/^de/i.test(lang) ? '☙ Kodex' : '☙ Codex'}</button>
              </div>
            )}
            {/* Import moved to the ⋯ toolbar menu (BoardCanvas FileMenu) */}
            <div style={{flex: '1 1 auto', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column',
              overflowY: examples && onLoadExample && !codexMode ? 'hidden' : 'auto', scrollbarWidth: 'thin'}}>
            {examples && onLoadExample ? (
              codexMode && curriculum ? (
                <CodexBrowser curriculum={curriculum} examples={examples} lang={lang}
                  onLoadExample={(ex, opts) => {
                    onLoadExample(ex, opts);
                    if (onProgramChange && ex.program) onProgramChange(ex.program, opts);
                  }} theme={theme} />
              ) : (
                <ExamplesBrowser examples={examples} lang={lang} headingControl={examplesToggle} onLoadExample={(ex, opts) => {
                  onLoadExample(ex, opts);
                  if (onProgramChange && ex.program) onProgramChange(ex.program, opts);
                }} theme={theme} />
              )
            ) : onOpenExamples ? (
              <>{collapsedRail(examplesToggle, examplesLabel)}<div role="status" style={{padding: '5px 8px 5px 30px', fontSize: 11}}>
                {examplesError || (/^de/i.test(lang) ? 'Beispiele werden geladen …' : 'Loading examples…')}
              </div></>
            ) : (
              <>{collapsedRail(examplesToggle, examplesLabel)}<InferPanel onLoadCircuit={handleLoadCircuit} /></>
            )}
            </div>
            </>) : collapsedRail(examplesToggle, examplesLabel)}
          </div>
        </div>
      ) : null}
        <button data-selectors-toggle type="button" onClick={e => { e.stopPropagation(); setShowSchematic(false); setSelectorsOpen(v => !v); }} style={{
          position: 'absolute', right: -13, top: 4, zIndex: 70,
          width: 28, height: 28, padding: 0, display: 'grid', placeItems: 'center',
          background: 'rgba(255,255,255,.96)', border: '1px solid #94a3b8',
          boxShadow: '0 2px 8px rgba(15,23,42,.24)', borderRadius: '999px',
          color: '#334155', cursor: 'pointer', fontFamily: 'system-ui, sans-serif', fontSize: 20, lineHeight: 1,
        }} aria-label={/^de/i.test(lang) ? (selectorsOpen ? 'Auswahlleiste einklappen' : 'Auswahlleiste ausklappen') : (selectorsOpen ? 'Collapse Selectors Panel' : 'Expand Selectors Panel')} aria-expanded={selectorsOpen} title={/^de/i.test(lang) ? (selectorsOpen ? 'Auswahlleiste einklappen' : 'Auswahlleiste ausklappen') : (selectorsOpen ? 'Collapse Selectors Panel' : 'Expand Selectors Panel')}>{selectorsOpen ? '‹' : '›'}</button>
      </div>

      {/* A snapshot must not LOOK like a live board. Desaturating it is the
          cheapest honest signal: the reading is real but it is of a world that
          has moved on since. A frozen simulation gets no treatment, because
          nothing about it is stale — that is the whole difference `skewNs`
          exists to carry, and rendering both the same would throw it away.
          `setControl` stays live either way: turning the pot is user intent,
          not physics, so nothing here disables interaction. */}
      <div style={{
        // minWidth:0 lets this flex wrapper shrink below its content width so the
        // designer column is bounded by the pane, not the (wide) circuit canvas.
        // Without it the whole column stayed at canvas width and the circuit
        // toolbar (which already flex-wraps) overflowed the pane, clipping the
        // Undo/Redo/⋯ buttons off the right edge.
        flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0,
        filter: !hasSimulation ? 'saturate(0.5) brightness(0.9)' : staleBy > 0 ? 'saturate(0.35)' : 'none',
        transition: 'filter 120ms ease-out',
        position: 'relative',
      }}>
        {/* Stale-age badge: shows how old the snapshot is */}
        {staleBy > 0 && (
          <div style={{
            position: 'absolute', top: 8, right: 8, zIndex: 50,
            background: 'rgba(243, 156, 18, 0.9)',
            color: '#000', padding: '4px 10px', borderRadius: '4px',
            fontFamily: 'monospace', fontSize: '11px', fontWeight: 'bold',
            pointerEvents: 'none',
          }}>
            {staleBy < 1000 ? `${staleBy.toFixed(0)} ms ${/^de/i.test(lang) ? 'veraltet' : 'stale'}` : `${(staleBy / 1000).toFixed(1)} s ${/^de/i.test(lang) ? 'veraltet' : 'stale'}`}
          </div>
        )}
        {/* Hardware-only badge */}
        {!hasSimulation && (
          <div style={{
            position: 'absolute', top: 8, right: 8, zIndex: 50,
            background: 'rgba(52, 152, 219, 0.9)',
            color: '#fff', padding: '4px 10px', borderRadius: '4px',
            fontFamily: 'monospace', fontSize: '11px', fontWeight: 'bold',
            pointerEvents: 'none',
          }}>
            {/^de/i.test(lang) ? 'nur Verdrahtung — keine Simulation' : 'wiring only — no sim'}
          </div>
        )}
        {wired386DX.ownsRun && (
          <Wired386DXStatus receipt={wired386DX.receipt} onRun={setWired386DXRunning} lang={lang} />
        )}
        {wiredTerminal && !embedded && !onWired386DXTerminal && (
          <section aria-label="COM1" style={{padding: '0 8px 8px'}}>
            <SerialConsole onSerialFn={wiredTerminal.onSerial} sendSerialFn={wiredTerminal.sendSerial}
              newline={0x0a} lang={lang} />
          </section>
        )}
        <div data-designer-main style={{ flex: '1 1 auto', width: 'auto', minHeight: 0, minWidth: 0, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
        {(showSchematic || showBoard) && (
          <div data-schematic-escape data-circuit-view-switcher style={{display: 'inline-flex', gap: 4, alignItems: 'center', marginBottom: 8}}>
            <button onClick={() => { setShowSchematic(false); setShowBoard(false); setShowPlate(false); }} aria-label={/^de/i.test(lang) ? 'Realistische Ansicht' : 'Realistic view'} aria-pressed={false} title={/^de/i.test(lang) ? 'Realistische Ansicht' : 'Realistic view'}
              style={{width: 34, height: 30, cursor: 'pointer', background: '#16213e', color: '#fff', border: '1px solid #3498db', borderRadius: 4}}>◉</button>
            <button onClick={() => { setShowSchematic(true); setShowBoard(false); setShowPlate(false); }} aria-label={/^de/i.test(lang) ? 'Schaltplan-Ansicht' : 'Schematic view'} aria-pressed={showSchematic && !showBoard} title={/^de/i.test(lang) ? 'Schaltplan-Ansicht' : 'Schematic view'}
              style={{width: 34, height: 30, cursor: 'pointer', background: showSchematic && !showBoard ? '#3498db' : '#16213e', color: '#fff', border: '1px solid #2c3e50', borderRadius: 4}}>⌁</button>
            <button data-board-view-button onClick={() => { setShowSchematic(false); setShowBoard(true); setShowPlate(false); }} aria-label={/^de/i.test(lang) ? 'Platinen-Ansicht' : 'Board view'} aria-pressed={showBoard} title={/^de/i.test(lang) ? 'Platinen-Ansicht (Leiterplatte)' : 'Board view (PCB)'}
              style={{width: 34, height: 30, cursor: 'pointer', background: showBoard ? '#3498db' : '#16213e', color: '#fff', border: '1px solid #2c3e50', borderRadius: 4}}>▦</button>
            {plateEnabled && <button data-plate-view-button onClick={() => { setShowSchematic(false); setShowBoard(false); setShowPlate(true); }} aria-label={t('plateView', lang)} aria-pressed={showPlate} title={t('plateView', lang)}
              style={{width: 34, height: 30, cursor: 'pointer', background: showPlate ? '#3498db' : '#16213e', color: '#fff', border: '1px solid #2c3e50', borderRadius: 4}}>⠿</button>}
          </div>
        )}
        {showBoard ? (
          <div style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain',
            background: '#16213e', borderRadius: 8, border: '1px solid #2c3e50', padding: 8, display: 'flex', flexDirection: 'column' }}>
            <div style={{ color: '#7f8c8d', fontFamily: 'monospace', fontSize: 10, marginBottom: 4 }}>
              {/^de/i.test(lang) ? 'Platine — automatisch aus der Schaltung oben platziert und geroutet. Bauteile zum Verschieben ziehen; Verbindungen werden in der realistischen Ansicht bearbeitet.' : 'Board — auto-placed and routed from the circuit above. Drag parts to move them; connectivity is edited in Realistic view.'}
            </div>
            <BoardPanel circuit={circuit} overrides={circuit.pcb} onOverridesChange={setPcbOverrides} />
          </div>
        ) : !showSchematic ? (<>
        {profilePerformanceSubtree(performanceProbe, React, 'BoardCanvas', (<BoardCanvas
          cpxState={cpxState}
          onCpxInput={onCpxInput}
          esp32S040PartId={esp32S040PartId}
          onEsp32S040Input={onEsp32S040Input}
          supplyVolts={circuit.vcc}
          performanceProbe={performanceProbe}
          engineBoard={activeBoard}
          videoFn={debugState && typeof debugState.video === 'function' ? debugState.video : null}
          fitToken={fitToken}
          sevenSegments={readSevenSegment}
          sevenSeg3={readSevenSeg3}
          parts={parts}
          wires={wires}
          theme={theme}
          mode={wired386DXRunning ? 'simulate' : mode}
          onModeChange={handleModeChange}
          powered={powered}
          onPowerToggle={next => setPower(typeof next === 'boolean' ? next : !powered)}
          simulate={mode === 'simulate'}
          ledBrightness={readLedBrightness}
          buzzerTones={readBuzzerTone}
          nodeVoltages={effectiveNodeVoltages}
          onAddWire={addWire}
          onRemoveWire={removeWire}
          onAddHoleWire={(boardId, a, b) => addHoleWire(boardId, a, b)}
          onAddTapWire={(partId, terminal, boardId, hole) => addTapWire(partId, terminal, boardId, hole)}
          onRewire={(wireId, fixedEnd, newEnd) => {
            // Re-route one end: drop the old wire, land the new one between
            // the untouched end and the drop target (terminal or hole).
            removeWire(wireId);
            if (newEnd.boardId) {
              if (fixedEnd.board) return; // hole-to-hole re-route: jumper land, not here
              addTapWire(fixedEnd.part, fixedEnd.terminal, newEnd.boardId, newEnd.hole);
            } else if (fixedEnd.board) {
              addTapWire(newEnd.partId, newEnd.terminal, fixedEnd.board, fixedEnd.hole);
            } else {
              addWire(fixedEnd.part, fixedEnd.terminal, newEnd.partId, newEnd.terminal);
            }
            setSelectedWire(null);
          }}
          onRemovePart={removePart}
          onMovePart={handleMovePart}
          onNudgePart={handleNudgePart}
          onNudgeSeated={(id, dcol, drow) => {
            const before = circuit.parts.find(q => q.id === id)?.seat?.leadMap;
            // An occupied spot (a jumper end, another part's leg) is skipped:
            // the part goes on to the next free position in that direction,
            // up to the board's edge, instead of refusing the key outright
            // (owner, 2026-12-08: "not even per arrow keys").
            for (let k = 1; k <= 63; k++) {
              if (circuit.nudgeSeated(id, dcol * k, drow * k)) break;
              const probe = circuit.parts.find(q => q.id === id);
              if (!probe?.seat) break;
            }
            nudgeSeated(id, 0, 0);
            const after = circuit.parts.find(q => q.id === id)?.seat?.leadMap;
            if (before && after && JSON.stringify(before) === JSON.stringify(after)) {
              // Refused for a reason the user cannot see: the target holes are
              // occupied (often by wire ends), the row hits the gutter, or the
              // board edge. Silence read as "arrow keys are broken".
              const part = circuit.parts.find(q => q.id === id);
              setAnnotations(a => [...a.filter(n => !n.transient), {
                x: (part?.x ?? 400), y: (part?.y ?? 300) - 46,
                key: 'moveBlockedNote', text: t('moveBlockedNote', 'en'),
                color: '#e67e22', transient: true,
              }]);
              setTimeout(() => setAnnotations(a => a.filter(n => !n.transient)), 1600);
            }
          }}
          onSelectPart={handleSelectPart}
          selectedPart={selectedPart}
          selectedParts={selectedParts}
          onSelectWire={setSelectedWire}
          selectedWire={selectedWire}
          onControlChange={handleControlChange}
          onButtonDown={handleButtonDown}
          onButtonUp={handleButtonUp}
          onKeypadKey={handleKeypadKey}
          onSetPartParam={handleSetPartParam}
          statusText={statusText}
          statusAlert={mode === 'simulate' && simClockError ? `${t('simStopped', lang)} ${simClockError}` : null}
          placingProbe={placingProbe}
          placing={placingPart}
          onPlacingDone={() => setPlacingPart(null)}
          onTerminalClickForProbe={handleTerminalClickForProbe}
          onDuplicatePart={(id) => {
            // A selection is duplicated as one undo step, and the copies become the selection.
            const dup = duplicatePart(id);
            if (Array.isArray(dup)) { if (dup.length) { setSelectedParts(new Set(dup.map(p => p.id))); setSelectedWire(null); } }
            else if (dup) handleSelectPart(dup.id);
          }}
          onRotatePart={rotatePart}
          onFlipPart={flipPart}
          onBindPhysicalPackage={bindPhysicalPackage}
          onSetCarrier={setCarrier}
          onDropPart={(kind, params, x, y, seat) => {
            const declarable = ['led', 'buzzer', 'button', 'potentiometer'];
            const existingNames = parts.filter(p => p.declName).map(p => p.declName);
            const declName = declarable.includes(kind) ? generatePartName(kind, existingNames) : undefined;
            // A snapped drop keeps the exact hole-lattice position; free
            // drops take the 20 px grid.
            const p = addPart(kind, params, seat ? x : snapToGrid(x), seat ? y : snapToGrid(y), declName);
            if (p && seat && BB_FOOTPRINTS[kind]) {
              try {
                const leadMap = computeLeadMap(BB_FOOTPRINTS[kind], seat.hole);
                circuit.seatPart(p.id, seat.boardId, leadMap);
              } catch { /* rail or edge reference: part stays free, honestly */ }
            }
            if (p) handleSelectPart(p.id);
          }}
          onSeatPart={(partId, boardId, hole) => {
            const part = parts.find(pp => pp.id === partId);
            const fp = breadboardFootprintForPart(part, BB_FOOTPRINTS);
            if (!part || !fp) return false;
            const tryAt = (h) => {
              try { return circuit.seatPart(partId, boardId, computeLeadMap(fp, h)); }
              catch { return false; }
            };
            if (tryAt(hole)) return true;
            // The exact hole is taken or runs off an edge — walk the
            // neighbourhood before giving up. Without this, a drop one
            // column into another part's legs silently fell back to the
            // free grid, which read as "seating never works" for anything
            // bigger than a resistor.
            const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
            const row = hole[0];
            const col = Number(hole.slice(1));
            const ri = rows.indexOf(row);
            for (let radius = 1; radius <= 4; radius++) {
              if (tryAt(`${row}${col + radius}`) || tryAt(`${row}${col - radius}`)) return true;
              for (const rr of [rows[ri + radius], rows[ri - radius]]) {
                if (rr && tryAt(`${rr}${col}`)) return true;
              }
            }
            return false;
          }}
          onUnseatPart={(partId) => { circuit.unseatPart(partId); }}
          circuit={circuit}
          warnings={warnings}
          annotations={[...annotations, ...(showComponents && annotateComponents && componentReadings.board === activeBoard ?
            componentMeasurementAnnotations(componentReadings.rows, parts) : [])]}
          cubeScans={cubeScans}
          onUpdateParams={updateParams}
          onSaveHistory={saveHistory}
          onCopy={handleCopy}
          onPaste={handlePaste}
          onUpdateWire={updateWire}
          onEditorMenuActions={onEditorMenuActions}
          canUndo={canUndo} canRedo={canRedo} canPaste={canPaste}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onSelectAll={handleSelectAll}
          onBreadboardLayout={handleBreadboardLayout}
          onSaveCircuit={handleSave}
          onClearCircuit={handleClear}
          onImport={handleFileLoad}
          onLoadCircuit={() => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'application/json,.json';
            input.onchange = () => {
              const f = input.files && input.files[0];
              if (!f) return;
              const reader = new FileReader();
              reader.onload = () => { try { handleFileLoad(JSON.parse(String(reader.result))); } catch { /* bad file */ } };
              reader.readAsText(f);
            };
            input.click();
          }}
          drcWarnings={drcWarningsMemo}
          panelNav={panelNav}
          benchTemperature={benchTemperature}
          onBenchTemperatureChange={onBenchTemperatureChange}
          rightOpen={rightOpen}
          lang={lang}
          viewNav={(
            <div role="radiogroup" aria-label={/^de/i.test(lang) ? 'Schaltungsansicht' : 'Circuit view'} data-circuit-view-toggle data-circuit-view-switcher style={{
              display: 'inline-flex',
              // flexShrink 0 AND border-box, together. This sits in a flex row
              // that overflows, so the default flex-shrink:1 squeezed the box
              // from its declared 104 down to a measured clientWidth of 68 —
              // exactly two buttons — and `overflow: hidden` then clipped the
              // third one away. Board (PCB) view was unreachable at EVERY
              // width measured: phone portrait, phone landscape, desktop 1024
              // and desktop 1440 all reported it outside the box and not
              // clickable. Not a small-screen bug; nobody could reach it.
              // border-box so the declared width covers the 34px buttons plus
              // the 1px borders, rather than content plus borders on top:
              // 104 for three views, 138 since the fourth (Plate).
              flexShrink: 0,
              boxSizing: 'border-box',
              width: plateEnabled ? 138 : 104, height: 34,
              border: '1px solid #64748b', borderRadius: 5,
              overflow: 'hidden', background: '#0f172a',
          }}>
              <button data-circuit-toggle-state={!showSchematic && !showBoard && !showPlate ? 'selected' : 'unselected'} role="radio" aria-checked={!showSchematic && !showBoard && !showPlate} onClick={() => { setShowSchematic(false); setShowBoard(false); setShowPlate(false); }} aria-label={/^de/i.test(lang) ? 'Realistische Ansicht' : 'Realistic view'} title={/^de/i.test(lang) ? 'Realistische Ansicht' : 'Realistic view'}
                style={{width: 34, minWidth: 34, height: 34, padding: 0, cursor: 'pointer', background: !showSchematic && !showBoard && !showPlate ? '#2563eb' : '#475569', color: '#fff', border: 'none', borderRight: '1px solid #cbd5e1', fontSize: 17}}>◉</button>
              <button data-circuit-toggle-state={showSchematic ? 'selected' : 'unselected'} role="radio" aria-checked={showSchematic} onClick={() => { setShowSchematic(true); setShowBoard(false); setShowPlate(false); }} aria-label={/^de/i.test(lang) ? 'Schaltplan-Ansicht' : 'Schematic view'} title={/^de/i.test(lang) ? 'Schaltplan-Ansicht' : 'Schematic view'}
                style={{width: 34, minWidth: 34, height: 34, padding: 0, cursor: 'pointer', background: showSchematic ? '#2563eb' : '#475569', color: '#fff', border: 'none', borderRight: '1px solid #cbd5e1', fontSize: 17}}>⌁</button>
              <button data-circuit-toggle-state={showBoard ? 'selected' : 'unselected'} role="radio" aria-checked={showBoard} onClick={() => { setShowSchematic(false); setShowBoard(true); setShowPlate(false); }} aria-label={/^de/i.test(lang) ? 'Platinen-Ansicht' : 'Board view'} title={/^de/i.test(lang) ? 'Platinen-Ansicht (Leiterplatte)' : 'Board view (PCB)'}
                style={{width: 34, minWidth: 34, height: 34, padding: 0, cursor: 'pointer', background: showBoard ? '#2563eb' : '#475569', color: '#fff', border: 'none', borderRight: '1px solid #cbd5e1', fontSize: 17}}>▦</button>
              <button hidden={!plateEnabled} data-circuit-toggle-state={showPlate ? 'selected' : 'unselected'} role="radio" aria-checked={showPlate} onClick={() => { setShowSchematic(false); setShowBoard(false); setShowPlate(true); }} aria-label={t('plateView', lang)} title={t('plateView', lang)}
                style={{display: plateEnabled ? undefined : 'none', width: 34, minWidth: 34, height: 34, padding: 0, cursor: 'pointer', background: showPlate ? '#2563eb' : '#475569', color: '#fff', border: 'none', fontSize: 17}}>⠿</button>
            </div>
          )}
          {...plateCanvasProps}
        />))}
        </>) : (
          <div style={{ flex: 1, minWidth: 0, overflow: 'auto', overscrollBehavior: 'contain',
            background: '#16213e', borderRadius: 8, border: '1px solid #2c3e50', padding: 8 }}>
            <div style={{ color: '#7f8c8d', fontFamily: 'monospace', fontSize: 10, marginBottom: 4 }}>
              {/^de/i.test(lang) ? 'Schaltplan — schreibgeschützte Darstellung der Schaltung oben. Bearbeiten in der realistischen Ansicht.' : 'Schematic — read-only projection of the circuit above. Edit in Realistic view.'}
            </div>
            <SchematicPanel parts={parts} lang={lang}
              nets={(circuit.board && circuit.board.getNets) ? circuit.board.getNets() : []} />
          </div>
        )}
        </div>

        {/* Engine warnings moved to the toolbar warning chip (BoardCanvas).
            The bottom triangle is gone — all findings surface in the top-row
            count-badged chip with its popover listing. */}
      </div>

      {/* Host File-menu commands must outlive the selected circuit view.
          BoardCanvas is absent in Schematic and Board view, so keeping this
          picker inside it made an export event a silent, deferred no-op. */}
      {fileAction && (
        <div data-host-file-command role="dialog" aria-label={t('fileFormatsDialog', lang)}
          onPointerDown={e => { if (e.target === e.currentTarget) setFileAction(null); }}
          style={{position: 'fixed', inset: 0, zIndex: 1000, display: 'grid', placeItems: 'center',
            background: 'rgba(2,6,23,.62)'}}>
          <div data-export-formats style={{minWidth: 280, maxHeight: '80vh', overflowY: 'auto',
            padding: 8, border: '1px solid #64748b', borderRadius: 6,
            background: '#0f172a', boxShadow: '0 12px 36px rgba(0,0,0,.5)'}}>
            <FileMenu circuit={circuit} lang={lang}
              onLoad={handleFileLoad} onSave={handleSave} onImport={handleFileLoad}
              onClear={handleClear} fileAction={fileAction}
              onFileActionDone={() => {}}
              onReport={setHostTransferReport}
              onDone={() => setFileAction(null)} />
          </div>
        </div>
      )}
      <TransferReport report={hostTransferReport} lang={lang}
        onClose={() => setHostTransferReport(null)} />

      {/* Right sidebar — collapsible */}
      {/* ON A PHONE THE INSTRUMENTS TAKE THE WIDTH instead of standing beside
          the bench. 280 beside a canvas is a desktop arrangement; on a 430pt
          screen the two together overflow the device and the reader gets the
          left half of each. The canvas stays mounted (its state survives) and
          the collapse button brings it straight back. */}
      {rightOpen ? (
      <div data-instruments-column style={{ position: 'relative', display: 'flex', flexDirection: 'column', flex: narrowScreen ? '1 1 100%' : '0 1 280px', width: narrowScreen ? '100%' : 280, minWidth: narrowScreen ? 0 : 280, minHeight: 0, maxHeight: '100%', height: '100%', overflow: 'hidden', alignSelf: 'stretch', boxSizing: 'border-box' }}>
        <button onPointerDownCapture={e => { e.stopPropagation(); setRightOpen(false); }} onMouseDownCapture={e => e.stopPropagation()} onClick={() => setRightOpen(false)} aria-label={/^de/i.test(lang) ? 'Instrumentenpanel einklappen' : 'Collapse instruments panel'} aria-expanded="true" title={/^de/i.test(lang) ? 'Instrumentenpanel einklappen' : 'Collapse instruments panel'} style={{
          position: 'absolute', zIndex: 3, top: 4, left: 4, background: '#ffffff', border: '1px solid #cbd5e1',
          boxShadow: '0 1px 3px rgba(15,23,42,.18)', borderRadius: '999px', color: '#475569', cursor: 'pointer',
          fontSize: '16px', lineHeight: 1, width: 24, height: 24, padding: 0,
        }}>›</button>
        <div data-instruments-scroll style={{display: 'flex', flexDirection: 'column', gap: '12px', flex: '1 1 auto', minHeight: 0, height: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', paddingTop: 36, padding: '36px 6px 6px', boxSizing: 'border-box'}}>
        {kim1Instruments && kim1s.map(part => <Kim1Panel key={part.id} part={part} board={activeBoard} lang={lang}
          externalClock={!!externalBoard} onProgramChange={handleKim1Program}
          onRunClock={handleTrainerRun} onOpenExample={() => handleLoad(kim1DemoCircuit())} />)}
        {microtronicInstruments && microtronics.map(part => <MicrotronicPanel key={part.id} part={part} board={activeBoard} lang={lang}
          externalClock={!!externalBoard} onProgramChange={handleMicrotronicProgram}
          onExecutionModeChange={handleMicrotronicExecutionMode}
          onRunClock={handleTrainerRun} onHaltClock={() => { simClock.current?.pause(); setMode('build'); }}
          onOpenExample={() => handleLoad(microtronicDemoCircuit(part.params?.executionMode))} />)}
        {cardiacs.map(part => <CardiacPanel key={part.id} part={part} board={activeBoard} lang={lang}
          externalClock={!!externalBoard} onProgramChange={handleCardiacProgram}
          onRunClock={handleTrainerRun} onControlSettling={requestControlSettling}
          onOpenExample={() => handleLoad(cardiacDemoCircuit())} />)}
        {/* Debugger surface — hidden entirely for pure circuits (no MCU/pins).
            The FACES below gate on capability, not on pins: a machine-class
            bench (6502/Z80) has no PIN concept, yet its booted machine has
            video/serial/registers. Gating faces on hasMcuPins kept the
            VdpScreen dark on a booted VDP machine (deploy probe, 2026-08-16).
            "Capabilities decide what is offered — never an assumption." */}
        {/* DebugStatus/step controls mount when the runner is active —
            either via MCU pins (STC/Arduino) or via machine-class runner
            (6502/Z80). The gate is debugState presence, not hasMcuPins:
            a machine bench has no PIN concept but its runner provides
            step/stepOver/registers. (widened per 57617b3 principle) */}
        {/* ── Debugger dock: 'top' = render here in instruments; 'right' = host
            renders full-size in the right column. The >> / << button flips. */}
        {debugDock === 'top' && (<>
        {debugState && (
          <DebugStatus
            debugState={debugState}
            capabilities={debugState.capabilities || null}
            onStep={debugState.step}
            onStepOver={debugState.stepOver}
            onStepOut={debugState.stepOut}
            onAddWatchpoint={debugState.addWatchpoint}
            lang={lang}
          />
        )}
        {debugState && typeof debugState.video === 'function' && (
          <VdpScreen videoFn={debugState.video} setButtonsFn={debugState.setButtons} setKeysFn={debugState.setKeys} sendScancodeFn={debugState.sendScancode} loadSnapshotFn={debugState.loadSnapshot} videoSource={debugState.videoSource || 'machine-video'} videoRendering={debugState.videoRendering || 'register'} lang={lang} />
        )}
        {debugState && typeof debugState.audio === 'function' &&
          (parts.some((p) => p.kind === 'ay8912') || (machineResult?.chips || []).some((c) => c.kind === 'psg8912')) && (
          <AyFace audioFn={debugState.audio} readMemFn={debugState.readMem}
            viaAt={(machineResult?.chips || []).find((c) => c.kind === 'via')?.at}
            registerLines={machineResult?.lines || []} lang={lang} />
        )}
        {debugState && typeof debugState.onSerial === 'function' && (
          <section style={{width: '100%', flex: '0 0 auto', boxSizing: 'border-box'}}>
            <div style={{fontSize: 11, fontWeight: 600, color: '#e2e8f0', marginBottom: 4, fontFamily: 'monospace'}}>
              {t('serialConsole', lang)}
            </div>
            <SerialConsole onSerialFn={debugState.onSerial} sendSerialFn={debugState.sendSerial}
              newline={debugState.serialNewline || 0x0d} lang={lang} />
          </section>
        )}
        {debugState && debugState.framebuffer && (
          <FramebufferFace chipState={debugState.framebuffer}
            width={debugState.framebuffer.width || 128}
            height={debugState.framebuffer.height || 64}
            stride={debugState.framebuffer.stride}
            lang={lang} />
        )}
        {debugState && typeof debugState.regs === 'function' && (
          <ArchitectureFace debugState={debugState} lang={lang} />
        )}
        {(hasMcuPins || debugState || benchOpen || (machineResult && machineResult.ok)) && debuggerPanel && (
          <section data-debugger-panel style={{width: '100%', flex: '0 0 auto', minHeight: 0, boxSizing: 'border-box', padding: 8,
            borderRadius: 6, background: '#0f172a', border: '1px solid #475569'}}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
              <span style={{fontSize: 12, fontWeight: 700, color: '#e2e8f0'}}>Debugger</span>
              {onDebugDockChange && (
                <button type="button" onClick={() => onDebugDockChange('right')}
                  title={t('debuggerToRightTitle', lang)}
                  style={{padding: '1px 6px', fontSize: 10, background: '#1e293b', color: '#94a3b8',
                    border: '1px solid #475569', borderRadius: 3, cursor: 'pointer'}}>&gt;&gt;</button>
              )}
            </div>
            {debuggerPanel}
          </section>
        )}
        </>)}
        {/* When docked right, show a << button to bring it back to instruments */}
        {debugDock === 'right' && onDebugDockChange && (hasMcuPins || debugState || benchOpen || debuggerOn) && (
          <section style={{width: '100%', flex: '0 0 auto', padding: 8, borderRadius: 6,
            background: '#0f172a', border: '1px solid #475569'}}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
              <span style={{fontSize: 11, color: '#94a3b8'}}>{/^de/i.test(lang) ? 'Debugger im rechten Bereich' : 'Debugger in right pane'}</span>
              <button type="button" onClick={() => onDebugDockChange('top')}
                title={t('debuggerToInstrumentsTitle', lang)}
                style={{padding: '1px 6px', fontSize: 10, background: '#1e293b', color: '#94a3b8',
                  border: '1px solid #475569', borderRadius: 3, cursor: 'pointer'}}>&lt;&lt;</button>
            </div>
          </section>
        )}
        {/* MCU-class benches without pins get PIN advice; a MACHINE-class
            bench (6502/Z80) has no PIN concept AT ALL — telling its user to
            "add a PIN declaration" points them at a door that does not
            exist (owner report, z80-bench 2026-08-16). It gets the truth:
            Build Machine, then the ASM tab. */}
        {debuggerOn && (!stc || !stc.pins || !stc.pins.length) && !hasRetroCpu && (() => {
          const mcuPart = parts.find(p =>
            p.kind === 'mcu' || p.kind === 'arduino_uno' || p.kind === 'arduino_nano' || p.kind === 'arduino_mega' || p.kind === 'pi_pico' || p.kind === 'pybadge');
          if (!mcuPart) return null;
          const chipName = mcuPart.kind === 'pi_pico' ? 'Pico (RP2040)'
            : mcuPart.kind === 'arduino_nano' ? 'Arduino Nano'
            : mcuPart.kind === 'arduino_uno' ? 'Arduino Uno'
            : mcuPart.declName || mcuPart.kind;
          return (
            <div data-no-code-indicator style={{flex: '0 0 auto', padding: '10px 9px', borderRadius: 6,
              background: '#fff7ed', border: '1px solid #fdba74', color: '#9a3412',
              fontSize: 12, lineHeight: 1.35, marginTop: 4}}>
              <strong>{/^de/i.test(lang) ? 'Debugger inaktiv' : 'Debugger inactive'}</strong>
              <div>{/^de/i.test(lang)
                ? `Keine Programm-Pins für ${chipName}. Programm laden oder PIN-Deklaration in Blöcken hinzufügen.`
                : `No program pins for ${chipName}. Load a program or add a PIN declaration in Blocks. If you retargeted an example, the pin mapping may not be available for this chip.`}</div>
            </div>
          );
        })()}
        {/* Build Machine — for retro breadboard computers */}
        {hasRetroCpu && (
          <section data-build-machine style={{width: '100%', flex: '0 0 auto', boxSizing: 'border-box', padding: 8, borderRadius: 6, background: '#0f172a', border: '1px solid #475569'}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 4}}>
              <button onClick={() => handleBuildMachine(circuit, false, true)} title={t('buildMachineTitle', lang)}
                style={{flex: 1, minWidth: 0, minHeight: 32, padding: '5px 8px', cursor: 'pointer',
                  background: '#1e3a5f', border: '1px solid #3b82f6', borderRadius: 4,
                  color: '#93c5fd', fontFamily: 'monospace', fontSize: 11, fontWeight: 600}}>
                🔧 {t('buildMachine', lang)}
              </button>
              <button type="button" title={german ? 'Hilfe zur Maschinen-Werkbank' : 'Machine bench help'}
                aria-label={german ? 'Hilfe zur Maschinen-Werkbank' : 'Machine bench help'}
                aria-haspopup="dialog" onClick={() => machineHelp.current.showModal()}
                style={{width: 26, height: 26, padding: 0, borderRadius: 5, border: '1px solid #475569',
                  background: '#1e293b', color: '#e2e8f0', cursor: 'pointer'}}>ⓘ</button>
            </div>
            <dialog ref={machineHelp} data-machine-hint
              aria-label={german ? 'Maschinen-Werkbank' : 'Machine bench'}
              style={{maxWidth: 'min(320px, 92vw)', borderRadius: 8, padding: '10px 14px'}}>
              <form method="dialog" style={{display: 'flex', justifyContent: 'flex-end'}}>
                <button type="submit">{german ? 'Schließen' : 'Close'}</button>
              </form>
              <p>{hasCp1 ? (german
                ? 'Die grüne Flagge startet das CP1-Programm mit dem eingebauten Monitor. Blaue Anschlüsse benötigen CP3.'
                : 'The green flag runs the CP1 program with the built-in monitor. Blue contacts require CP3.')
                : (german ? 'Baue die Maschine aus der Verdrahtung. Lade das Programm im ASM-Tab.'
                  : 'Build the machine from its wiring. Load its program from the ASM tab.')}</p>
            </dialog>
            {machineResult && (
              <details style={{marginTop: 4, color: '#cbd5e1', fontSize: 10, fontFamily: 'monospace', lineHeight: 1.4}}>
                <summary style={{cursor: 'pointer'}}>{machineResult.ok
                  ? (machineResult.kind === 'cp1' ? (german ? 'CP1 bereit' : 'CP1 ready') : (german ? 'Maschine bereit' : 'Machine ready'))
                  : t('extractFailed', lang)}</summary>
                {machineResult.ok ? (
                  <div style={{color: '#22c55e'}}>
                    {machineResult.lines && machineResult.lines.map((l, i) =>
                      <div key={i} style={{color: '#94a3b8', marginLeft: 8}}>{l}</div>
                    )}
                    <DecodedMapPanel result={machineResult} lang={lang}
                      onSelectRow={(row) => {
                        const sel = selectionForDecodedRow(row, parts, wires);
                        if (!sel) return;
                        handleSelectPart(sel.partId, false);
                        setSelectedWire(sel.wireId || null);
                      }}
                      onSelectConflict={(conflict) => {
                        const sel = selectionForDecodedConflict(conflict, parts, wires);
                        if (!sel) return;
                        setSelectedParts(new Set(sel.parts));
                        setSelectedWire(sel.firstWireId || null);
                      }} />
                  </div>
                ) : (
                  <div style={{color: '#f87171'}}>
                    {machineResult.reasons.map((r, i) =>
                      <div key={i} style={{color: '#fbbf24', marginLeft: 8, marginTop: 2}}>{r}</div>
                    )}
                    <DecodedMapPanel result={machineResult} lang={lang}
                      onSelectRow={(row) => {
                        const sel = selectionForDecodedRow(row, parts, wires);
                        if (!sel) return;
                        handleSelectPart(sel.partId, false);
                        setSelectedWire(sel.wireId || null);
                      }}
                      onSelectConflict={(conflict) => {
                        const sel = selectionForDecodedConflict(conflict, parts, wires);
                        if (!sel) return;
                        setSelectedParts(new Set(sel.parts));
                        setSelectedWire(sel.firstWireId || null);
                      }} />
                  </div>
                )}
                {machineResult.notes && machineResult.notes.length > 0 && (
                  <div style={{color: '#94a3b8', marginTop: 4}}>
                    {machineResult.notes.map((n, i) =>
                      <div key={i} style={{marginLeft: 8}}>💡 {n}</div>
                    )}
                  </div>
                )}
              </details>
            )}
            {/* Machine Loader — visible after successful Build Machine */}
            {machineResult && machineResult.ok && (() => {
              // extractMachine reports kind 'eater6502' (not '6502') for the
              // W65C02 bench — matching only '6502' here left the 6502 loader
              // with zero presets on deploy (owner report, 2038790).
              const kind = (machineResult.kind === 'eater6502' || machineResult.kind === '6502') ? 'eater6502'
                : machineResult.kind === 'z80' ? 'z80'
                : machineResult.kind === 'i8086' ? 'i8086'
                : machineResult.kind === 'cp1' ? 'cp1' : null;
              // Each preset names its SLOT (machine-media routing) and its
              // boot PROFILE — the machine shape the image was built for.
              // Tali Forth is a py65mon build and MS BASIC an Eater-map/ACIA
              // build; booting either on the user's extracted bus map would
              // run silently into open bus, which is worse than saying so.
              const standardRom = (machineResult.regions || []).some(region =>
                region.kind === 'rom' && region.start === 0x8000 && region.end === 0xffff);
              const lcd = kind === 'eater6502' && standardRom
                ? find6502LcdWiring(parts, wires, machineResult.chips || []) : null;
              const chips = machineResult.chips || [];
              const presets = kind === 'eater6502' ? [
                { id: 'forth', label: 'Tali Forth 2', rom: 'taliforth-py65mon.bin', slot: 'rom', profile: 'py65mon',
                  hint: 'Interactive Forth (public domain) — py65mon console map, type at the ok prompt' },
                { id: 'basic', label: 'MS BASIC (6502)', rom: 'basic.rom', slot: 'rom', profile: 'eater',
                  hint: 'Microsoft BASIC 1.1 (MIT reconstruction) — Eater map, ACIA serial' },
                ...(lcd ? [{id: 'lcdhello', label: 'LCD Hello', rom: lcd.bits === 4 ? 'lcd-hello-4bit.bin' : 'lcd-hello.bin',
                  makeBytes: lcd.bits === 4 ? () => make6502LcdHelloRom(lcd.at) : null, slot: 'rom',
                  hint: 'Writes HI BRICKWRIGHT to the wired HD44780'}] : []),
                ...(standardRom && chips.some(chip => chip.kind === 'vdp' && chip.at === 0x4000)
                  ? [{id: 'vdphello', label: 'VDP Hello', rom: 'rom.bin', path: 'examples/eater6502-vdp-hello/rom.bin',
                    slot: 'rom', hint: 'Displays text through the TMS9918'}] : []),
                ...(standardRom && chips.some(chip => chip.kind === 'simplevga') &&
                  parts.some(part => part.kind === 'ssd1306') && parts.some(part => part.kind === 'ps2')
                  ? [{id: 'aurora65', label: 'Aurora/65', rom: 'rom.bin', path: 'examples/aurora65-workstation/rom.bin',
                    slot: 'rom', hint: 'Displays the Aurora/65 workstation on SimpleVGA'}] : []),
              ] : kind === 'z80' ? [
                { id: 'bbcbasic', label: 'BBC BASIC', rom: 'bbcbasic.com', slot: 'com', profile: 'cpm',
                  hint: 'R.T. Russell (zlib) — CP/M .COM over the BDOS shim, type at the > prompt' },
                // Six bytes, the whole first program of every Searle-lineage
                // build: IN A,(0); OUT (0),A; JR -6. Boots on the EXTRACTED
                // machine so it reads the DIP and drives the LEDs the bench
                // actually wires.
                ...(canBootZ80SwitchMirror(machineResult) ?
                  [{ id: 'mirror', label: 'Switch Mirror', rom: 'z80-mirror.bin', slot: 'rom',
                    hint: 'Mirrors the DIP switches onto the LEDs through the 244/374 pair — flip a switch, watch the LED' }] : []),
              ] : kind === 'i8086' ? [
                // An 8086 ROM image sits at the TOP of the 1M space (reset
                // vector at FFFF0h is INSIDE it), so these load high, not at 0
                // — romAt is computed from the image length at load time. Each
                // is a whole self-booting board's firmware, not a program fed
                // to the drawn bench: the serial monitor needs a 16550 at 10h,
                // the CGA demo a CGA card + the B800 text page. On a bench that
                // lacks them the ROM runs into open bus — the hint says which.
                { id: 'serialmon', label: 'Serial Shell', rom: 'i8086-serial-monitor.bin', slot: 'rom', profile: 'serialshell',
                  hint: 'Banner + echo over a 16550 at port 10h (SERIALSHELL8086 map) — type in the Serial console' },
                { id: 'cgademo', label: 'CGA Text Demo', rom: 'i8086-cga-demo.bin', slot: 'rom', profile: 'cgademo',
                  hint: 'Writes a message to the CGA text page at B800 (CGADEMO8086 map) — shows in the Display widget' },
                { id: 'cgagfx', label: 'CGA Graphics', rom: 'i8086-cga-gfx-demo.bin', slot: 'rom', profile: 'cgademo',
                  hint: 'CGA mode 4 (320x200x4) colour bars, drawn bare-metal into B800 (CGADEMO8086 map) — the Display widget in graphics mode' },
                { id: 'vgademo', label: 'VGA 256-colour', rom: 'i8086-vga-demo.bin', slot: 'rom', profile: 'vgademo',
                  hint: 'VGA mode 13h (320x200x256) colour bands, drawn bare-metal into A000 (VGADEMO8086 map) — the Display widget in 256 colours' },
                { id: 'hercdemo', label: 'Hercules Mono', rom: 'i8086-hercules-demo.bin', slot: 'rom', profile: 'hercdemo',
                  hint: 'Hercules 720x348 mono graphics, drawn bare-metal into B000 (HERCDEMO8086 map) — the Display widget in monochrome, four-bank interleave' },
                { id: 'egademo', label: 'EGA 16-colour', rom: 'i8086-ega-demo.bin', slot: 'rom', profile: 'egademo',
                  hint: 'EGA planar 16-colour graphics, drawn bare-metal across four bit planes at A000 (EGADEMO8086 map) — the Display widget in planar EGA' },
                { id: 'kbddemo', label: 'Keyboard Echo', rom: 'i8086-keyboard-demo.bin', slot: 'rom', profile: 'kbddemo',
                  hint: 'Type and it echoes: INT 09h reads the 8255 scancode, translates set-1 to ASCII, writes to the CGA screen (KBDDEMO8086) — the Keyboard widget through a real IRQ1' },
                { id: 'deskdemo', label: 'Timer + Keyboard', rom: 'i8086-desk-demo.bin', slot: 'rom', profile: 'deskdemo',
                  hint: 'Two interrupts at once: a live clock ticks at the top-right (IRQ0) while what you type echoes below (IRQ1), the 8259 arbitrating both (DESKDEMO8086) — the capstone' },
                { id: 'blink', label: 'Blink (GPIO)', rom: 'i8086-blink-demo.bin', slot: 'rom', profile: 'blink',
                  hint: 'The minimal GPIO board: walks a bit across the LEDs on 8255 port B and mirrors an active-low switch from port C (BLINK8086) — drives the LED and switch panels; needs an 8255 at 60h' },
                { id: 'timerdemo', label: 'Timer Tick', rom: 'i8086-timer-demo.bin', slot: 'rom', profile: 'timerdemo',
                  hint: 'Hooks INT 8, paints a live counter on each 8254 tick (TIMERDEMO8086 map: PIC+PIT+CGA) — the interrupt path end to end' },
              ] : [];
              // An 8086 ROM image is mapped so its last byte is at FFFFFh — the
              // reset far-jump at FFFF0h then falls inside it. So the load
              // address is 1M minus the image length (a 32K image → F8000h, a
              // 64K BIOS → F0000h). For the other CPUs the ROM sits at 0 and
              // there is no load address to carry.
              const loadAddrFor = (bytes) => kind === 'i8086' ? (0x100000 - bytes.length) : undefined;
              const dispatchLoad = (slotId, bytes, profile, name) => {
                window.dispatchEvent(new CustomEvent('bw-machine-media-load', {
                  detail: { slotId, bytes, kind, profile, name, romAt: loadAddrFor(bytes),
                    ...(kind === 'z80' && slotId === 'rom' && !profile ? {wiredZ80Board: circuit.board} : {}) },
                }));
              };
              const hex = (n) => n === undefined ? '' : ` @ ${n.toString(16).toUpperCase()}h`;
              const loadPreset = async (p, fromLibrary = false) => {
                if (activeExtraction.current !== machineResult) {
                  if (fromLibrary) throw new Error('The circuit changed. Build the machine again to choose firmware.');
                  return;
                }
                const request = ++mediaRequest.current;
                try {
                  setLoaderNote(`fetching ${p.rom}…`);
                  let bytes;
                  if (p.makeBytes) {
                    bytes = p.makeBytes();
                  } else {
                    const url = new URL(p.path || `static/roms/${p.rom}`, document.baseURI).href;
                    const res = await fetch(url);
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);
                    bytes = new Uint8Array(await res.arrayBuffer());
                  }
                  if (request !== mediaRequest.current) {
                    if (fromLibrary) throw new Error('Firmware selection changed.');
                    return;
                  }
                  dispatchLoad(p.slot, bytes, p.profile, p.rom);
                  setLoaderNote(`${p.rom} (${bytes.length} bytes)${hex(loadAddrFor(bytes))} · ${german ? "ausgewählt" : "selected"}`);
                } catch (e) {
                  if (request === mediaRequest.current) setLoaderNote(`✗ ${p.rom}: ${e.message}`);
                  if (fromLibrary) throw e;
                }
              };
              const loadFile = async (file) => {
                if (activeExtraction.current !== machineResult) return;
                const request = ++mediaRequest.current;
                try {
                  const bytes = new Uint8Array(await file.arrayBuffer());
                  if (request !== mediaRequest.current) return;
                  if (kind === 'cp1' && bytes.length !== 2048) {
                    throw new Error(/^de/i.test(lang) ? 'Die CP1-Firmware muss genau 2048 Byte enthalten.' : 'CP1 firmware must contain exactly 2048 bytes.');
                  }
                  const slot = kind === 'i8086' || kind === 'cp1' ? 'rom' : (/\.com$/i.test(file.name) ? 'com' : 'rom');
                  dispatchLoad(slot, bytes, slot === 'com' ? 'cpm' : null, file.name);
                  setLoaderNote(`${file.name} (${bytes.length} bytes)${hex(loadAddrFor(bytes))} · ${german ? "ausgewählt" : "selected"}`);
                } catch (error) {
                  if (request === mediaRequest.current) setLoaderNote(`✗ ${file.name}: ${error.message}`);
                }
              };
              if (kind === 'cp1') return (
                <details style={{marginTop: 4, color: '#cbd5e1', fontSize: 10}}>
                  <summary style={{cursor: 'pointer'}}>{german ? 'Eigenes ROM öffnen' : 'Open custom ROM'}</summary>
                  <input type="file" accept=".bin,.rom" data-testid="bw-machine-load-file"
                    aria-label={german ? 'CP1-ROM importieren' : 'Import CP1 ROM'}
                    style={{maxWidth: '100%'}} onChange={async event => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) await loadFile(file);
                    }} />
                  {loaderNote && <div role="status" data-loader-note>{loaderNote}</div>}
                </details>
              );
              return (
                <div style={{marginTop: 8, padding: 6, borderRadius: 4, background: '#1e293b', border: '1px solid #334155'}}>
                  <div style={{fontSize: 10, color: '#94a3b8', fontWeight: 600, marginBottom: 4}}>
                    {t('machineLoadHeading', lang)}
                  </div>
                  {onOpenMachineLibrary && <button type="button" onClick={() => onOpenMachineLibrary(kind, presets.map(p => ({
                    id: p.id, title: p.label, summary: german ? t(`machinePresetHint_${p.id}`, 'de') : p.hint,
                    run: () => loadPreset(p, true),
                  })))}>
                    {german ? 'Firmware-Bibliothek' : 'Firmware library'}
                  </button>}
                  <details open={kind !== 'eater6502'} style={{color: '#cbd5e1', fontSize: 11}}>
                    <summary>{german ? 'Programme und Dateien' : 'Presets and files'}</summary>
                  <div style={{display: 'flex', flexDirection: 'column', gap: 4}}>
                    {presets.map(p => (
                      <button key={p.id} onClick={() => loadPreset(p)} title={/^de/i.test(lang) ? t(`machinePresetHint_${p.id}`, 'de') : p.hint}
                        data-testid={`bw-machine-preset-${p.id}`}
                        style={{padding: '4px 8px', cursor: 'pointer', fontSize: 10,
                          background: '#0f172a', border: '1px solid #475569', borderRadius: 3,
                          color: '#93c5fd', fontFamily: 'monospace', textAlign: 'left'}}>
                        📀 {p.label}
                      </button>
                    ))}
                    <label style={{padding: '4px 8px', cursor: 'pointer', fontSize: 10,
                      background: '#0f172a', border: '1px solid #475569', borderRadius: 3,
                      color: '#a5b4fc', fontFamily: 'monospace'}}>
                      📁 {t('machineLoadFile', lang)}
                      {/* The only named way to put an arbitrary ROM image on the
                          bench, and until now it had no handle a gate could take.
                          For kind 'i8086' loadFile dispatches slot 'rom' with a null
                          profile, which is the ONE boot-media branch that reaches a
                          machine WITH CHIPS: the ASM tab always sends profile 'dos'
                          (a chipless bench) and the no-media route boots the BIOS,
                          whose only refusal is pic1's four-step init window. So this
                          input is where a chip refusal can be produced by a program
                          at all, and the id is what lets a gate say so. */}
                      <input type="file" accept=".hex,.ihx,.bin,.rom,.com"
                        data-testid="bw-machine-load-file"
                        style={{display: 'none'}}
                        onChange={e => { if (e.target.files[0]) loadFile(e.target.files[0]); }} />
                    </label>
                    <div style={{fontSize: 9, color: '#64748b', marginTop: 2}}>
                      {t('machineLoadAsmHint', lang)}
                    </div>
                  </div>
                  </details>
                  {loaderNote && <div role="status" data-loader-note style={{fontSize: 10, color: '#cbd5e1'}}>
                    {loaderNote}
                  </div>}
                </div>
              );
            })()}
          </section>
        )}
        {mode === 'simulate' && (
          <section data-simulation-controls aria-label={t('simControls', lang)}
            style={{width: '100%', flex: '0 0 auto', boxSizing: 'border-box', padding: 5,
              borderRadius: 6, background: '#f8fafc', border: '1px solid #cbd5e1'}}>
            <div style={{display: 'flex', gap: 4, alignItems: 'center'}}>
              {!externalBoard && <>
                <button type="button" onClick={handleSimPause} disabled={!!simClockError}
                  aria-label={simPaused ? t('resumeSim', lang) : t('pauseSim', lang)}
                  title={simPaused ? t('resumeSim', lang) : t('pauseSim', lang)}
                  style={{minWidth: 28, minHeight: 28}}>{simPaused ? '▶' : '⏸'}</button>
                <button type="button" onClick={handleSimStep} disabled={!simPaused || simStepping || !!simClockError}
                  aria-label={t('stepOneTick', lang)} title={t('stepOneTick', lang)}
                  style={{minWidth: 28, minHeight: 28}}>⏭</button>
                <select value={simSpeed} onChange={e => setSimSpeed(Number(e.target.value))}
                  aria-label={t('simSpeed', lang)} title={t('simSpeed', lang)} style={{minHeight: 28}}>
                  <option value={0.25}>0.25×</option><option value={1}>1×</option><option value={4}>4×</option>
                </select>
              </>}
              <details style={{flex: 1, minWidth: 0}}>
                <summary style={{cursor: 'pointer', minHeight: 28, lineHeight: '28px', fontSize: 11, color: '#334155'}}>
                  {/^de/i.test(lang) ? 'Schaltungsanalyse' : 'Circuit analysis'}
                </summary>
                <OperatingPointPanel board={activeBoard} blockers={circuit.analysisBlockers} lang={lang} />
                <SourceAnalysisPanel circuit={circuit} liveBoard={activeBoard} lang={lang} />
              </details>
            </div>
            {simStepping && <div role="status">{t('simAdvancingTick', lang)}</div>}
            {/* Where BoardCanvas is mounted (Realistic and Plate views) it renders
                this alert under its toolbar, always visible; here only for the
                schematic and board views. */}
            {simClockError && (showSchematic || showBoard) &&
              <div role="alert">{t('simStopped', lang)} {simClockError}</div>}
          </section>
        )}
        <div style={{ display: 'flex', flex: '0 0 auto', gap: 4, width: 280 }}>
          <button onClick={toggleScope} style={{ flex: 1, padding: '4px 6px', background: showScope ? '#2c3e50' : '#16213e', border: '1px solid #3498db', borderRadius: 4, color: '#3498db', fontFamily: 'monospace', fontSize: 10 }}>
            {showScope ? (/^de/i.test(lang) ? '▣ Oszilloskop verbergen' : '▣ Hide scope') : (/^de/i.test(lang) ? '▣ Oszilloskop' : '▣ Scope')}
          </button>
          <button onClick={toggleMeter} style={{ flex: 1, padding: '4px 6px', background: showMeter ? '#2c3e50' : '#16213e', border: '1px solid #f1c40f', borderRadius: 4, color: '#f1c40f', fontFamily: 'monospace', fontSize: 10 }}>
            {showMeter ? (/^de/i.test(lang) ? '⌁ Multimeter verbergen' : '⌁ Hide meter') : (/^de/i.test(lang) ? '⌁ Multimeter' : '⌁ Meter')}
          </button>
          <button onClick={toggleSweep} data-testid="bw-sweep-toggle" style={{ flex: 1, padding: '4px 6px', background: showSweep ? '#2c3e50' : '#16213e', border: '1px solid #9b59b6', borderRadius: 4, color: '#9b59b6', fontFamily: 'monospace', fontSize: 10 }}>
            {showSweep ? (/^de/i.test(lang) ? '∿ Sweep verbergen' : '∿ Hide sweep') : '∿ Sweep'}
          </button>
        </div>
        {showScope && <div data-scope-module style={{width: 280, flex: '0 0 auto'}}><ScopePanel board={activeBoard} audioEnabled={mode === 'simulate'} nets={(activeBoard && activeBoard.getNets) ? activeBoard.getNets().map(n => n.id ?? n) : []} lang={lang} /></div>}
        <button data-testid="bw-components-toggle" aria-pressed={showComponents}
          onClick={() => setShowComponents(value => !value)}
          style={{width: 280, padding: '5px 8px', border: '1px solid #38bdf8', borderRadius: 4,
            background: showComponents ? '#2c3e50' : '#16213e', color: '#7dd3fc', fontFamily: 'monospace'}}>
          {t('componentsTitle', lang)}
        </button>
        {showComponents && <div style={{width: 280, flex: '0 0 auto'}}>
          <ComponentMeasurements board={activeBoard} parts={parts} selectedPart={selectedPart}
            onSelectPart={handleSelectPart} onLimitsChange={setPartLimits} onReadings={onComponentReadings}
            annotate={annotateComponents} onAnnotateChange={setAnnotateComponents} lang={lang} />
        </div>}
        {showMeter && <div data-meter-module style={{width: 280, flex: '0 0 auto'}}><Multimeter circuit={circuit} wires={wires} parts={parts} placingProbe={placingProbe} onStartPlacing={handleStartPlacing} onStopPlacing={handleStopPlacing} probePlacement={probePlacement} lang={lang} /></div>}
        {showSweep && <div data-sweep-module style={{width: 280, flex: '0 0 auto'}}><SweepPanel board={circuit.board} nets={(circuit.board && circuit.board.getNets) ? circuit.board.getNets().map(n => n.id ?? n) : []} lang={lang} /></div>}
        {/* Orientation input — for accelerometer parts (mpu6050, adxl335, memsic2125) */}
        {parts.filter(p => ['mpu6050', 'adxl335', 'memsic2125'].includes(p.kind)).map(p => (
          <OrientationInput key={p.id} partId={p.id} kind={p.kind} lang={lang}
            onSetParam={handleSetPartParam} />
        ))}
        {/* Stimulus controls — knock/tap, distance, motion and sound for sensors
            without fabric controls. Through handleSetPartParam, like every other
            param write: these two panels called board.setDeviceParam, which no
            board has ever defined, so the optional chain swallowed every tap,
            distance and tilt — and never reached the external (debugger)
            board either, which is the one the firmware actually polls. */}
        <StimulusControls parts={parts} board={activeBoard} onControlChange={handleControlChange}
          lang={lang} onSetParam={handleSetPartParam} />
        </div>
      </div>
      ) : (
        <button onPointerDownCapture={e => { e.stopPropagation(); setRightOpen(true); }} onMouseDownCapture={e => e.stopPropagation()} onClick={() => setRightOpen(true)} style={{
          position: 'absolute', right: 4, top: 52, zIndex: 70,
          width: 28, height: 28, padding: 0, display: 'grid', placeItems: 'center',
          background: 'rgba(255,255,255,.96)', border: '1px solid #94a3b8',
          boxShadow: '0 2px 8px rgba(15,23,42,.24)', borderRadius: '999px',
          color: '#334155', cursor: 'pointer', fontFamily: 'system-ui, sans-serif', fontSize: 20, lineHeight: 1,
        }} aria-label={/^de/i.test(lang) ? 'Instrumentenpanel ausklappen' : 'Expand instruments panel'} aria-expanded="false" title={/^de/i.test(lang) ? 'Instrumentenpanel ausklappen' : 'Expand instruments panel'}>‹</button>
      )}
    </div>
  );
}

CircuitDesigner.supportsWiredExampleBoot = true;
