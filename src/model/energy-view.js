/**
 * Live Energy Canvas helpers (UI-ENERGY-CANVAS):
 * - Fixed logarithmic voltage color scale (1 mV – 1 kV) with polarity legend
 * - Current-proportional wire dash animation spec
 * - Energy / power-flow ledger with conservation residual & over-rating flags
 *
 * Zero dependencies; safe in both browser and Node.js.
 * @module
 */

const MIN_VOLTS = 1e-3; // 1 mV
const MAX_VOLTS = 1e3;  // 1 kV
const LOG_MIN = Math.log10(MIN_VOLTS); // -3
const LOG_MAX = Math.log10(MAX_VOLTS); // +3
const LOG_SPAN = LOG_MAX - LOG_MIN;    // 6 decades

const NEUTRAL_COLOR = '#64748b';

// Positive polarity stops: 1 mV -> 1 kV (warm perceptual ramp)
const POSITIVE_STOPS = Object.freeze([
  { volts: 1e-3, label: '+1 mV',   rgb: [52, 211, 153] },  // #34d399
  { volts: 1e-2, label: '+10 mV',  rgb: [163, 230, 53] },  // #a3e635
  { volts: 1e-1, label: '+100 mV', rgb: [250, 204, 21] },  // #facc15
  { volts: 1e0,  label: '+1 V',    rgb: [251, 146, 60] },  // #fb923c
  { volts: 1e1,  label: '+10 V',   rgb: [249, 115, 22] },  // #f97316
  { volts: 1e2,  label: '+100 V',  rgb: [239, 68, 68] },   // #ef4444
  { volts: 1e3,  label: '+1 kV',   rgb: [190, 18, 60] },   // #be123c
]);

// Negative polarity stops: -1 mV -> -1 kV (cool perceptual ramp)
const NEGATIVE_STOPS = Object.freeze([
  { volts: -1e-3, label: '-1 mV',   rgb: [125, 211, 252] }, // #7dd3fc
  { volts: -1e-2, label: '-10 mV',  rgb: [56, 189, 248] },  // #38bdf8
  { volts: -1e-1, label: '-100 mV', rgb: [59, 130, 246] },  // #3b82f6
  { volts: -1e0,  label: '-1 V',    rgb: [37, 99, 235] },   // #2563eb
  { volts: -1e1,  label: '-10 V',   rgb: [79, 70, 229] },   // #4f46e5
  { volts: -1e2,  label: '-100 V',  rgb: [109, 40, 217] },  // #6d28d9
  { volts: -1e3,  label: '-1 kV',   rgb: [88, 28, 135] },   // #581c87
]);

function rgbToHex(r, g, b) {
  const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const hex = (v) => clampByte(v).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/**
 * Compact legend stops covering -1 kV through 0 V to +1 kV.
 * Ordered monotonically from most negative to most positive.
 */
export const VOLTAGE_COLOR_LEGEND = Object.freeze([
  ...[...NEGATIVE_STOPS].reverse().map((s) => Object.freeze({
    volts: s.volts,
    label: s.label,
    polarity: 'negative',
    color: rgbToHex(s.rgb[0], s.rgb[1], s.rgb[2]),
  })),
  Object.freeze({
    volts: 0,
    label: '0 V',
    polarity: 'zero',
    color: NEUTRAL_COLOR,
  }),
  ...POSITIVE_STOPS.map((s) => Object.freeze({
    volts: s.volts,
    label: s.label,
    polarity: 'positive',
    color: rgbToHex(s.rgb[0], s.rgb[1], s.rgb[2]),
  })),
]);

/**
 * Map a signed node voltage (in Volts) to a fixed logarithmic perceptual color.
 *
 * - `|volts| < 1 mV` or non-finite → neutral slate (`#64748b`)
 * - `+1 mV .. +1 kV` → warm ramp interpolated smoothly in log10(|V|)
 * - `-1 mV .. -1 kV` → cool ramp interpolated smoothly in log10(|V|)
 *
 * @param {number} volts
 * @returns {string} CSS `#rrggbb` color string
 */
export function voltageToLogColor(volts) {
  if (typeof volts !== 'number' || !Number.isFinite(volts)) return NEUTRAL_COLOR;
  const absV = Math.abs(volts);
  if (absV < MIN_VOLTS) return NEUTRAL_COLOR;

  const stops = volts > 0 ? POSITIVE_STOPS : NEGATIVE_STOPS;
  const clamped = Math.min(MAX_VOLTS, Math.max(MIN_VOLTS, absV));
  const t = (Math.log10(clamped) - LOG_MIN) / LOG_SPAN; // 0..1 across 6 decades
  const pos = t * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(pos));
  const frac = pos - idx;

  const a = stops[idx].rgb;
  const b = stops[idx + 1].rgb;
  return rgbToHex(
    a[0] + (b[0] - a[0]) * frac,
    a[1] + (b[1] - a[1]) * frac,
    a[2] + (b[2] - a[2]) * frac,
  );
}

