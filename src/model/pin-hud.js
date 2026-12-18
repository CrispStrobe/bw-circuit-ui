/**
 * Live MCU pin HUD telemetry model (HUD-PINVIEW).
 *
 * Pure helper that computes and formats live electrical and peripheral
 * telemetry for any hovered MCU pin:
 *   - voltage (V) — never fabricated; null when unavailable
 *   - logic state (HIGH / LOW / Hi-Z / ANALOG)
 *   - direction (IN / OUT / ANALOG / POWER)
 *   - PWM duty cycle (%)
 *   - active peripheral role (I2C SDA/SCL, SPI MOSI/MISO/SCK/CS,
 *     UART TX/RX, ADC, PWM, POWER, GPIO)
 *   - EN / DE localized labels
 *
 * @module
 */

import { getPinFunctionsForPart } from './pin-functions.js';

/** MCU and programmable controller kinds eligible for the live pin HUD. */
export const MCU_HUD_KINDS = new Set([
  'mcu', 'stc_mcu', 'stc15_mcu', 'at89c2051',
  'arduino_uno', 'arduino_nano', 'arduino_mega',
  'pi_pico', 'pybadge', 'microbit', 'calliopemini', 'circuit_playground_express',
  'attiny85', 'attiny88', 'attiny88_qfn32', 'attiny13', 'attiny2313',
  'stm32f030', 'stm32f103', 'blue_pill',
  'esp32', 'esp32_c3', 'esp32_devkit', 'esp32_4848s040',
]);

/**
 * Returns true if the part kind is an MCU / programmable board.
 * @param {string | null | undefined} kind
 * @returns {boolean}
 */
export function isMcuKind(kind) {
  return typeof kind === 'string' && MCU_HUD_KINDS.has(kind);
}

/**
 * EN/DE labels for the pin HUD overlay and inspector.
 */
export const PIN_HUD_LABELS = {
  en: {
    voltage: 'Voltage',
    state: 'State',
    direction: 'Direction',
    pwm: 'PWM Duty',
    role: 'Role',
    alternates: 'Functions',
    unavailable: '—',
    directions: {
      IN: 'IN',
      OUT: 'OUT',
      ANALOG: 'ANALOG',
      POWER: 'POWER',
    },
    states: {
      HIGH: 'HIGH',
      LOW: 'LOW',
      'Hi-Z': 'Hi-Z',
      ANALOG: 'ANALOG',
    },
  },
  de: {
    voltage: 'Spannung',
    state: 'Pegel',
    direction: 'Richtung',
    pwm: 'PWM-Tastgrad',
    role: 'Funktion',
    alternates: 'Alternativen',
    unavailable: '—',
    directions: {
      IN: 'EIN',
      OUT: 'AUS',
      ANALOG: 'ANALOG',
      POWER: 'VERSORGUNG',
    },
    states: {
      HIGH: 'HIGH',
      LOW: 'LOW',
      'Hi-Z': 'Hi-Z',
      ANALOG: 'ANALOG',
    },
  },
};

/**
 * Built-in functional alias tables for common MCU families so the HUD shows
 * accurate peripheral roles (I2C, SPI, UART, ADC, PWM) even when a sidecar
 * omits or partially specifies `functions`.
 */
