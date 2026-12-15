/**
 * BOM (Bill of Materials) export — parts list with values.
 *
 * Reads from the circuit model's parts array. Groups identical parts
 * (same kind + params) and counts them. Output is plain data; the UI
 * renders it as a table or exports as CSV/text.
 *
 * @module
 */

import { formatSi } from './si.js';
import { CARRIERS, carrierForPart } from './carriers.js';
import { physicalPackageBindingsForPart } from './physical-package-bindings.js';

/**
 * @typedef {object} BomLine
 * @property {string} kind — part kind slug
 * @property {string} label — human-readable description
 * @property {number} qty — count of identical parts
 * @property {string[]} ids — part ids
 * @property {Record<string, *>} params — shared parameters
 * @property {string} [orderCode] — exact reviewed user-selected SKU
 */

const PARAM_LABELS = {
  ohms: { unit: 'Ω', format: formatSi },
  farads: { unit: 'F', format: formatSi },
  henrys: { unit: 'H', format: formatSi },
  vf: { unit: 'V', format: v => `${v}` },
  vz: { unit: 'V', format: v => `${v}` },
  beta: { unit: '', format: v => `β=${v}` },
  vbe: { unit: 'V', format: v => `${v}` },
  vth: { unit: 'V', format: v => `${v}` },
  color: { unit: '', format: v => v },
};