/**
 * Convert a signed branch current (in Amperes) to SVG/Canvas wire dash
 * animation parameters.
 *
 * Scales logarithmically from 1 µA to 10 A so microamp bias currents remain
 * gently visible while amp-level power rails animate briskly.
 *
 * @param {number} amps Signed branch current in Amperes
 * @returns {{
 *   amps: number,
 *   active: boolean,
 *   direction: -1 | 0 | 1,
 *   normalized: number,
 *   dashLength: number,
 *   gap: number,
 *   speed: number,
 *   strokeDasharray: string,
 * }}
 */
export function currentToDashSpec(amps) {
  const MIN_ACTIVE_A = 1e-9;
  const LOG_I_MIN = -6; // 1 uA
  const LOG_I_MAX = 1;  // 10 A

  if (typeof amps !== 'number' || !Number.isFinite(amps) || Math.abs(amps) < MIN_ACTIVE_A) {
    return {
      amps: Number.isFinite(amps) ? amps : 0,
      active: false,
      direction: 0,
      normalized: 0,
      dashLength: 0,
      gap: 0,
      speed: 0,
      strokeDasharray: 'none',
    };
  }

  const absI = Math.abs(amps);
  const direction = amps > 0 ? 1 : -1;
  const logI = Math.log10(absI);
  const normalized = Math.max(0, Math.min(1, (logI - LOG_I_MIN) / (LOG_I_MAX - LOG_I_MIN)));

  const dashLength = Number((4 + 10 * normalized).toFixed(2));
  const gap = Number((14 - 8 * normalized).toFixed(2));
  const speed = Number((8 + 172 * normalized).toFixed(2)); // px/s

  return {
    amps,
    active: true,
    direction,
    normalized: Number(normalized.toFixed(4)),
    dashLength,
    gap,
    speed,
    strokeDasharray: `${dashLength} ${gap}`,
  };
}

/** Default thermal power ratings (Watts) when a part omits an explicit rating. */
export const DEFAULT_POWER_RATINGS_W = Object.freeze({
  resistor: 0.25,
  potentiometer: 0.25,
  led: 0.1,
  diode: 0.5,
  zener: 0.5,
  npn: 0.5,
  pnp: 0.5,
  nmos: 1.0,
  pmos: 1.0,
});

const SOURCE_KINDS = new Set(['vsource', 'battery', 'vcc', 'isource', 'ac_source', 'pulse_source']);
const LOAD_KINDS = new Set(['led', 'lamp', 'motor', 'speaker', 'buzzer', 'heater', 'servo', 'relay']);
const REACTIVE_KINDS = new Set(['capacitor', 'inductor']);

function mapOrObjGet(container, key) {
  if (!container || key == null) return undefined;
  if (container instanceof Map) return container.get(key);
  if (typeof container === 'object' && Object.prototype.hasOwnProperty.call(container, key)) {
    return container[key];
  }
  return undefined;
}