const MCU_PIN_ALIASES = {
  arduino_uno: {
    D0: ['UART RX'], D1: ['UART TX'],
    D3: ['PWM'], D5: ['PWM'], D6: ['PWM'], D9: ['PWM'],
    D10: ['SPI CS', 'PWM'], D11: ['SPI MOSI', 'PWM'], D12: ['SPI MISO'], D13: ['SPI SCK'],
    A0: ['ADC'], A1: ['ADC'], A2: ['ADC'], A3: ['ADC'],
    A4: ['I2C SDA', 'ADC'], A5: ['I2C SCL', 'ADC'],
    SDA: ['I2C SDA'], SCL: ['I2C SCL'],
  },
  arduino_nano: {
    D0: ['UART RX'], D1: ['UART TX'],
    D3: ['PWM'], D5: ['PWM'], D6: ['PWM'], D9: ['PWM'],
    D10: ['SPI CS', 'PWM'], D11: ['SPI MOSI', 'PWM'], D12: ['SPI MISO'], D13: ['SPI SCK'],
    A0: ['ADC'], A1: ['ADC'], A2: ['ADC'], A3: ['ADC'],
    A4: ['I2C SDA', 'ADC'], A5: ['I2C SCL', 'ADC'], A6: ['ADC'], A7: ['ADC'],
  },
  pi_pico: {
    GP0: ['UART TX', 'I2C SDA', 'SPI MISO'], GP1: ['UART RX', 'I2C SCL', 'SPI CS'],
    GP2: ['SPI SCK', 'I2C SDA'], GP3: ['SPI MOSI', 'I2C SCL'],
    GP4: ['UART TX', 'I2C SDA', 'SPI MISO'], GP5: ['UART RX', 'I2C SCL', 'SPI CS'],
    GP6: ['SPI SCK', 'I2C SDA'], GP7: ['SPI MOSI', 'I2C SCL'],
    GP8: ['UART TX', 'I2C SDA', 'SPI MISO'], GP9: ['UART RX', 'I2C SCL', 'SPI CS'],
    GP10: ['SPI SCK', 'I2C SDA'], GP11: ['SPI MOSI', 'I2C SCL'],
    GP12: ['UART TX', 'I2C SDA', 'SPI MISO'], GP13: ['UART RX', 'I2C SCL', 'SPI CS'],
    GP14: ['SPI SCK', 'I2C SDA'], GP15: ['SPI MOSI', 'I2C SCL'],
    GP16: ['SPI MISO', 'I2C SDA', 'UART TX'], GP17: ['SPI CS', 'I2C SCL', 'UART RX'],
    GP18: ['SPI SCK', 'I2C SDA'], GP19: ['SPI MOSI', 'I2C SCL'],
    GP20: ['I2C SDA'], GP21: ['I2C SCL'],
    GP26: ['ADC', 'I2C SDA'], GP27: ['ADC', 'I2C SCL'], GP28: ['ADC'],
  },
  stm32f103: {
    PA0: ['ADC', 'PWM'], PA1: ['ADC', 'PWM'], PA2: ['UART TX', 'ADC', 'PWM'], PA3: ['UART RX', 'ADC', 'PWM'],
    PA4: ['SPI CS', 'ADC'], PA5: ['SPI SCK', 'ADC'], PA6: ['SPI MISO', 'ADC', 'PWM'], PA7: ['SPI MOSI', 'ADC', 'PWM'],
    PA8: ['PWM'], PA9: ['UART TX', 'PWM'], PA10: ['UART RX', 'PWM'],
    PB0: ['ADC', 'PWM'], PB1: ['ADC', 'PWM'],
    PB6: ['I2C SCL', 'UART TX', 'PWM'], PB7: ['I2C SDA', 'UART RX', 'PWM'],
    PB8: ['I2C SCL', 'PWM'], PB9: ['I2C SDA', 'PWM'],
    PB10: ['I2C SCL', 'UART TX'], PB11: ['I2C SDA', 'UART RX'],
    PB12: ['SPI CS'], PB13: ['SPI SCK'], PB14: ['SPI MISO'], PB15: ['SPI MOSI'],
  },
  stm32f030: {
    PA0: ['ADC'], PA1: ['ADC'], PA2: ['UART TX', 'ADC'], PA3: ['UART RX', 'ADC'],
    PA4: ['SPI CS', 'ADC'], PA5: ['SPI SCK', 'ADC'], PA6: ['SPI MISO', 'ADC'], PA7: ['SPI MOSI', 'ADC'],
    PA9: ['UART TX', 'I2C SCL'], PA10: ['UART RX', 'I2C SDA'],
    PB6: ['I2C SCL'], PB7: ['I2C SDA'],
  },
  esp32_c3: {
    GPIO0: ['ADC'], GPIO1: ['ADC'], GPIO2: ['ADC'], GPIO3: ['ADC'],
    GPIO4: ['ADC', 'SPI SCK'], GPIO5: ['ADC', 'SPI MISO'],
    GPIO6: ['SPI MOSI'], GPIO7: ['SPI CS'],
    GPIO8: ['I2C SDA'], GPIO9: ['I2C SCL'],
    GPIO20: ['UART RX'], GPIO21: ['UART TX'],
  },
  mcu: {
    'P1.0': ['ADC'], 'P1.1': ['ADC'], 'P1.2': ['ADC'], 'P1.3': ['ADC', 'PWM'],
    'P1.4': ['SPI CS', 'ADC'], 'P1.5': ['SPI MOSI', 'ADC'], 'P1.6': ['SPI MISO', 'ADC'], 'P1.7': ['SPI SCK', 'ADC'],
    'P3.0': ['UART RX'], 'P3.1': ['UART TX'],
  },
};
MCU_PIN_ALIASES.blue_pill = MCU_PIN_ALIASES.stm32f103;
MCU_PIN_ALIASES.stc_mcu = MCU_PIN_ALIASES.mcu;
MCU_PIN_ALIASES.stc15_mcu = MCU_PIN_ALIASES.mcu;

