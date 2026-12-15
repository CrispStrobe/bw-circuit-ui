/**
 * Seated inference — the code prefills a REAL breadboard build.
 *
 * The MCU chip SEATS on the breadboard straddling the gutter (rows e/f),
 * each declared pin's part is seated in the same column strip so they
 * connect through the breadboard's internal conductors — no tap wires
 * from a floating chip. This is the Ben-Eater-photo look.
 *
 * Per declared pin (parts advance right of the MCU):
 *   OUTPUT ACTIVE LOW: rail + → resistor → LED → pin's column
 *     (the sink wiring this chip's 20 mA / 230 µA asymmetry forces)
 *   OUTPUT (active high): pin column → resistor → LED → rail −
 *   ANALOG: potentiometer seated, wiper column jumpered to pin column
 *   INPUT: button straddling the gutter, one side to the pin's column
 *
 * Pure builder over the Circuit API — every connection lands through the
 * same seat/tap/jumper paths a hand-built board uses.
 *
 * @module
 */

import { FOOTPRINTS, computeLeadMap, straddleRefRow } from './footprints.js';
import { wirableKind } from './declared-part-kind.js';
import { ESP32_S040_GPIO, isEsp32S040Device } from './esp32-s040-face.js';
import { atmegaDip28 } from './atmega328p-dip.js';
import { breadboardFootprintForPart } from './carriers.js';

/**
 * The MakeCode boards: device id → the board part a program for it seats.
 *
 * Each is a board part whose pads are its sidecar's terminals (bw-board
 * registers each kind as a 3.3 V board model under the same names), so a
 * program's pin maps to a pad by name — `P0` → `p0` on the micro:bit and
 * Calliope mini, `A1` → `a1` on the Circuit Playground Express, MakeCode's own
 * DigitalPin / CPlayPinName spellings. There is no second naming here.
 *
 * Unlike the Arduino-style boards these are not fed from a bench battery: the
 * board is powered over its own USB/battery connector, and its supply pad
 * (`power`) FEEDS the breadboard rails — the way a learner wires one.
 */
const MAKECODE_BOARDS = {
  microbit: { kind: 'microbit', label: 'micro:bit', power: '3v' },
  calliopemini: { kind: 'calliopemini', label: 'Calliope mini', power: '3v' },
  circuit_playground_express: { kind: 'circuit_playground_express', label: 'Circuit Playground Express', power: '3v3' },
};
// The ids the same boards arrive under: MakeCode's target name for the CPX
// (`adafruit`, what Lite's MakeCode pane calls it) and the common short form.
const MAKECODE_DEVICE_ALIASES = { cpx: 'circuit_playground_express', adafruit: 'circuit_playground_express' };

/** The device id normalised (`-` → `_`) and resolved to its MakeCode board, or null. */
export function makeCodeBoardFor(device) {
  const id = String(device || '').trim().toLowerCase().replace(/-/g, '_');
  return MAKECODE_BOARDS[MAKECODE_DEVICE_ALIASES[id] || id] || null;
}

/** `P0`, `DigitalPin.P0`, `AnalogPin.P1`, `CPlayPinName.A1` → the pad name. */
const makeCodePad = pin => String(pin.where || pin.pin || pin.name || '')
  .trim().toLowerCase().replace(/^(digitalpin|analogpin|cplaypinname)\./, '');

/**
 * Build the seated circuit for a project's declarations into `circuit`.
 *
 * @param {import('./circuit.js').Circuit} circuit - an EMPTY circuit
 * @param {{device?: string, pins?: Array<object>}} stc
 * @returns {{notes: string[]}}
 */