function lookupTerminalVoltage(part, terminal, nodeVoltages) {
  if (!nodeVoltages) return undefined;
  // Direct part:terminal or part.terminal keys
  const direct = mapOrObjGet(nodeVoltages, `${part.id}:${terminal}`)
    ?? mapOrObjGet(nodeVoltages, `${part.id}.${terminal}`);
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct;

  // Net name lookup if the part carries a terminal->net map
  const netName = part.nets?.[terminal] ?? part.terminalNets?.[terminal];
  if (netName != null) {
    const netV = mapOrObjGet(nodeVoltages, netName);
    if (typeof netV === 'number' && Number.isFinite(netV)) return netV;
  }

  return undefined;
}

function defaultTerminalsForPart(part) {
  if (Array.isArray(part.terminals) && part.terminals.length > 0) return part.terminals;
  switch (part.kind) {
    case 'vsource':
    case 'battery':
    case 'isource':
      return ['pos', 'neg'];
    case 'vcc':
      return ['vcc'];
    case 'gnd':
      return ['gnd'];
    case 'led':
    case 'diode':
    case 'zener':
      return ['anode', 'cathode'];
    default:
      return ['a', 'b'];
  }
}

function ratedPowerForPart(part) {
  const explicit = part.params?.maxPowerW
    ?? part.params?.ratedPowerW
    ?? part.params?.powerRatingW
    ?? part.ratings?.maxPowerW;
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit > 0) {
    return explicit;
  }
  const fallback = DEFAULT_POWER_RATINGS_W[part.kind];
  return typeof fallback === 'number' ? fallback : null;
}

/**
 * Compute a circuit-wide energy / power-flow ledger from parts, branch currents,
 * and node voltages.
 *
 * Sign convention (passive sign convention):
 * - Positive `powerW`: power absorbed by the part (load or heat dissipation).
 * - Negative `powerW`: power supplied (sourced) by the part into the circuit.
 *
 * `branchCurrents` may supply either:
 * - per-terminal currents `{ [terminal]: amps }` (positive = entering terminal),
 *   yielding exact `P = sum(V_t * I_t)` for any N-terminal device; or
 * - a scalar current `amps` for 2-terminal / 1-terminal parts (positive = from
 *   terminal 0 into terminal 1).
 *
 * @param {Array<object>} parts
 * @param {Map<string, number|object>|Record<string, number|object>} branchCurrents
 * @param {Map<string, number>|Record<string, number>} nodeVoltages
 * @returns {{
 *   entries: Array<{
 *     id: string,
 *     kind: string,
 *     powerW: number,
 *     absPowerW: number,
 *     voltageV: number,
 *     currentA: number,
 *     role: 'source' | 'load' | 'dissipative' | 'reactive' | 'idle',
 *     ratedPowerW: number | null,
 *     utilization: number | null,
 *     overRated: boolean,
 *     overRatingRatio: number | null,
 *   }>,
 *   totalSourcedW: number,
 *   totalLoadW: number,
 *   totalDissipatedW: number,
 *   totalReactiveW: number,
 *   totalAbsorbedW: number,
 *   efficiencyPct: number,
 *   conservationResidualW: number,
 *   overRatedParts: Array<object>,
 *   hasOverRating: boolean,
 * }}
 */