const POWER_PIN_RE = /^(?:GND\d*|AGND|DGND|VSS|VCC|AVCC|VDD|5V|3V3|3\.3V|VIN|VBUS|VSYS|AREF|VREF|RESET|RST|NRST|RUN|EN|XTAL1|XTAL2|SWDIO|SWCLK|SWD_GND)$/i;

/**
 * Normalize a raw peripheral/function token into a canonical HUD role label.
 * @param {string} raw
 * @returns {string | null}
 */
export function normalizePeripheralRole(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim().toUpperCase();
  if (!s) return null;
  if (s === 'I2C SDA' || s === 'SDA' || /^I2C\d*_?SDA$/.test(s)) return 'I2C SDA';
  if (s === 'I2C SCL' || s === 'SCL' || /^I2C\d*_?SCL$/.test(s)) return 'I2C SCL';
  if (s === 'SPI MOSI' || s === 'MOSI' || s === 'COPI' || /^SPI\d*_?(?:MOSI|TX)$/.test(s)) return 'SPI MOSI';
  if (s === 'SPI MISO' || s === 'MISO' || s === 'CIPO' || /^SPI\d*_?(?:MISO|RX)$/.test(s)) return 'SPI MISO';
  if (s === 'SPI SCK' || s === 'SCK' || s === 'SCLK' || /^SPI\d*_?S?CK$/.test(s)) return 'SPI SCK';
  if (s === 'SPI CS' || s === 'CS' || s === 'SS' || s === 'CSN' || s === 'NSS' || /^SPI\d*_?(?:CS|SS|CSN|NSS)$/.test(s)) return 'SPI CS';
  if (s === 'UART TX' || s === 'TX' || s === 'TXD' || /^UART\d*_?TX$/.test(s) || /^TX\d+$/.test(s)) return 'UART TX';
  if (s === 'UART RX' || s === 'RX' || s === 'RXD' || /^UART\d*_?RX$/.test(s) || /^RX\d+$/.test(s)) return 'UART RX';
  if (s === 'ADC' || s === 'ANALOG' || s === 'ANALOG_ONLY' || /^ADC\d*$/.test(s) || /^AIN\d*$/.test(s)) return 'ADC';
  if (s === 'PWM' || /^PWM(?:[_\d]|$)/.test(s)) return 'PWM';
  if (s === 'POWER' || s === 'PWR') return 'POWER';
  if (s === 'GPIO' || s === 'IO' || s === 'DIO') return 'GPIO';
  return s;
}

/**
 * Resolve the primary peripheral role and full alternate role list for an MCU pin.
 *
 * @param {string} partKind
 * @param {string} pinName
 * @param {string[] | null | undefined} [sidecarFunctions]
 * @param {string | null | undefined} [activeRole]
 * @returns {{ role: string, alternates: string[] }}
 */