export const KIND_LABELS = {
  // Logic and computer ladder parts. Without these a shopping list reads
  // "74hc283" — the slug, not the thing you buy — so a learner cannot
  // order the board they just simulated.
  '74hc138': '74HC138 3-to-8 Decoder',
  dip_switch_spst: '4-way DIP Switch (SPST)',
  seven_segment: '7-Segment Display',
  '74hc244': '74HC244 Octal Tri-State Buffer',
  '74hc283': '74HC283 4-bit Adder',
  '74ls161': '74LS161 4-bit Counter',
  '74ls173': '74LS173 4-bit Register',
  '74ls189': '74LS189 16x4 RAM',
  cd4511: 'CD4511 BCD-to-7-Segment Decoder',
  decade_counter: 'CD4017 Decade Counter',
  vcc: 'VCC Supply',
  gnd: 'Ground',
  resistor: 'Resistor',
  capacitor: 'Capacitor',
  inductor: 'Inductor',
  diode: 'Diode',
  zener: 'Zener Diode',
  led: 'LED',
  rgb_led: 'RGB LED',
  potentiometer: 'Potentiometer',
  button: 'Push Button',
  switch: 'Toggle Switch',
  buzzer: 'Buzzer',
  npn: 'NPN Transistor',
  pnp: 'PNP Transistor',
  nmos: 'N-MOSFET',
  pmos: 'P-MOSFET',
  opamp: 'Op-Amp',
  lm741: 'LM741 Operational Amplifier',
  lt1001: 'LT1001 Precision Operational Amplifier',
  lt1006: 'LT1006 Precision Single-Supply Operational Amplifier',
  lt1007: 'LT1007 Low-Noise Precision Operational Amplifier',
  lt1007_channel: 'LT1007 Functional Channel (Package Unspecified)',
  ad711: 'AD711 Precision JFET-Input Operational Amplifier',
  ad711_channel: 'AD711 Functional Channel (Package Unspecified)',
  lt1014: 'LT1014 Quad Precision Operational Amplifier',
  lt1014_channel: 'LT1014 Functional Channel (Package Unspecified)',
  adtl082: 'ADTL082 Dual JFET-Input Operational Amplifier',
  adtl082_channel: 'ADTL082 Functional Channel (Package Unspecified)',
  lt1678: 'LT1678 Dual Low-Noise Precision Operational Amplifier',
  lt1678_channel: 'LT1678 Functional Channel (Package Unspecified)',
  ad8541: 'AD8541 Rail-to-Rail Operational Amplifier',
  ad8541_channel: 'AD8541 Functional Channel (Package Unspecified)',
  ad8602: 'AD8602 Dual Rail-to-Rail Operational Amplifier',
  ad8602_channel: 'AD8602 Functional Channel (Package Unspecified)',
  ada4522_1: 'ADA4522-1 Zero-Drift Precision Operational Amplifier',
  ada4522_1_channel: 'ADA4522-1 Functional Channel (Package Unspecified)',
  op747: 'OP747 Quad Precision Operational Amplifier',
  op747_channel: 'OP747 Functional Channel (Package Unspecified)',
  op07: 'OP07 Precision Operational Amplifier',
  op27: 'OP27 Low-Noise Precision Operational Amplifier',
  adp151: 'ADP151 200mA Ultralow-Noise LDO',
  adp7118: 'ADP7118 200mA Low-Noise LDO',
  lt1763: 'LT1763 500mA Low-Noise LDO',
  // Named for what they are rather than for a package, because neither is
  // orderable: a BOM row for one is a modelling element, not a purchase.
  vcvs: 'Voltage-Controlled Voltage Source',
  vccs: 'Voltage-Controlled Current Source',
  '555': '555 Timer',
  relay: 'Relay',
  servo: 'Micro Servo',
  dc_motor: 'DC Motor',
  ldr: 'Photoresistor (LDR)',
  ntc: 'NTC Thermistor',
  seven_segment: '7-Segment Display',
  char_lcd: 'LCD 16×2',
  led_matrix: 'LED Matrix 8×8',
  shift_register: '74HC595',
  ir_receiver: 'IR Receiver',
  temp_sensor: 'Temperature Sensor',
  eeprom: 'EEPROM',
  meter: 'Multimeter',
  mcu: 'MCU (STC12)',
  attiny88_qfn32: 'ATtiny88 QFN-32',
  // Part-matrix burn-down: palette parts without BOM labels
  vsource: 'DC Supply',
  neopixel: 'NeoPixel (WS2812B)',
  tip120: 'TIP120 Darlington',
  relay_dpdt: 'Relay DPDT',
  slide_switch: 'Slide Switch',
  dip_switch: 'DIP Switch',
  photodiode: 'Photodiode',
  solar_cell: 'Solar Cell',
  light_bulb: 'Light Bulb',
  gearmotor: 'Gearmotor',
  vibration_motor: 'Vibration Motor',
  l293d: 'L293D H-Bridge',
  header: 'Pin Header',
  usb_a: 'USB-A Connector',
  ir_remote: 'IR Remote',
  pir_sensor: 'PIR Motion Sensor',
  ultrasonic: 'Ultrasonic (HC-SR04)',
  soil_moisture: 'Soil Moisture Sensor',
  water_level_probe: 'Water Level Probe',
  mfrc522: 'MFRC522 RFID Reader',
  gas_sensor: 'Gas Sensor (MQ)',
  tilt_sensor: 'Tilt Sensor',
  dht22: 'DHT22 Temp/Humidity',
  tmp36: 'TMP36 Temperature',
  ky002: 'KY-002 Vibration',
  char_lcd_i2c: 'LCD I²C',
  clock_display: 'Clock Display (TM1637)',
  ssd1306: 'OLED 128×64 (SSD1306)',
  seven_seg_3: '3-Digit 7-Segment',
  seven_seg_4: '4-Digit 7-Segment',
  matrix8x8: 'LED Matrix 8×8',
  matrix16x8: 'LED Matrix 16×8',
  matrix9x9: 'LED Matrix 9×9',
  max7219: 'MAX7219 LED Driver',
  led_cube: 'LED Cube 4³',
  keypad: '4×4 Keypad',
  '74hc00': '74HC00 Quad NAND',
  '74hc02': '74HC02 Quad NOR',
  '74hc04': '74HC04 Hex NOT',
  '74hc08': '74HC08 Quad AND',
  '74hc32': '74HC32 Quad OR',
  '74hc86': '74HC86 Quad XOR',
  cd4093: 'CD4093 Quad NAND',
  at24c64: '24C64 EEPROM',
  pcf8574: 'PCF8574 I/O Expander',
  mcp4725: 'MCP4725 DAC',
  at89c2051: 'AT89C2051',
  attiny2313: 'ATtiny2313',
  attiny13: 'ATtiny13',
  arduino_uno: 'Arduino Uno',
  arduino_nano: 'Arduino Nano',
  pi_pico: 'Raspberry Pi Pico',
  pybadge: 'Adafruit PyBadge',
  esp32_4848s040: 'GUITION ESP32-4848S040',
  calliopemini: 'Calliope mini',
  circuit_playground_express: 'Adafruit Circuit Playground Express',
};

