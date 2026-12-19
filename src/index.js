/**
 * bw-circuit-ui — importable entry point.
 *
 * Standalone (demo mode):
 *   import { setEngine, CircuitDesigner } from 'bw-circuit-ui';
 *   setEngine({ BoardImpl, inferNetlist, checkWiring });
 *   <CircuitDesigner project={{ pins: [...] }} />
 *
 * With live emulator:
 *   const board = new BoardImpl(5.0);
 *   const adapter = createEmu8051Adapter(emulator, board);
 *   board.setNetlist(parts, nets);
 *   <CircuitDesigner project={{ pins: [...] }} board={board} />
 *
 * With declaration sync (parts → blocks):
 *   <CircuitDesigner
 *     project={{ pins: [...] }}
 *     onDeclarationChange={(decls) => {
 *       // decls = { pins: [...], ports: [...], parts: [...] }
 *       // Write decls to project.stc — the block palette reads from there.
 *       // Polarity derived from wiring, TONE singular, ANALOG P1.x only.
 *     }}
 *   />
 *
 * The host decides where the engine comes from.
 */

export { setEngine } from './engine.js';
export { CircuitDesigner } from './components/CircuitDesigner.jsx';
export { Circuit } from './model/circuit.js';
export { createI80386DXLesson, isI80386DXLesson } from './model/i80386dx-wired-lesson.js';
export {
  BOUNDED_RESEARCH_OBSERVATION_PROFILE, SOURCE_OBSERVATION_PROFILE,
  runSourceAnalyses, sourceAnalysisDescriptors,
} from './model/source-analysis.js';
export { inferCircuit, checkWiring } from './model/inference.js';
export { createMeterState, readMeter } from './model/multimeter.js';
export { generatePartName, partToDeclaration, circuitToDeclarations } from './model/declarations.js';
// Stud Grid precomputed plates: the host computes keys to serve
// `getPrecomputedPlate(key)` and to check its shipped plates are current.
export { STUDGRID_CONVERTER_VERSION, plateCacheKey, plateInput } from './model/studgrid/precomputed.js';

// Panels — for host integration (lite's circuit tab)
export { DrcPanel } from './components/DrcPanel.jsx';
export { BomPanel } from './components/BomPanel.jsx';
export { ExamplesBrowser } from './components/ExamplesBrowser.jsx';
export { VdpScreen } from './components/VdpScreen.jsx';
export { OrientationInput } from './components/OrientationInput.jsx';
export { MidiMonitor } from './components/MidiMonitor.jsx';
export { StimulusControls } from './components/StimulusControls.jsx';
export { OperatingPointPanel } from './components/OperatingPointPanel.jsx';
export { SourceAnalysisPanel } from './components/SourceAnalysisPanel.jsx';
export { runPrecisionSourceAnalysis } from './model/source-analysis-view.js';
export { runCircuitSourceAnalyses } from './model/source-analysis.js';
export { SerialConsole } from './components/SerialConsole.jsx';
export { AsmDebugPanel } from './components/AsmDebugPanel.jsx';
export { ArchitectureFace } from './components/ArchitectureFace.jsx';
export { FramebufferFace } from './components/FramebufferFace.jsx';
export { MediaPanel } from './components/MediaPanel.jsx';
export { PortLeds } from './components/PortLeds.jsx';
export { SwitchPanel } from './components/SwitchPanel.jsx';

// Panel data functions
export { runDrc, setExtractors } from './model/drc.js';
export { generateBom, bomToCsv } from './model/bom.js';
export {
  CARRIERS, carrierOptionsForPart, carrierForPart,
  carrierFootprintForPart, breadboardFootprintForPart,
} from './model/carriers.js';
export { exportGerbers } from './model/exporters/gerber.js';
export { toCircuitikz, escapeTex } from './model/exporters/circuitikz.js';

// Every writer we ship, and the only list a menu may render from. Exporting
// the REGISTRY rather than eleven functions is the point: a host that adds a
// format to its own menu by hand is how three of ours went dark.
// (model/exporters/registry.js carries the measurement.)
export {
  CIRCUIT_EXPORTS, BOARD_EXPORTS, ALL_EXPORTS, runExport,
} from './model/exporters/registry.js';
export { downloadText, downloadBlob } from './model/exporters/download.js';
export { svgToPngBlob, svgStringToPngBlob, serializeSvgStandalone, exportSvgAsPng } from './model/export-png.js';
export {
  IMPORT_FORMATS, importCircuit, getSupportedFormats, parseLtspiceAscDocument, parseLtspiceAsy,
} from './importers/index.js';
export {
  importSpiceDeckToCircuit, exportCircuitToSpiceDeck, parseSpiceDeckValue, formatSpiceDeckValue,
} from './model/spice-deck-io.js';

// Machine extraction (wired-bus → bootable config)
export { extractMachine } from './model/machine-extract.js';
export { describeDecodedMap, shouldInvalidateExtraction, selectionForDecodedRow, selectionForDecodedConflict } from './model/decoded-map.js';
export { DecodedMapPanel } from './components/DecodedMapPanel.jsx';
export { AyFace } from './components/AyFace.jsx';
export { reseatOnto8086 } from './model/reseat.js';

// Audio — share the host's AudioContext so circuit buzzers and Scratch
// sound blocks don't fight over the browser's audio thread.
export { setSharedAudioContext } from './audio/buzzer-audio.js';

// Energy canvas, spectrum analysis & engineering calculators
export {
  VOLTAGE_COLOR_LEGEND, DEFAULT_POWER_RATINGS_W,
  voltageToLogColor, currentToDashSpec, computeEnergyLedger,
} from './model/energy-view.js';
export {
  computeFft, analyzeSpectrum, evaluateWaveformExpr,
} from './model/spectrum.js';
export {
  E24_VALUES, E96_VALUES, snapToESeries, stepESeries,
  calcVoltageDivider, calcRcFilter, calcLcFilter,
  calcOpAmpGain, calcLedResistor, calcBuckBoost,
  stampCalculatorCircuit,
} from './model/calculators.js';

// Tolerance-band envelope shading & self-contained HTML design reports / sharing
export {
  DEFAULT_TOLERANCES,
  buildCornerParameterSets,
  computeToleranceEnvelope,
  envelopeToSvgPoints,
  envelopeToSvgPolygon,
} from './model/tolerance-bands.js';
export {
  REPORT_SECTIONS, SHARE_FRAGMENT_VERSION, SHARE_FRAGMENT_PREFIX, DEFAULT_MAX_SHARE_BYTES,
  escapeHtml, sanitizeSvg,
  generateHtmlDesignReport,
  encodeCircuitShareFragment,
  decodeCircuitShareFragment,
} from './model/design-report.js';

// GPU-accelerated scope decimation, smart offset axes & solver-notes chip
export {
  MIN_AXIS_SIG_FIGS, MAX_AXIS_SIG_FIGS, DEFAULT_AXIS_SIG_FIGS,
  createColumnBuffer,
  decimateToPixelColumns,
  appendColumnSamples,
  formatSmartAxis,
  summarizeSolverNotes,
  buildColumnStripVertices,
  createScopeTraceRenderer,
} from './model/scope-gpu.js';

// i18n
export { t } from './i18n/strings.js';