export function inferPeripheralRole(partKind, pinName, sidecarFunctions, activeRole) {
  const pinStr = String(pinName || '');
  const pinUpper = pinStr.toUpperCase();

  if (POWER_PIN_RE.test(pinStr)) {
    return { role: 'POWER', alternates: [] };
  }

  const alternates = [];
  const seen = new Set();
  const addRole = (r) => {
    const norm = normalizePeripheralRole(r);
    if (!norm || norm === 'GPIO' || seen.has(norm)) return;
    seen.add(norm);
    alternates.push(norm);
  };

  // 1. Explicit active runtime role takes highest priority
  const explicit = normalizePeripheralRole(activeRole);
  if (explicit && explicit !== 'GPIO') addRole(explicit);

  // 2. Sidecar functions (audited metadata)
  const fns = Array.isArray(sidecarFunctions)
    ? sidecarFunctions
    : (getPinFunctionsForPart(partKind).find(f => f.name === pinStr || f.name.toUpperCase() === pinUpper)?.functions ?? null);
  if (Array.isArray(fns)) {
    for (const f of fns) addRole(f);
  }

  // 3. Built-in MCU pin alias table
  const table = MCU_PIN_ALIASES[partKind];
  if (table) {
    const entries = table[pinStr] || table[pinUpper];
    if (Array.isArray(entries)) {
      for (const e of entries) addRole(e);
    }
  }

  // 4. Pin name heuristic fallback (e.g. A0..A7, SDA, SCL, TX, RX)
  if (/^A\d+$/.test(pinUpper)) addRole('ADC');
  const fromName = normalizePeripheralRole(pinUpper);
  if (fromName && fromName !== 'GPIO' && fromName !== pinUpper) addRole(fromName);

  const rolePriority = (r) => {
    if (r.startsWith('I2C ') || r.startsWith('SPI ') || r.startsWith('UART ')) return 1;
    if (r === 'PWM') return 2;
    if (r === 'ADC') return 3;
    return 4;
  };
  const primaryFromAlts = alternates.length
    ? [...alternates].sort((a, b) => rolePriority(a) - rolePriority(b))[0]
    : null;
  const role = explicit || primaryFromAlts || 'GPIO';
  return { role, alternates };
}

/**
 * Normalize raw direction / mode metadata into IN | OUT | ANALOG | POWER | null.
 */
function normalizeDirection(pinState, isPower, isAnalogOnly) {
  if (isPower) return 'POWER';
  const raw = pinState?.direction ?? pinState?.dir ?? pinState?.mode ?? null;
  if (typeof raw === 'string') {
    const u = raw.trim().toUpperCase();
    if (u === 'ANALOG' || u === 'ADC' || u === 'ANALOG_IN') return 'ANALOG';
    if (u === 'OUT' || u === 'OUTPUT' || u === 'PUSH_PULL' || u === 'OPEN_DRAIN' || u === 'PWM' || u === 'DRIVE') return 'OUT';
    if (u === 'IN' || u === 'INPUT' || u === 'INPUT_PULLUP' || u === 'INPUT_PULLDOWN' || u === 'HIZ' || u === 'HI-Z' || u === 'FLOAT' || u === 'FLOATING') return 'IN';
    if (u === 'POWER') return 'POWER';
  }
  if (isAnalogOnly) return 'ANALOG';
  if (pinState && typeof pinState.output === 'boolean') return pinState.output ? 'OUT' : 'IN';
  if (pinState && typeof pinState.isOutput === 'boolean') return pinState.isOutput ? 'OUT' : 'IN';
  return null;
}

/**
 * Normalize PWM duty cycle to a 0..100 percentage, or null if inactive.
 */
function normalizePwmDuty(pinState) {
  if (!pinState || typeof pinState !== 'object') return null;
  const raw = pinState.pwmDuty ?? pinState.dutyCycle ?? pinState.duty ?? null;
  if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) return null;
  let val = Number(raw);
  // Treat (0, 1] as fractional duty unless pwmUnit === 'percent' or raw > 1
  if (val > 0 && val <= 1 && pinState.pwmUnit !== 'percent') {
    val *= 100;
  }
  val = Math.max(0, Math.min(100, val));
  return Math.round(val * 10) / 10;
}

/**
 * Compute logic state: HIGH | LOW | Hi-Z | ANALOG | null.
 */