function paramKey(params) {
  return Object.entries(params || {})
    .filter(([k]) => k !== 'pins') // MCU pins vary, don't group by them
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join(',');
}

function describeParams(params) {
  if (!params || Object.keys(params).length === 0) return '';
  return Object.entries(params)
    .filter(([k]) => k !== 'pins')
    .map(([k, v]) => {
      const info = PARAM_LABELS[k];
      if (info) return `${info.format(v)}${info.unit}`;
      return `${k}=${v}`;
    })
    .join(', ');
}

/**
 * Generate a bill of materials from a circuit's parts.
 * @param {Array<{id: string, kind: string, params: Record<string,*>}>} parts
 * @returns {BomLine[]}
 */
export function generateBom(parts) {
  // Filter out UI-only and infrastructure parts
  const exclude = new Set(['vcc', 'gnd', 'meter', 'breadboard']);
  const eligible = parts.filter(p => !exclude.has(p.kind));

  // Group by kind + params + source package authority. An imported LTspice
  // symbol proves an electrical model, not a purchasable package, and must not
  // merge into a palette-created DIP/SOIC row that does carry that authority.
  const groups = new Map();
  for (const p of eligible) {
    const sourcePackage = p.sourcePackage === 'unspecified' ? 'unspecified' : null;
    const binding = physicalPackageBindingsForPart(p)
      .find(option => option.id === p.physicalBinding?.id) || null;
    const orderCode = binding?.orderCode || null;
    const key = `${p.kind}|${paramKey(p.params)}|${sourcePackage || ''}|${orderCode || ''}`;
    if (!groups.has(key)) {
      groups.set(key, { kind: p.kind, params: { ...p.params }, sourcePackage, orderCode, ids: [] });
    }
    groups.get(key).ids.push(p.id);
    const carrier = carrierForPart(p);
    if (carrier) {
      const carrierKey = `carrier|${p.carrier}`;
      if (!groups.has(carrierKey)) {
        groups.set(carrierKey, {
          kind: p.carrier,
          label: CARRIERS[p.carrier].label,
          params: {},
          sourcePackage: null,
          carrier: {
            id: p.carrier,
            inputPackage: CARRIERS[p.carrier].package,
            inputPitchMm: CARRIERS[p.carrier].inputPitchMm,
            headerPitchMm: CARRIERS[p.carrier].headerPitchMm,
            layout: CARRIERS[p.carrier].layout,
            sourcing: CARRIERS[p.carrier].sourcing,
          },
          assemblyKinds: [],
          ids: [],
        });
      }
      const carrierGroup = groups.get(carrierKey);
      carrierGroup.ids.push(`${p.id}:carrier`);
      if (!carrierGroup.assemblyKinds.includes(p.kind)) carrierGroup.assemblyKinds.push(p.kind);
    }
  }

  return [...groups.values()].map(g => ({
    kind: g.kind,
    label: g.label || `${KIND_LABELS[g.kind] || g.kind}${g.orderCode ? ` [${g.orderCode}]` : ''}${g.sourcePackage === 'unspecified'
      ? ' (package unspecified by source)' : ''}${describeParams(g.params) ? ' ' + describeParams(g.params) : ''}`,
    qty: g.ids.length,
    ids: g.ids,
    params: g.params,
    ...(g.orderCode ? { orderCode: g.orderCode } : {}),
    ...(g.sourcePackage ? { sourcePackage: g.sourcePackage } : {}),
    ...(g.carrier ? { carrier: g.carrier, assemblyKinds: [...g.assemblyKinds].sort() } : {}),
  })).sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label));
}

/**
 * Export BOM as CSV text.
 * @param {BomLine[]} bom
 * @returns {string}
 */
export function bomToCsv(bom) {
  const cell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const lines = ['Qty,Part,Value,Input package,Input pitch (mm),Header pitch (mm),Sourcing,Order code'];
  for (const line of bom) {
    lines.push([
      line.qty, line.label, describeParams(line.params), line.carrier?.inputPackage,
      line.carrier?.inputPitchMm, line.carrier?.headerPitchMm, line.carrier?.sourcing,
      line.orderCode,
    ].map(cell).join(','));
  }
  return lines.join('\n');
}