export function buildSeatedFromDeclarations(circuit, stc, opts = {}) {
  const notes = [];
  const realism = opts.realism ?? 'bench';
  const pins = (stc.pins || []).slice(0, 8);
  if ((stc.pins || []).length > 8) {
    notes.push(`Showing the first 8 of ${stc.pins.length} declared pins — the board is full.`);
  }

  // Device-specific board support
  const device = String(stc.device || '').toLowerCase();
  const bareAvr = Boolean(atmegaDip28(device));
  const esp8266 = device === 'esp8266';
  const makeCode = makeCodeBoardFor(device);
  const isS040 = isEsp32S040Device(device);
  const controllerKind = makeCode ? makeCode.kind
    : isS040 ? 'esp32_4848s040'
    : device === 'arduino-uno' ? 'arduino_uno'
    : device === 'arduino-nano' ? 'arduino_nano'
      : device === 'pico' ? 'pi_pico'
        : device === 'pybadge' ? 'pybadge'
        : device === 'stm32f030' ? 'stm32f030' : 'mcu';
  const isBoard = controllerKind !== 'mcu';
  // A bare chip with fixed terminals (stm32f030) names pins like a board
  // (lowercase `where`) but powers like a chip (vcc/gnd pads, no rail).
  const isBareChip = controllerKind === 'stm32f030';
  const controllerPin = pin => makeCode ? makeCodePad(pin)
    : isBoard || bareAvr || esp8266 ? String(pin.where || pin.pin || pin.name || '').toLowerCase()
    : `P${pin.port}.${pin.bit}`;
  const powerPin = makeCode ? makeCode.power
    : controllerKind === 'pi_pico' ? 'vbus' : controllerKind === 'pybadge' ? '3v3' :
      isBareChip || bareAvr ? 'vcc' : isBoard ? '5v' : 'VCC';
  const groundPin = isBoard || bareAvr ? 'gnd' : 'GND';
  const benchVolts = controllerKind === 'stm32f030' || isS040 || esp8266 || makeCode ? 3.3 : 5;
  // The sources and the GPIO driver share the inferred bench's voltage.
  circuit.vcc = benchVolts;

  if (isS040 && pins.length === 0) {
    circuit.addPart(controllerKind, {}, 470, 240);
    notes.push('ESP32-4848S040: front display and rear H1 connector. The display is pending until supported firmware and an emulator are bound to this board.');
    return { notes };
  }

  // ── Place and seat the breadboard + controller ───────────────────
  const bb = circuit.addPart('breadboard', {}, 470, 330);
  // The designer's own rule picks the package (DIP-28 for a bare AVR, none
  // for the ESP8266 module), so the inferred seat is one a load honours.
  const fp = breadboardFootprintForPart({ kind: controllerKind, params: { device } }, FOOTPRINTS);
  const canSeat = fp && fp.straddlesGutter;

  const mcu = circuit.addPart(controllerKind,
    isBoard ? {} : { pins: pins.map(p => controllerPin(p)), device: stc.device || '' },
    canSeat ? 470 : 470, canSeat ? 330 : 40);

  // Seat the MCU on the breadboard if it has a straddling footprint —
  // at the row its physical span demands (DIP e, Nano b, Pico a).
  if (canSeat) {
    try {
      circuit.seatPart(mcu.id, bb.id, computeLeadMap(fp, `${straddleRefRow(fp)}1`));
    } catch {
      // Seating failed — fall back to floating position
      mcu.x = 470; mcu.y = 40;
    }
  }

  const seated = !!(mcu.seat);

  // ── Power: battery → rails → MCU ────────────────────────────────
  // The F030 is a 3.3 V part — a 5 V bench rail would exceed abs-max.
  // A MakeCode board brings its own supply: its 3V pad feeds the rails, so
  // there is no battery to add (5 V into that pad would be the wrong way round).
  if (!makeCode) {
    const bat = circuit.addPart('vsource', { variant: '9v', volts: benchVolts }, 120, 150);
    circuit.addTapWire(bat.id, 'pos', bb.id, 't+2', '#e74c3c');
    circuit.addTapWire(bat.id, 'neg', bb.id, 't-2', '#2c3e50');
  }

  // The pads a MakeCode board actually has (its sidecar's, as bw-board knows
  // them). A declared pin that names none of them is refused by name below.
  const boardPads = isS040 ? new Set(ESP32_S040_GPIO) : makeCode ? new Set(mcu.terminals || []) : null;

  if (isS040) {
    // H1 has a 5 V board input but no 3V3 output. The external signal rail
    // above is a separate 3.3 V supply, sharing ground, never the 5 V input.
    const supply = circuit.addPart('vsource', { variant: 'bench', volts: 5 }, 760, 80);
    circuit.addWire(supply.id, 'pos', mcu.id, '5v', '#e74c3c');
    circuit.addTapWire(supply.id, 'neg', bb.id, 't-1', '#2c3e50');
    circuit.addTapWire(mcu.id, 'gnd', bb.id, 't-5', '#2c3e50');
    try { circuit.addHoleWire(bb.id, 't+3', 'b+3', '#e74c3c'); } catch { /* occupied */ }
    try { circuit.addHoleWire(bb.id, 't-3', 'b-3', '#2c3e50'); } catch { /* occupied */ }
  } else if (makeCode) {
    circuit.addTapWire(mcu.id, powerPin, bb.id, 't+1', '#e74c3c');
    circuit.addTapWire(mcu.id, groundPin, bb.id, 't-1', '#2c3e50');
    // Both halves of the breadboard get the board's supply (a button returns
    // to the bottom rail).
    try { circuit.addHoleWire(bb.id, 't+3', 'b+3', '#e74c3c'); } catch { /* occupied */ }
    try { circuit.addHoleWire(bb.id, 't-3', 'b-3', '#2c3e50'); } catch { /* occupied */ }
  } else if (seated) {
    // MCU power pins are in the breadboard strips — jumper from their
    // columns to the power rails.
    const leadMap = mcu.seat.leadMap;
    const supplies = bareAvr ? [['vcc', '+'], ['avcc', '+'], ['gnd', '-'], ['gnd2', '-']] :
      [[powerPin, '+'], [groundPin, '-']];
    for (const [terminal, polarity] of supplies) {
      const hole = leadMap[terminal];
      if (!hole) continue;
      const row = hole[0];
      const col = Number(hole.slice(1));
      const freeRow = row <= 'e' ? 'a' : 'g';
      const rail = row <= 'e' ? 't' : 'b';
      circuit.addHoleWire(bb.id, `${freeRow}${col}`, `${rail}${polarity}${col}`,
        polarity === '+' ? '#e74c3c' : '#2c3e50');
    }
    // Cross-rail jumpers so both halves have power.
    // Use columns away from the VCC/GND jumpers to avoid occupancy conflicts.
    try { circuit.addHoleWire(bb.id, 't+3', 'b+3', '#e74c3c'); } catch { /* occupied */ }
    try { circuit.addHoleWire(bb.id, 't-3', 'b-3', '#2c3e50'); } catch { /* occupied */ }
  } else {
    // Floating chip — tap wires from the chip to the rails
    circuit.addTapWire(mcu.id, powerPin, bb.id, 't+1', '#e74c3c');
    circuit.addTapWire(mcu.id, groundPin, bb.id, 't-1', '#2c3e50');
  }

  notes.push(isS040
    ? 'ESP32-4848S040: rear H1 remains floating; a 5 V supply powers the board and a separate 3.3 V supply powers the signal rails, with shared ground. Check optional relay/audio assembly on GPIO40/2/1.'
    : esp8266
    ? 'ESP8266 GPIO interface: a 3.3 V supply powers the signal rails. The LED and resistor are seated on the breadboard.'
    : makeCode
    ? `${makeCode.label}: the board powers the breadboard — its ${powerPin.toUpperCase()} pad (3.3 V) to the + rails, GND to the − rails.`
    : seated
    ? `${stc.device || 'MCU'}: seated on the breadboard. Power from the rails through column jumpers.`
    : (isBoard
      ? `${stc.device}: ${powerPin.toUpperCase()} and GND feed the controller from the rails.`
      : 'VCC (pin 40) and GND (pin 20) feed the chip from the rails.'));

  // Decoupling caps: the bench realism every real build needs. Skipped
  // when the MCU is seated — the 40-column net expansion triggers the
  // cap-companion solver bug (documented in spec-updates/cap-companion-setpin.md).
  // The caps are a teaching aid, not electrically required.
  if (realism === 'bench' && !seated && !makeCode) {
    const c100n = circuit.addPart('capacitor', { farads: 100e-9 }, 250, 90);
    circuit.addTapWire(c100n.id, 'a', bb.id, 't+4', '#e74c3c');
    circuit.addTapWire(c100n.id, 'b', bb.id, 't-4', '#2c3e50');
    const c10u = circuit.addPart('capacitor', { farads: 10e-6 }, 120, 250);
    circuit.addTapWire(c10u.id, 'a', bb.id, 't+3', '#e74c3c');
    circuit.addTapWire(c10u.id, 'b', bb.id, 't-3', '#2c3e50');
    notes.push('100 nF beside the chip + 10 µF at the battery decouple the rails.');
  }

  // ── Per-pin wiring ───────────────────────────────────────────────
  // Parts go to the RIGHT of the MCU (col 22+), outside the DIP body.
  let col = seated ? 22 : 5;
  for (const pin of pins) {
    const pinName = controllerPin(pin);
    const dir = String(pin.direction || 'output').toLowerCase();
    const activeLow = !!pin.activeLow;

    if (boardPads && !boardPads.has(pinName)) {
      const pads = [...boardPads].filter(t => t !== powerPin && !/^(gnd|3v|vout)/.test(t));
      notes.push(isS040
        ? `${pin.name}: ${pin.where || pin.pin || pinName} is not an accessible signal pad of ESP32-4848S040 H1 (${pads.join(', ')}) — not wired.`
        : `${pin.name}: ${pin.where || pin.pin || pinName} is not a pad of the ${makeCode.label} (${pads.join(', ')}) — not wired.`);
      continue;
    }
    if (isS040 && dir === 'analog' && !['gpio1', 'gpio2'].includes(pinName)) {
      notes.push(`${pin.name}: ${pinName} has no ADC input on H1; use GPIO1 or GPIO2 — not wired.`);
      continue;
    }

    // For a seated MCU, find which hole the pin occupies and run a
    // jumper from its column strip to the part's column.
    const pinHole = seated ? mcu.seat.leadMap[pinName] : null;
    const pinCol = pinHole ? parseInt(pinHole.slice(1)) : null;
    const pinRow = pinHole ? pinHole[0] : null;
    // Free row in the same strip block as the pin
    const pinFreeRow = pinRow && pinRow <= 'e' ? 'a' : 'g';

    // WHAT THE AUTHOR CALLED IT, WHERE THAT NAMES A PART THIS PATH CAN WIRE.
    // `PIN ldr = P1.3 ANALOG` used to become a potentiometer, because only the
    // direction was consulted and the name was a label. A name that asserts
    // nothing — `sensor`, `heater`, `btn` — still falls through to the
    // direction rules below, unchanged.
    const asserted = wirableKind(pin.name, Object.keys(FOOTPRINTS),
      dir === 'analog' ? 'analog' : 'output');

    if (dir === 'analog' && asserted) {
      // A two-terminal resistive sensor takes the same divider the
      // potentiometer took, with a fixed resistor as the lower leg: sensor from
      // the + rail to the junction, resistor from the junction to −, and the
      // pin reads the junction. Same seven columns, same jumper.
      const sensor = circuit.addPart(asserted, {}, 0, 0, pin.name);
      const lower = circuit.addPart('resistor', { ohms: 10000 }, 0, 0);
      circuit.seatPart(sensor.id, bb.id, computeLeadMap(FOOTPRINTS[asserted], `a${col}`));
      circuit.seatPart(lower.id, bb.id, computeLeadMap(FOOTPRINTS.resistor, `a${col + 2}`));
      circuit.addHoleWire(bb.id, `b${col}`, `t+${col}`, '#e74c3c');
      circuit.addHoleWire(bb.id, `b${col + 6}`, `t-${col + 6}`, '#2c3e50');
      if (seated && pinHole) {
        circuit.addHoleWire(bb.id, `${pinFreeRow}${pinCol}`, `b${col + 2}`, '#f1c40f');
      } else {
        circuit.addTapWire(mcu.id, pinName, bb.id, `b${col + 2}`, '#f1c40f');
      }
      notes.push(`${pin.name}: a ${asserted} above a 10k lower leg — the pin reads the junction between them, not a knob.`);
    } else if (dir === 'analog') {
      const pot = circuit.addPart('potentiometer', { ohms: 10000 }, 0, 0, pin.name);
      circuit.seatPart(pot.id, bb.id, computeLeadMap(FOOTPRINTS.potentiometer, `a${col}`));
      circuit.addHoleWire(bb.id, `b${col}`, `t+${col}`, '#e74c3c');
      circuit.addHoleWire(bb.id, `b${col + 4}`, `t-${col + 4}`, '#2c3e50');
      if (seated && pinHole) {
        // Jumper from pin's column to pot wiper column (use b-row, not a-row which has the pot lead)
        circuit.addHoleWire(bb.id, `${pinFreeRow}${pinCol}`, `b${col + 2}`, '#f1c40f');
      } else {
        circuit.addTapWire(mcu.id, pinName, bb.id, `b${col + 2}`, '#f1c40f');
      }
    } else if (dir === 'input' && makeCode) {
      // A MakeCode pin reads with no pull-up to rely on (the micro:bit and
      // Calliope DAL default to a pull-DOWN), so the button pulls the pad HIGH to
      // the board's own 3V rail and an explicit 10k holds it LOW when released.
      const btn = circuit.addPart('button', {}, 0, 0, pin.name);
      const pd = circuit.addPart('resistor', { ohms: 10000 }, 0, 0);
      circuit.seatPart(btn.id, bb.id, computeLeadMap(FOOTPRINTS.button, `e${col}`));
      circuit.seatPart(pd.id, bb.id, computeLeadMap(FOOTPRINTS.resistor, `c${col}`));
      circuit.addTapWire(mcu.id, pinName, bb.id, `d${col}`, '#f1c40f');
      circuit.addHoleWire(bb.id, `g${col}`, `b+${col}`, '#e74c3c');
      circuit.addHoleWire(bb.id, `b${col + 4}`, `t-${col + 4}`, '#2c3e50');
      notes.push(`${pin.name}: pressing pulls ${pinName.toUpperCase()} up to 3.3 V; the 10k pull-down holds it LOW when released.`);
    } else if (dir === 'input') {
      const btn = circuit.addPart('button', {}, 0, 0, pin.name);
      circuit.seatPart(btn.id, bb.id, computeLeadMap(FOOTPRINTS.button, `e${col}`));
      if (seated && pinHole) {
        circuit.addHoleWire(bb.id, `${pinFreeRow}${pinCol}`, `d${col}`, '#f1c40f');
      } else {
        circuit.addTapWire(mcu.id, pinName, bb.id, `d${col}`, '#f1c40f');
      }
      circuit.addHoleWire(bb.id, `g${col}`, `b-${col}`, '#2c3e50');
      if (isS040) {
        const pullUp = circuit.addPart('resistor', { ohms: 10000 }, 0, 0);
        circuit.seatPart(pullUp.id, bb.id, computeLeadMap(FOOTPRINTS.resistor, `c${col}`));
        circuit.addHoleWire(bb.id, `b${col + 4}`, `t+${col + 4}`, '#e74c3c');
        notes.push(`${pin.name}: an external 10k pull-up to 3.3 V holds ${pinName.toUpperCase()} HIGH; pressing pulls it LOW.`);
      } else {
        notes.push(`${pin.name}: the chip's internal pull-up holds the pin HIGH; pressing pulls it LOW.`);
      }
    } else if (asserted === 'buzzer') {
      // Driven straight off the pin. A piezo buzzer is not a diode and takes no
      // series resistor, so the LED branch's resistor would be wrong here — it
      // is the one output part this path can honestly draw from a name.
      const buz = circuit.addPart('buzzer', {}, 0, 0, pin.name);
      circuit.seatPart(buz.id, bb.id, computeLeadMap(FOOTPRINTS.buzzer, `a${col}`));
      if (activeLow) {
        circuit.addHoleWire(bb.id, `b${col}`, `t+${col}`, '#e74c3c');
        if (seated && pinHole) {
          circuit.addHoleWire(bb.id, `${pinFreeRow}${pinCol}`, `b${col + 2}`, '#f1c40f');
        } else {
          circuit.addTapWire(mcu.id, pinName, bb.id, `b${col + 2}`, '#f1c40f');
        }
        notes.push(`${pin.name}: wired active-low — the pin SINKS the buzzer current; writing 0 sounds it.`);
      } else {
        if (seated && pinHole) {
          circuit.addHoleWire(bb.id, `${pinFreeRow}${pinCol}`, `b${col}`, '#f1c40f');
        } else {
          circuit.addTapWire(mcu.id, pinName, bb.id, `b${col}`, '#f1c40f');
        }
        circuit.addHoleWire(bb.id, `b${col + 2}`, `t-${col + 2}`, '#2c3e50');
        notes.push(`${pin.name}: driven directly, no series resistor — a buzzer is not an LED.`);
      }
    } else if (activeLow) {
      const r = circuit.addPart('resistor', { ohms: 1000 }, 0, 0);
      const led = circuit.addPart('led', { color: 'red' }, 0, 0, pin.name);
      circuit.seatPart(r.id, bb.id, computeLeadMap(FOOTPRINTS.resistor, `b${col}`));
      circuit.seatPart(led.id, bb.id, computeLeadMap(FOOTPRINTS.led, `c${col + 4}`));
      circuit.addHoleWire(bb.id, `a${col}`, `t+${col}`, '#e74c3c');
      if (seated && pinHole) {
        circuit.addHoleWire(bb.id, `${pinFreeRow}${pinCol}`, `a${col + 5}`, '#f1c40f');
      } else {
        circuit.addTapWire(mcu.id, pinName, bb.id, `a${col + 5}`, '#f1c40f');
      }
      notes.push(makeCode || bareAvr || esp8266
        ? `${pin.name}: wired active-low from the ${benchVolts} V rail into ${pinName.toUpperCase()}; writing 0 lights it.`
        : `${pin.name}: wired active-low — the pin SINKS current (20 mA) far better than it sources (~230 µA); writing 0 lights it.`);
    } else {
      const r = circuit.addPart('resistor', { ohms: 1000 }, 0, 0);
      const led = circuit.addPart('led', { color: 'red' }, 0, 0, pin.name);
      circuit.seatPart(r.id, bb.id, computeLeadMap(FOOTPRINTS.resistor, `b${col}`));
      circuit.seatPart(led.id, bb.id, computeLeadMap(FOOTPRINTS.led, `c${col + 4}`));
      if (seated && pinHole) {
        circuit.addHoleWire(bb.id, `${pinFreeRow}${pinCol}`, `a${col}`, '#f1c40f');
      } else {
        circuit.addTapWire(mcu.id, pinName, bb.id, `a${col}`, '#f1c40f');
      }
      circuit.addHoleWire(bb.id, `a${col + 5}`, `t-${col + 5}`, '#2c3e50');
      notes.push(makeCode || bareAvr || esp8266
        ? `${pin.name}: ${pinName.toUpperCase()} drives the LED through 1k to the − rail; writing 1 lights it.`
        : `${pin.name}: wired active-high — a quasi pin sources only ~230 µA, so this LED will be DIM unless the pin is push-pull. That is the lesson.`);
    }
    col += 7;
  }

  return { notes };
}