function computeLogicState(pinState, direction, voltage, vcc) {
  if (direction === 'ANALOG') return 'ANALOG';
  if (pinState && typeof pinState === 'object') {
    if (pinState.hiZ === true || pinState.floating === true) return 'Hi-Z';
    const rawState = pinState.logicState ?? pinState.state ?? pinState.level;
    if (typeof rawState === 'string') {
      const u = rawState.trim().toUpperCase();
      if (u === 'HIGH' || u === '1' || u === 'H') return 'HIGH';
      if (u === 'LOW' || u === '0' || u === 'L') return 'LOW';
      if (u === 'HI-Z' || u === 'HIZ' || u === 'Z' || u === 'FLOAT' || u === 'FLOATING') return 'Hi-Z';
      if (u === 'ANALOG') return 'ANALOG';
    }
    if (typeof pinState.mode === 'string' && /^(?:hiz|hi-z|float|floating)$/i.test(pinState.mode.trim())) {
      return 'Hi-Z';
    }
    if (typeof pinState.high === 'boolean') {
      return pinState.high ? 'HIGH' : 'LOW';
    }
  }
  if (Number.isFinite(voltage)) {
    const rail = Number.isFinite(vcc) && vcc > 0 ? vcc : 5;
    if (voltage >= rail * 0.65) return 'HIGH';
    if (voltage <= rail * 0.3) return 'LOW';
    return 'Hi-Z';
  }
  return null;
}

/**
 * Read live pin state from a circuit / board instance if available.
 */
function readLivePinState(circuit, part, pin) {
  if (!circuit || !part) return null;
  const board = circuit.board;
  if (!board) return null;
  try {
    if (typeof board.getPinState === 'function') {
      const s = board.getPinState(pin) ?? board.getPinState(`${part.id}:${pin}`);
      if (s && typeof s === 'object') return s;
    }
    if (board.pinStates && typeof board.pinStates === 'object') {
      const s = board.pinStates[pin] ?? board.pinStates[String(pin).toUpperCase()];
      if (s && typeof s === 'object') return s;
    }
    if (typeof board.getDeviceState === 'function') {
      const dev = board.getDeviceState(part.id);
      if (dev?.pins && typeof dev.pins === 'object') {
        const s = dev.pins[pin] ?? dev.pins[String(pin).toUpperCase()];
        if (s && typeof s === 'object') return s;
      }
    }
  } catch { /* engine unavailable */ }
  return null;
}

/**
 * Read live node voltage for a part terminal from a circuit if available.
 */
function readLiveVoltage(circuit, part, pin) {
  if (!circuit || !part) return null;
  try {
    if (typeof circuit.nodeVoltage === 'function') {
      const v = circuit.nodeVoltage(part.id, pin);
      if (Number.isFinite(v)) return v;
    }
  } catch { /* engine unavailable */ }
  return null;
}

/**
 * Compute live HUD telemetry for a hovered MCU pin.
 *
 * @param {object} opts
 * @param {object} opts.part - Part object ({ id, kind, params, terminals })
 * @param {string} opts.pin - Terminal / pin name
 * @param {object} [opts.circuit] - Optional Circuit instance for live readings
 * @param {object} [opts.pinState] - Optional explicit pin state override (for testing/inspector)
 * @param {number | null} [opts.voltage] - Optional explicit voltage reading in Volts
 * @param {number} [opts.vcc] - Supply rail voltage (defaults to circuit.vcc or 5)
 * @param {string[] | null} [opts.sidecarFunctions] - Optional override for sidecar pin functions
 * @returns {object}
 */