export function computeEnergyLedger(parts = [], branchCurrents = {}, nodeVoltages = {}) {
  const partList = Array.isArray(parts) ? parts : [];
  const entries = [];

  let totalSourcedW = 0;
  let totalLoadW = 0;
  let totalDissipatedW = 0;
  let totalReactiveW = 0;
  let totalAbsorbedW = 0;

  for (const part of partList) {
    if (!part || !part.id) continue;
    const kind = String(part.kind || 'unknown');
    const terminals = defaultTerminalsForPart(part);
    const branchEntry = mapOrObjGet(branchCurrents, part.id);

    let powerW = 0;
    let voltageV = 0;
    let currentA = 0;

    if (branchEntry && typeof branchEntry === 'object') {
      // Multi-terminal exact KCL/Tellegen form: P = sum_t V_t * I_t
      let pSum = 0;
      let maxAbsI = 0;
      let vMin = Infinity;
      let vMax = -Infinity;
      for (const term of terminals) {
        const iTerm = branchEntry[term];
        const vTerm = lookupTerminalVoltage(part, term, nodeVoltages);
        if (typeof vTerm === 'number' && Number.isFinite(vTerm)) {
          if (vTerm < vMin) vMin = vTerm;
          if (vTerm > vMax) vMax = vTerm;
        }
        if (typeof iTerm === 'number' && Number.isFinite(iTerm)) {
          if (Math.abs(iTerm) > maxAbsI) maxAbsI = Math.abs(iTerm);
          if (typeof vTerm === 'number' && Number.isFinite(vTerm)) {
            pSum += vTerm * iTerm;
          }
        }
      }
      powerW = pSum;
      currentA = maxAbsI;
      voltageV = Number.isFinite(vMax) && Number.isFinite(vMin) ? (vMax - vMin) : 0;
    } else if (typeof branchEntry === 'number' && Number.isFinite(branchEntry)) {
      currentA = branchEntry;
      if (terminals.length >= 2) {
        const v0 = lookupTerminalVoltage(part, terminals[0], nodeVoltages);
        const v1 = lookupTerminalVoltage(part, terminals[1], nodeVoltages);
        if (v0 !== undefined && v1 !== undefined) {
          voltageV = v0 - v1;
        } else {
          const directDrop = mapOrObjGet(nodeVoltages, part.id);
          if (typeof directDrop === 'number' && Number.isFinite(directDrop)) {
            voltageV = directDrop;
          } else if (SOURCE_KINDS.has(kind) && typeof part.params?.volts === 'number') {
            voltageV = part.params.volts;
          }
        }
      } else if (terminals.length === 1) {
        const v0 = lookupTerminalVoltage(part, terminals[0], nodeVoltages)
          ?? mapOrObjGet(nodeVoltages, part.id)
          ?? (kind === 'vcc' && typeof part.params?.volts === 'number' ? part.params.volts : 0);
        voltageV = Number.isFinite(v0) ? v0 : 0;
      }
      powerW = voltageV * currentA;
    }

    // Snap sub-femtowatt numerical noise to exact zero
    if (Math.abs(powerW) < 1e-15) powerW = 0;

    let role = 'idle';
    if (powerW < 0) {
      role = 'source';
      totalSourcedW += -powerW;
    } else if (powerW > 0) {
      totalAbsorbedW += powerW;
      if (part.role === 'load' || part.params?.isLoad === true || LOAD_KINDS.has(kind)) {
        role = 'load';
        totalLoadW += powerW;
      } else if (REACTIVE_KINDS.has(kind)) {
        role = 'reactive';
        totalReactiveW += powerW;
      } else {
        role = 'dissipative';
        totalDissipatedW += powerW;
      }
    } else if (SOURCE_KINDS.has(kind)) {
      role = 'source';
    }

    const absPowerW = Math.abs(powerW);
    const ratedPowerW = ratedPowerForPart(part);
    const utilization = ratedPowerW != null && ratedPowerW > 0 ? absPowerW / ratedPowerW : null;
    const overRated = utilization != null && utilization > 1.0 + 1e-9;

    entries.push({
      id: part.id,
      kind,
      powerW,
      absPowerW,
      voltageV,
      currentA,
      role,
      ratedPowerW,
      utilization,
      overRated,
      overRatingRatio: overRated ? utilization : null,
    });
  }

  const conservationResidualW = totalSourcedW - totalAbsorbedW;
  const efficiencyPct = totalSourcedW > 0
    ? (totalLoadW / totalSourcedW) * 100
    : 0;
  const overRatedParts = entries.filter((e) => e.overRated);

  return {
    entries,
    totalSourcedW,
    totalLoadW,
    totalDissipatedW,
    totalReactiveW,
    totalAbsorbedW,
    efficiencyPct,
    conservationResidualW,
    overRatedParts,
    hasOverRating: overRatedParts.length > 0,
  };
}