export function computePinHudTelemetry({
  part,
  pin,
  circuit = null,
  pinState = null,
  voltage = undefined,
  vcc = undefined,
  sidecarFunctions = undefined,
} = {}) {
  const partKind = part?.kind || '';
  const partId = part?.id || '';
  const pinName = String(pin || '');
  const rail = Number.isFinite(vcc) ? vcc : (Number.isFinite(circuit?.vcc) ? circuit.vcc : 5);

  const liveState = pinState ?? readLivePinState(circuit, part, pinName);
  const resolvedVoltage = voltage !== undefined
    ? (Number.isFinite(voltage) ? voltage : null)
    : (Number.isFinite(liveState?.voltage) ? liveState.voltage : readLiveVoltage(circuit, part, pinName));

  const activeRole = liveState?.role ?? liveState?.peripheral ?? null;
  const { role, alternates } = inferPeripheralRole(partKind, pinName, sidecarFunctions, activeRole);
  const isPower = role === 'POWER';
  const fns = Array.isArray(sidecarFunctions)
    ? sidecarFunctions
    : (getPinFunctionsForPart(partKind).find(f => f.name === pinName)?.functions ?? null);
  const isAnalogOnly = Array.isArray(fns) && fns.includes('analog_only');

  const direction = normalizeDirection(liveState, isPower, isAnalogOnly);
  const pwmDuty = normalizePwmDuty(liveState);
  const logicState = computeLogicState(liveState, direction, resolvedVoltage, rail);

  // If PWM is actively running and role wasn't explicitly overridden, surface PWM
  const effectiveRole = (pwmDuty !== null && !activeRole && role === 'GPIO') ? 'PWM' : role;

  return {
    partId,
    partKind,
    pin: pinName,
    voltage: resolvedVoltage,
    logicState,
    direction,
    pwmDuty,
    role: effectiveRole,
    alternates,
  };
}

/**
 * Format a numeric voltage for EN or DE display.
 * @param {number | null} voltage
 * @param {boolean} de
 * @returns {string}
 */
export function formatPinVoltage(voltage, de = false) {
  if (!Number.isFinite(voltage)) return '—';
  const text = `${voltage.toFixed(2)} V`;
  return de ? text.replace('.', ',') : text;
}

/**
 * Format a PWM duty percentage for EN or DE display.
 * @param {number | null} duty
 * @param {boolean} de
 * @returns {string}
 */
export function formatPwmDuty(duty, de = false) {
  if (!Number.isFinite(duty)) return '—';
  const num = Number.isInteger(duty) ? String(duty) : duty.toFixed(1);
  return de ? `${num.replace('.', ',')} %` : `${num}%`;
}

/**
 * Format computed pin HUD telemetry into localized EN/DE rows and summary lines.
 *
 * @param {object | null | undefined} telemetry - output of computePinHudTelemetry
 * @param {string} [lang='en'] - 'en' | 'de'
 * @returns {{ title: string, rows: Array<{ key: string, label: string, value: string }>, lines: string[] }}
 */
export function formatPinHudLines(telemetry, lang = 'en') {
  const de = /^de/i.test(String(lang || ''));
  const labels = de ? PIN_HUD_LABELS.de : PIN_HUD_LABELS.en;
  if (!telemetry || !telemetry.pin) {
    return { title: '', rows: [], lines: [] };
  }

  const title = telemetry.partId ? `${telemetry.partId} · ${telemetry.pin}` : telemetry.pin;
  const rows = [];

  rows.push({
    key: 'voltage',
    label: labels.voltage,
    value: formatPinVoltage(telemetry.voltage, de),
  });

  rows.push({
    key: 'state',
    label: labels.state,
    value: telemetry.logicState ? (labels.states[telemetry.logicState] || telemetry.logicState) : labels.unavailable,
  });

  rows.push({
    key: 'direction',
    label: labels.direction,
    value: telemetry.direction ? (labels.directions[telemetry.direction] || telemetry.direction) : labels.unavailable,
  });

  if (telemetry.pwmDuty !== null && telemetry.pwmDuty !== undefined) {
    rows.push({
      key: 'pwm',
      label: labels.pwm,
      value: formatPwmDuty(telemetry.pwmDuty, de),
    });
  }

  rows.push({
    key: 'role',
    label: labels.role,
    value: telemetry.role || 'GPIO',
  });

  const extraAlts = (telemetry.alternates || []).filter(a => a !== telemetry.role);
  if (extraAlts.length > 0) {
    rows.push({
      key: 'alternates',
      label: labels.alternates,
      value: extraAlts.join(' · '),
    });
  }

  const lines = [title, ...rows.map(r => `${r.label}: ${r.value}`)];
  return { title, rows, lines };
}
