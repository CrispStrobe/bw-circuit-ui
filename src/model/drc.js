/**
 * Design-Rule Check — evaluate a circuit against real hardware limits.
 *
 * Every threshold comes from bw-board's pin-model.js or the part's datasheet
 * values, NEVER invented here. The checker explains and offers fixes; it never
 * blocks the user from building the wrong thing (that is how benches teach).
 *
 * Rules:
 *   1. Source-current violation (quasi-bidir pin can't source enough)
 *   2. Missing series resistor (LED direct to pin/supply)
 *   3. Missing flyback diode (inductive load without protection)
 *   4. Floating input (input pin with nothing driving it)
 *   5. Supply short (VCC→GND through negligible impedance)
 *   6. Polarity (polarised component wired backward)
 *   7. I2C pull-up (pcf8574/char_lcd_i2c/eeprom need pull-ups)
 *   8. Aggregate current (total chip current exceeds ~120 mA)
 *
 * @module
 */

import { getEngine } from '../engine.js';
import { flatWire, wireEndpoint } from './wire-endpoints.js';
import { ESP32_S040_TERMINALS } from './esp32-s040-face.js';

/**
 * Read current-rating data from the injected engine if available.
 * Falls back to conservative defaults if the host did not inject them.
 */
function getCurrentRatings() {
  try {
    const engine = getEngine();
    if (engine.getMaxCurrent && engine.PORT_LIMITS) {
      return { getMaxCurrent: engine.getMaxCurrent, PORT_LIMITS: engine.PORT_LIMITS };
    }
  } catch { /* engine not injected yet */ }
  // Fallback — conservative defaults from STC12 datasheet §4.1
  return {
    getMaxCurrent: () => null, // unknown = cannot sum
    PORT_LIMITS: {
      perPin: { sink: 0.020, source: 0.000230 },
      perPort: { sink: 0.080 },
      perChip: { sink: 0.120 },
    },
  };
}

/**
 * @typedef {object} DrcWarning
 * @property {'info' | 'warning' | 'danger'} severity
 * @property {string} rule — which rule triggered (source-current, missing-resistor, etc.)
 * @property {string} partId — the part the warning is about
 * @property {string} [pinId] — specific pin if applicable
 * @property {string} explanation — what is wrong and why, for a learner
 * @property {string} [fix] — suggested fix (e.g. "Add a transistor to switch it")
 * @property {string} [fixPart] — part kind that would fix it (for one-click add)
 */

// Thresholds are read at call time from the engine, not at import time,
// so the engine can be injected after this module loads.

/**
 * Floor for naming a part under "Largest consumers" in the aggregate-current
 * warning — INCLUSIVE. It was `> 0.005` and an `ir_receiver`, whose datasheet
 * rating is EXACTLY 5 mA, is the only kind in the whole 133-kind rating table
 * that sits on the boundary. A bench of 25 of them sums to 125 mA, trips the
 * 120 mA danger, and then named nobody: "Largest consumers: ." The part that
 * caused the warning was the one part the warning could not mention.
 */
export const CONSUMER_LIST_FLOOR_A = 0.005;

// Retro-bench bus extractors — optional. In lite these resolve against
// the sibling bw-board vendor tree; in standalone bw-circuit-ui they are
// absent and the extractor DRC rules simply do not run. Injected via
// setExtractors() rather than a static import so the same source works
// in both environments.
let _extract6502 = null;
let _extractZ80 = null;
export function setExtractors({ extract6502Machine, extractZ80Machine } = {}) {
    if (extract6502Machine) _extract6502 = extract6502Machine;
    if (extractZ80Machine) _extractZ80 = extractZ80Machine;
}

/**
 * Run all design-rule checks against a circuit.
 *
 * @param {object} circuit — the Circuit instance
 * @param {object} board — the Board instance (from circuit.board)
 * @returns {DrcWarning[]}
 */
export function runDrc(circuit, board) {
  const warnings = [];
  if (!board || !board.powered) return warnings;

  const { getMaxCurrent, PORT_LIMITS } = getCurrentRatings();
  const QUASI_SOURCE_CURRENT_A = PORT_LIMITS.perPin.source;
  const CHIP_CURRENT_LIMIT_A = PORT_LIMITS.perChip.sink;

  const parts = circuit.parts;
  const wires = circuit.wires;

  // Build net membership for quick lookup. The circuit's resolvedNets is the
  // union of drawn wires, breadboard strips and hole jumpers — the nets the
  // engine solves. The fallback below assigns each terminal the id of the
  // LAST wire or strip that mentions it, with no union: a part seated on a
  // breadboard and a diode wired to its leads landed on different ids, so
  // pc25-relay-isolator's own flyback diode was not seen across the coil.
  const terminalToNet = new Map();
  if (Array.isArray(circuit.resolvedNets)) {
    for (const net of circuit.resolvedNets) {
      for (const t of net.terminals) terminalToNet.set(`${t.part}:${t.terminal}`, net.id);
    }
  }
  if (!terminalToNet.size) {
    for (const w of wires) {
      for (const side of ['from', 'to']) {
        const e = wireEndpoint(w, side);
        if (e && e.part) terminalToNet.set(`${e.part}:${e.terminal}`, w.netId);
      }
    }
    // Also from breadboard nets if available
    for (const [boardId, bb] of circuit.breadboards?.entries() || []) {
      try {
        const { nets } = bb.deriveNets(boardId);
        for (const net of nets) {
          for (const t of net.terminals) {
            terminalToNet.set(`${t.part}:${t.terminal}`, net.id);
          }
        }
      } catch { /* incomplete board */ }
    }
  }

  const netMembers = new Map();
  for (const [key, netId] of terminalToNet) {
    if (!netMembers.has(netId)) netMembers.set(netId, []);
    const [part, terminal] = key.split(':');
    netMembers.get(netId).push({ part, terminal });
  }

  // Helper: find all parts on a net
  const partsOnNet = (netId) => netMembers.get(netId) || [];
  const partById = (id) => parts.find(p => p.id === id);
  const netOf = (partId, terminal) => terminalToNet.get(`${partId}:${terminal}`);

  // Electrical supply roles are terminal-specific. Treating only standalone
  // VCC/GND symbols as supplies missed the more dangerous and more common
  // mistakes: battery + to battery -, or an Arduino/Pico supply pin to GND.
  const supplyRole = (member) => {
    const part = partById(member.part);
    if (!part) return null;
    const term = String(member.terminal || '').toLowerCase();
    if (part.kind === 'vcc') return 'positive';
    if (part.kind === 'gnd') return 'ground';
    // Voltage-source terminals are RELATIVE, not absolute rail identities:
    // pos may be grounded to produce a negative rail; series sources join
    // one's neg to another's pos. Inspect each source separately below.
    if (part.kind === 'vsource') return null;
    if (/^(gnd\d*|agnd|swd_gnd|vss)$/.test(term)) return 'ground';
    if (/^(vcc|avcc|vdd|5v|3v3|vin|vbus|vsys)$/.test(term)) return 'positive';
    return null;
  };

  // ── Rule 0: 3.3 V board I/O voltage domain ────────────────────────
  // Boards whose I/O is 3.3 V only. The board's OWN 5 V rail pin is not a
  // signal pin and is deliberately not treated as one — VBUS on the Pico,
  // 5V on the Tang Nano. Both are legitimate power outputs; the damage comes
  // from 5 V arriving BACK on an I/O pin, which is what this rule catches.
  const THREE_VOLT_IO_BOARDS = [
    {
      kind: 'esp32_4848s040',
      ioPin: /^gpio\d+$/i,
      rule: 'esp32-s040-voltage',
      what: 'an ESP32-S3 GPIO at 3.3 V',
      damage: 'can damage the ESP32-S3',
      fix: 'Use a 3.3 V signal source or a level shifter. H1 5V powers the board regulator; it is not a GPIO supply or logic reference.',
    },
    {
      kind: 'pi_pico',
      ioPin: /^gp\d+$/i,
      rule: 'pico-voltage',
      what: 'an RP2040 GPIO at 3.3 V',
      damage: 'can damage the Pico',
      fix: 'Use the Pico 3V3 rail or a proper logic-level shifter; reserve VBUS for board power.',
    },
    {
      // Gowin GW2AR-18: every header bank is V_IO = 3.3 V and NOT 5 V tolerant.
      // Terminal names are FPGA pin numbers (p15, p73 …), matching a .cst constraint.
      kind: 'tang_nano_20k',
      ioPin: /^p\d+$/i,
      rule: 'tang-nano-voltage',
      what: 'a Gowin GW2AR-18 bank pin at 3.3 V',
      damage: 'is not 5 V tolerant and will be damaged',
      fix: 'Use the Tang Nano 3V3 rail or a level shifter. Its 5V pin is a power OUTPUT — '
        + 'powering a 5 V part from it is fine, returning that part\'s 5 V signal to a bank pin is not.',
    },
  ];
  for (const spec of THREE_VOLT_IO_BOARDS) {
    for (const board3v3 of parts.filter(p => p.kind === spec.kind)) {
      for (const pin of board3v3.terminals || []) {
        if (!spec.ioPin.test(pin)) continue;
        const netId = netOf(board3v3.id, pin);
        if (!netId) continue;
        const members = partsOnNet(netId);
        const fiveVoltSource = members.some(member => {
          const source = partById(member.part);
          if (!source) return false;
          if (spec.kind === 'esp32_4848s040') {
            if (source.kind === 'vcc') return Number(source.params?.volts ?? circuit.vcc ?? 5) > 3.6;
            if (source.kind === 'vsource') return member.terminal === 'pos' && Number(source.params?.volts) > 3.6;
            return /^(5v|vin|vbus)$/i.test(member.terminal);
          }
          if (source.kind === 'vcc' || /^(5v|vin)$/i.test(member.terminal)) return true;
          return source.kind === 'vsource' && Number(source.params?.volts) > 3.6;
        });
        if (fiveVoltSource) {
          warnings.push({
            severity: 'danger',
            rule: spec.rule,
            partId: board3v3.id,
            pinId: pin,
            explanation: `${pin.toUpperCase()} is ${spec.what}. `
              + `This connection reaches ${spec.kind === 'esp32_4848s040' ? 'a source above 3.6 V' : 'a 5 V-or-higher source'} and ${spec.damage}.`,
            fix: spec.fix,
            msg: spec.rule, args: { pin: pin.toUpperCase() },
          });
        }
      }
    }
  }

  // Imported/stale circuits may name a pin absent from the current sidecar.
  // Internal LCD/touch/memory and nonexistent S3 pins are never H1 terminals.
  const s040Boards = new Set(parts.filter(p => p.kind === 'esp32_4848s040').map(p => p.id));
  for (const [key] of terminalToNet) {
    const [partId, pinId] = key.split(':');
    if (!s040Boards.has(partId) || ESP32_S040_TERMINALS.includes(pinId)) continue;
    warnings.push({ severity: 'danger', rule: 'esp32-s040-reserved-pin', partId, pinId,
      explanation: `${pinId} is not an accessible H1 terminal of ESP32-4848S040. Internal LCD/touch/memory pins and GPIO22–25 cannot be expansion connections.`,
      fix: 'Use H1 GPIO1, GPIO2, GPIO40, GPIO43 or GPIO44, and check any optional relay/audio assembly.',
      msg: 'esp32-s040-reserved-pin', args: { pin: pinId } });
  }

  // ── Rule 0b: a board's power pins are not a simulated rail ────────
  // PASSTHROUGH board kinds (tang_nano_20k and friends) are modelled as
  // driveable terminals and NOTHING else. Their GND / 3V3 / 5V pins are places
  // to wire, not sources: on real hardware they carry current, in here they are
  // inert. Wiring an LED's cathode to the board's own GND is the obvious first
  // move, and the loop then reads ~1e-10 A -- indistinguishable from a broken
  // part, which is how a learner concludes the simulator is lying.
  //
  // A WARNING, not a danger: the bench is wrong, the circuit is not. And it
  // fires only when something is actually wired to the pin, because warning
  // about an unused pin would train people to ignore the check.
  const INERT_RAIL_KINDS = new Set(['tang_nano_20k']);
  const RAIL_TERMINAL = /^(gnd|3v3|5v)(_\d+)?$/i;
  for (const part of parts.filter(p => INERT_RAIL_KINDS.has(p.kind))) {
    for (const pin of part.terminals || []) {
      if (!RAIL_TERMINAL.test(pin)) continue;
      const netId = netOf(part.id, pin);
      if (!netId) continue;
      const others = partsOnNet(netId).filter(m => m.part !== part.id);
      if (!others.length) continue;
      warnings.push({
        severity: 'warning',
        rule: 'board-rail-not-simulated',
        partId: part.id,
        pinId: pin,
        explanation: `${pin.toUpperCase()} is a power pin on the ${part.kind} board. `
          + 'The simulation models this board as pins only, so its rails carry nothing — '
          + 'a loop returning through here reads as an open circuit, not as ground.',
        fix: 'Wire the return leg to a GND part (and a supply to a VCC part) for the '
          + 'simulated bench. On the real board the pin is fine.',
        msg: 'board-rail-not-simulated', args: { pin: pin.toUpperCase(), kind: part.kind },
      });
    }
  }

  // ── Rule 1: Source-current violation ──────────────────────────────
  for (const part of parts) {
    if (part.kind !== 'mcu') continue;
    for (const pin of part.terminals) {
      const state = board.pinStates?.get(pin);
      if (!state) continue;

      // Quasi-bidir driving high → weak source (~230 µA)
      if (state.mode === 'quasi' && state.driveHigh) {
        const net = netOf(part.id, pin);
        if (!net) continue;
        const members = partsOnNet(net);

        // Find loads on this net
        for (const m of members) {
          if (m.part === part.id) continue;
          const loadPart = partById(m.part);
          if (!loadPart) continue;

          const isHighCurrentLoad = ['relay', 'dc_motor', 'gearmotor', 'servo', 'buzzer'].includes(loadPart.kind);
          const isLed = loadPart.kind === 'led' || loadPart.kind === 'rgb_led';

          if (isHighCurrentLoad) {
            warnings.push({
              severity: 'danger',
              rule: 'source-current',
              partId: part.id,
              pinId: pin,
              explanation: `${pin} is in quasi-bidirectional mode and can only source ~230 µA. ` +
                `A ${loadPart.kind} typically needs 50–200 mA. ` +
                `The pin cannot drive this load directly — the ${loadPart.kind} will not work.`,
              fix: 'Add a transistor (NPN or TIP120) to switch the load. ' +
                'The pin drives the transistor base; the transistor switches the load current from VCC.',
              fixPart: 'npn',
              msg: 'source-current/load', args: { pin, load: loadPart.kind },
            });
          }

          // LED sourced from quasi: will be very dim (I ≈ V/R_quasi ≈ 230 µA)
          if (isLed && m.terminal === 'anode') {
            // Check if there's a resistor in the path (active-high: pin → LED → GND)
            const cathodeNet = netOf(loadPart.id, 'cathode');
            if (!cathodeNet) continue;
            const cathodeMembers = partsOnNet(cathodeNet);
            const hasGnd = cathodeMembers.some(mm => partById(mm.part)?.kind === 'gnd');
            if (hasGnd) {
              warnings.push({
                severity: 'warning',
                rule: 'source-current',
                partId: loadPart.id,
                pinId: pin,
                explanation: `${pin} sources only ~230 µA in quasi-bidirectional mode. ` +
                  `This LED will be barely visible. Wire it active-low instead: ` +
                  `pin → resistor → LED cathode, LED anode → VCC. ` +
                  `The pin sinks 20 mA, which is plenty.`,
                fix: 'Rewire active-low: LED anode to VCC, cathode through resistor to pin.',
                msg: 'source-current/led', args: { pin },
              });
            }
          }
        }
      }
    }
  }

  // ── Rule 2: Missing series resistor ───────────────────────────────
  for (const part of parts) {
    if (part.kind !== 'led' && part.kind !== 'rgb_led') continue;
    const terminals = part.kind === 'rgb_led'
      ? ['r_anode', 'g_anode', 'b_anode']
      : ['anode'];

    for (const anodeTerm of terminals) {
      const anodeNet = netOf(part.id, anodeTerm);
      if (!anodeNet) continue;
      const cathodeTerm = part.kind === 'rgb_led' ? 'cathode' : 'cathode';
      const cathodeNet = netOf(part.id, cathodeTerm);
      if (!cathodeNet) continue;

      // Check if there's a resistor between the LED and either supply
      const anodeMembers = partsOnNet(anodeNet);
      const cathodeMembers = partsOnNet(cathodeNet);

      const hasResistorOnAnode = anodeMembers.some(m => partById(m.part)?.kind === 'resistor');
      const hasResistorOnCathode = cathodeMembers.some(m => partById(m.part)?.kind === 'resistor');

      if (!hasResistorOnAnode && !hasResistorOnCathode) {
        // Direct connection: check if it's VCC→LED→GND or pin→LED→GND
        const directToSupply = anodeMembers.some(m => {
          const p = partById(m.part);
          return p && (p.kind === 'vcc' || p.kind === 'mcu');
        }) && cathodeMembers.some(m => {
          const p = partById(m.part);
          return p && (p.kind === 'gnd' || p.kind === 'mcu');
        });

        if (directToSupply) {
          warnings.push({
            severity: 'danger',
            rule: 'missing-resistor',
            partId: part.id,
            explanation: `This LED has no series resistor. Without one, the current is limited only by ` +
              `the LED's forward resistance (~10 Ω), which means ${part.kind === 'led' ? '~300' : '~150'} mA — ` +
              `far above the 20 mA maximum. The LED will burn out.`,
            fix: 'Add a resistor (220 Ω–1 kΩ) in series. For 5V and a red LED: R = (5 − 2) / 0.015 = 200 Ω.',
            fixPart: 'resistor',
            msg: 'missing-resistor', args: { kind: part.kind },
          });
        }
      }
    }
  }

  // ── Rule 3: Missing flyback diode ─────────────────────────────────
  // A coil's current cannot stop at once; something must give it a path when
  // its switch opens. That path counts wherever it is:
  //  - a diode across the coil, or across the SERIES CHAIN the coil sits in
  //    (a motor drawn with its winding inductance as a separate inductor, a
  //    coil with its series resistor: pc26-motor-clamp's diode spans both);
  //  - an L293D or clamped h_bridge output (the driver's own diodes).
  // A bare `inductor` is a load only when something switches its current:
  // filters and RL steps driven by a source (pc52, pc89) are not, and a
  // switched coil that shares its switched node with a capacitor is a tank
  // or a choke whose current rings into that capacitor (the LC oscillator,
  // the reflex and preamp radios' collector chokes), not a spike.
  const INDUCTIVE_KINDS = new Set(['relay', 'relay_dpdt', 'dc_motor', 'gearmotor', 'vibration_motor', 'inductor']);
  const SERIES_KINDS = new Set(['inductor', 'resistor', 'dc_motor', 'gearmotor', 'vibration_motor']);
  const DRIVER_KINDS = new Set(['npn', 'pnp', 'nmos', 'pmos', 'nmos_power', 'pmos_power', 'tip120',
    'darlington_driver', 'dual_gate_mosfet', 'optocoupler', 'phototransistor']);
  const SWITCH_KINDS = new Set(['switch', 'button', 'slide_switch', 'reed_switch', 'tilt_switch', 'tilt_switch_v2',
    'dip_switch', 'dip_switch_spst', 'dip_switch_dpst', 'relay', 'relay_dpdt']);
  const MCU_KINDS = new Set(['mcu', 'stc_mcu', 'stc15_mcu', 'arduino_uno', 'arduino_nano', 'arduino_mega', 'pi_pico',
    'pybadge', 'circuit_playground_express', 'esp32_4848s040', 'attiny85', 'attiny88', 'attiny13', 'attiny2313',
    'stm32f030', 'at89c2051']);
  const COIL_TERMS = { relay: ['coil_a', 'coil_b'], relay_dpdt: ['coil_a', 'coil_b'] };
  const clampedDriverOutput = m => {
    const p = partById(m.part);
    if (!p || !/^out\d$/.test(m.terminal)) return false;
    return p.kind === 'l293d' || (p.kind === 'h_bridge' && p.params?.clampDiodes !== false);
  };
  // Walk outward from `netId` across series elements: a net holding exactly
  // this chain's terminal and one terminal of a two-terminal series part.
  const chainEnd = (netId, fromPart, chain) => {
    let net = netId;
    let from = fromPart;
    for (let hop = 0; hop < 4; hop++) {
      const members = partsOnNet(net);
      if (members.length !== 2) break;
      const other = members.find(m => m.part !== from);
      const p = other && partById(other.part);
      if (!p || !SERIES_KINDS.has(p.kind) || chain.has(p.id) || (p.terminals?.length ?? 0) !== 2) break;
      const across = netOf(p.id, p.terminals.find(t => t !== other.terminal));
      if (!across || across === net) break;
      chain.add(p.id);
      from = p.id;
      net = across;
    }
    return net;
  };
  const diodeAcross = (netA, netB) => partsOnNet(netA).some(ma => {
    const p = partById(ma.part);
    if (!p || p.kind !== 'diode') return false;
    const otherTerm = ma.terminal === 'anode' ? 'cathode' : 'anode';
    return partsOnNet(netB).some(mb => mb.part === p.id && mb.terminal === otherTerm);
  });
  const isDriver = m => DRIVER_KINDS.has(partById(m.part)?.kind);
  const isSwitching = m => {
    const k = partById(m.part)?.kind;
    if (DRIVER_KINDS.has(k) || MCU_KINDS.has(k)) return true;
    // A relay's coil is a load; only its contacts switch.
    if (k === 'relay' || k === 'relay_dpdt') return !COIL_TERMS[k].includes(m.terminal);
    return SWITCH_KINDS.has(k);
  };
  const isCap = m => ['capacitor', 'polarized_cap', 'tuning_cap', 'varicap'].includes(partById(m.part)?.kind);

  for (const part of parts) {
    if (!INDUCTIVE_KINDS.has(part.kind)) continue;

    const [termA, termB] = COIL_TERMS[part.kind] ?? [part.terminals[0], part.terminals[1] || part.terminals[0]];
    const netA = netOf(part.id, termA);
    const netB = netOf(part.id, termB);
    if (!netA || !netB) continue;

    const chain = new Set([part.id]);
    const endA = chainEnd(netA, part.id, chain);
    const endB = chainEnd(netB, part.id, chain);
    const ends = [...new Set([netA, netB, endA, endB])];
    const members = ends.flatMap(partsOnNet);

    const hasFlyback = diodeAcross(netA, netB) || diodeAcross(endA, endB);
    const clampedByDriver = members.some(clampedDriverOutput);
    if (hasFlyback || clampedByDriver) continue;

    if (part.kind === 'inductor') {
      // A supply net is stiff: a transistor whose collector also sits on the
      // rail (lab-rf-preamp-radio's second stage) does not interrupt this coil.
      const onSupply = n => partsOnNet(n).some(m => supplyRole(m) !== null
        || ['vsource', 'battery', 'battery_9v', 'battery_aa', 'battery_coin'].includes(partById(m.part)?.kind));
      const switchedEnds = [endA, endB].filter(n => !onSupply(n) && partsOnNet(n).some(isSwitching));
      if (!switchedEnds.length) continue;
      if (switchedEnds.every(n => partsOnNet(n).some(isCap))) continue;
    }

    // Check if there's a transistor driving it (the transistor is what gets killed)
    const hasDriver = members.some(isDriver);

    warnings.push({
      severity: hasDriver ? 'danger' : 'warning',
      rule: 'missing-flyback',
      partId: part.id,
      explanation: `This ${part.kind} is an inductive load. When it switches off, the collapsing ` +
        `magnetic field produces a voltage spike (back-EMF) that can destroy ` +
        `${hasDriver ? 'the driving transistor' : 'the driving circuit'}. ` +
        `A flyback diode across the coil clamps this spike safely.`,
      fix: 'Add a diode across the load, cathode toward VCC (reverse-biased during normal operation).',
      fixPart: 'diode',
      msg: 'missing-flyback', args: { kind: part.kind, driver: hasDriver },
    });
  }

  // ── Rule 4: Floating input ────────────────────────────────────────
  for (const part of parts) {
    if (part.kind !== 'mcu') continue;
    for (const pin of part.terminals) {
      const state = board.pinStates?.get(pin);
      if (!state || state.mode !== 'input') continue;

      const net = netOf(part.id, pin);
      if (!net) {
        warnings.push({
          severity: 'warning',
          rule: 'floating-input',
          partId: part.id,
          pinId: pin,
          explanation: `${pin} is configured as an input but has nothing connected to it. ` +
            `A floating input reads random noise and can cause unpredictable behavior.`,
          fix: 'Connect a pull-up or pull-down resistor, or use input-pullup mode, ' +
            'or wire it to a signal source (button, sensor, etc.).',
          msg: 'floating-input/unwired', args: { pin },
        });
        continue;
      }

      const members = partsOnNet(net);
      const externalParts = members.filter(m => m.part !== part.id);
      if (externalParts.length === 0) {
        warnings.push({
          severity: 'warning',
          rule: 'floating-input',
          partId: part.id,
          pinId: pin,
          explanation: `${pin} is configured as an input but nothing else is on its net. ` +
            `The pin is electrically floating and will read noise.`,
          fix: 'Wire a signal source (button, sensor) or add a pull-up/pull-down resistor.',
          msg: 'floating-input/alone', args: { pin },
        });
      }
    }
  }

  // ── Rule 5: Supply short ──────────────────────────────────────────
  for (const part of parts.filter(p => p.kind === 'vsource')) {
    const pos = netOf(part.id, 'pos'), neg = netOf(part.id, 'neg');
    if (pos === undefined || neg === undefined) continue;
    const params = part.params || {};
    const dc = !params.wave || params.wave === 'dc';
    // A declared zero-volt DC source across one net is redundant, not a
    // nonzero supply short. Unknown/waveform sources remain conservative.
    const zeroDc = dc && params.volts === 0;
    if (pos === neg && !zeroDc) {
      warnings.push({
        severity: 'danger', rule: 'supply-short', partId: part.id, pinId: 'pos',
        explanation: 'Both terminals of this voltage source are on the same electrical net. ' +
          'A nonzero source voltage would be shorted by this connection.',
        fix: 'Separate the source terminals and connect the load between them.',
        msg: 'supply-short/source', args: {},
      });
    }
    // A signed, explicit DC source wired across known fixed rails has an
    // observable polarity. Do not infer a waveform's polarity from its DC
    // parameter or treat an otherwise floating source as an absolute rail.
    if (pos !== neg && dc && Number.isFinite(params.volts) && params.volts !== 0) {
      const roleOn = (net, role) => partsOnNet(net).some(m => supplyRole(m) === role);
      const reversed = params.volts > 0
        ? roleOn(pos, 'ground') && roleOn(neg, 'positive')
        : roleOn(pos, 'positive') && roleOn(neg, 'ground');
      if (reversed) warnings.push({
        severity: 'danger', rule: 'supply-polarity', partId: part.id, pinId: 'pos',
        explanation: 'This DC voltage source drives the fixed positive rail below its ground rail.',
        fix: 'Check the source voltage sign and swap its terminals if required. ' +
          'A floating negative supply is valid; reversing a fixed positive supply is not.',
        msg: 'supply-polarity', args: {},
      });
    }
  }
  for (const [netId, members] of netMembers) {
    const positive = members.find(m => supplyRole(m) === 'positive');
    const ground = members.find(m => supplyRole(m) === 'ground');
    if (positive && ground) {
      warnings.push({
        severity: 'danger',
        rule: 'supply-short',
        partId: positive.part,
        pinId: positive.terminal,
        explanation: `${positive.terminal.toUpperCase()} and ${ground.terminal.toUpperCase()} are on the same electrical net. ` +
          'This directly shorts the positive supply to ground and can damage the board, battery, or power supply.',
        fix: 'Check the wiring. Every path from VCC to GND should go through a load (resistor, LED, motor, etc.).',
        msg: 'supply-short/net', args: { positive: positive.terminal.toUpperCase(), ground: ground.terminal.toUpperCase() },
      });
    }
  }

  // ── Rule 6: Polarity ──────────────────────────────────────────────
  // LED backward polarity is checked by bw-board's getWarnings()
  // Here we check polarised capacitors (electrolytic)
  for (const part of parts) {
    if (part.kind !== 'capacitor') continue;
    if (!part.params?.polarized) continue;

    const posNet = netOf(part.id, 'a'); // 'a' is positive terminal
    const negNet = netOf(part.id, 'b');
    if (!posNet || !negNet) continue;

    try {
      const posV = board.nodeVoltage(posNet);
      const negV = board.nodeVoltage(negNet);
      if (typeof posV === 'number' && typeof negV === 'number' && negV > posV + 0.5) {
        warnings.push({
          severity: 'danger',
          rule: 'polarity',
          partId: part.id,
          explanation: `This polarized capacitor is wired backward (negative terminal at ` +
            `${posV.toFixed(1)}V, positive at ${negV.toFixed(1)}V). ` +
            `An electrolytic capacitor can rupture or explode when reverse-biased.`,
          fix: 'Swap the capacitor terminals so the + side is at higher voltage.',
          msg: 'polarity', args: { plusVolts: posV, minusVolts: negV },
        });
      }
    } catch { /* voltage not available yet */ }
  }

  // ── Rule 7: I2C pull-up resistors ──────────────────────────────
  const I2C_KINDS = new Set(['pcf8574', 'char_lcd_i2c', 'eeprom']);
  for (const part of parts) {
    if (!I2C_KINDS.has(part.kind)) continue;
    for (const line of ['sda', 'scl']) {
      const net = netOf(part.id, line);
      if (!net) continue;
      const members = partsOnNet(net);
      const hasPullup = members.some(m => {
        const p = partById(m.part);
        return p && (p.kind === 'resistor' || p.kind === 'potentiometer');
      });
      if (!hasPullup) {
        warnings.push({
          severity: 'warning',
          rule: 'missing-pullup',
          partId: part.id,
          explanation: `${part.kind}'s ${line.toUpperCase()} line has no pull-up resistor. ` +
            `I²C is an open-drain bus — without pull-ups (typically 4.7 kΩ to VCC), ` +
            `the signal cannot go high and communication will fail.`,
          fix: `Add a 4.7 kΩ resistor from ${line.toUpperCase()} to VCC.`,
          fixPart: 'resistor',
          msg: 'missing-pullup', args: { kind: part.kind, line: line.toUpperCase() },
        });
      }
    }
  }

  // ── Rule 8: Aggregate chip current ─────────────────────────────
  // MCU power pins: the simulator powers the chip implicitly, a real bench
  // does not. When the full pin map is present (VCC/GND terminals exist) and
  // nothing is wired to them, say so - as teaching, not as an error.
  {
    const mcu = parts.find(p => p.kind === 'mcu');
    if (mcu && mcu.terminals.includes('VCC')) {
      // Connected = the lead's NET reaches anything else. On a seated bench the
      // supply leads sit in breadboard strips and reach the rails through hole
      // jumpers, with no drawn wire ending on the MCU; counting only drawn
      // wires told every correctly powered seated bench it was unpowered.
      const touched = (term) => {
        const net = netOf(mcu.id, term);
        return !!net && partsOnNet(net).some(m => m.part !== mcu.id);
      };
      const missing = ['VCC', 'GND'].filter(t => !touched(t));
      if (missing.length > 0) {
        warnings.push({
          severity: 'info',
          rule: 'mcu-power-pins',
          partId: mcu.id,
          explanation: `The chip's ${missing.join(' and ')} pin${missing.length > 1 ? 's are' : ' is'} not wired. ` +
            'The simulator powers the MCU implicitly so everything still runs - ' +
            'on a real bench, an unpowered chip does nothing.',
          fix: 'Wire VCC (pin 40) to the +5 V rail and GND (pin 20) to ground, the way the real board needs.',
          msg: 'mcu-power-pins', args: { missing },
        });
      }
    }
  }

  // Sum the max current of every part on the circuit. If it exceeds
  // the chip's total rating (~120 mA for STC12), warn. If any part
  // has a null rating (current depends on the circuit, not the kind),
  // the sum is a lower bound — say so honestly.
  // Only applies when an MCU part is present — non-MCU circuits (e.g.
  // 555 tone generators) are not constrained by MCU pin current limits.
  const mcuPart = parts.find(p => p.kind === 'mcu' || /^(arduino|pi_pico|attiny|atmega|stc|at89)/.test(p.kind));
  if (mcuPart) {
    // Human-readable chip name for the warning message.
    const chipName = mcuPart.params?.device || mcuPart.params?.label || {
      mcu: 'MCU', arduino_uno: 'ATmega328P', arduino_nano: 'ATmega328P',
      arduino_mega: 'ATmega2560', pi_pico: 'RP2040',
      attiny85: 'ATtiny85', attiny88: 'ATtiny88', attiny88_qfn32: 'ATtiny88 QFN-32', attiny13: 'ATtiny13', stm32f030: 'STM32F030',
      attiny2313: 'ATtiny2313', atmega168p: 'ATmega168P',
      atmega328p: 'ATmega328P', atmega2560: 'ATmega2560',
    }[mcuPart.kind] || mcuPart.kind.toUpperCase();
    let totalA = 0;
    let hasUnrated = false;
    const unratedKinds = [];
    const contributors = [];

    for (const part of parts) {
      if (part.kind === 'mcu' || part.kind === 'breadboard') continue;
      // Circuit-dependent parts are summed from the ENGINE'S MEASURED
      // current when the board can report one - an LED through 220 ohm
      // draws ~12 mA, not the folklore 20; the DRC must not invent loads
      // the solver already computed. Only parts that are BOTH kind-unrated
      // and unmeasured remain honest unknowns.
      const measured = board && board.ledCurrents ? board.ledCurrents.get(part.id) : undefined;
      if (measured !== undefined && measured > 0) {
        totalA += measured;
        if (measured >= CONSUMER_LIST_FLOOR_A) {
          contributors.push({ id: part.id, kind: part.kind, mA: (measured * 1000).toFixed(0) });
        }
        continue;
      }
      const rating = getMaxCurrent(part.kind);
      if (rating === null) {
        hasUnrated = true;
        if (!unratedKinds.includes(part.kind)) unratedKinds.push(part.kind);
      } else {
        totalA += rating;
        if (rating >= CONSUMER_LIST_FLOOR_A) { // only list significant contributors
          contributors.push({ id: part.id, kind: part.kind, mA: (rating * 1000).toFixed(0) });
        }
      }
    }

    if (totalA > CHIP_CURRENT_LIMIT_A) {
      const totalMa = (totalA * 1000).toFixed(0);
      const limitMa = (CHIP_CURRENT_LIMIT_A * 1000).toFixed(0);
      const top = contributors.sort((a, b) => b.mA - a.mA).slice(0, 3);
      const topStr = top.map(c => `${c.kind} (${c.mA} mA)`).join(', ');
      warnings.push({
        severity: 'danger',
        rule: 'aggregate-current',
        partId: parts.find(p => p.kind === 'mcu')?.id || parts[0]?.id,
        explanation: `Total circuit current is ${hasUnrated ? 'at least ' : ''}${totalMa} mA, ` +
          `exceeding the ${chipName}'s ~${limitMa} mA limit. ` +
          `Largest consumers: ${topStr}.` +
          (hasUnrated ? ` Some parts (${unratedKinds.join(', ')}) cannot be rated — the real total may be higher.` : ''),
        fix: 'Reduce the number of simultaneously active loads, or use external drivers ' +
          '(transistors, shift registers) to power them from VCC rather than from MCU pins.',
        msg: 'aggregate-current/over',
        args: { atLeast: hasUnrated, totalMa, chip: chipName, limitMa, top: top.map(c => ({ kind: c.kind, mA: c.mA })), unrated: hasUnrated ? unratedKinds.slice() : [] },
      });
    } else if (hasUnrated && totalA > CHIP_CURRENT_LIMIT_A * 0.7) {
      // Close to the limit with unrated parts — warn conservatively
      const totalMa = (totalA * 1000).toFixed(0);
      const limitMa = (CHIP_CURRENT_LIMIT_A * 1000).toFixed(0);
      warnings.push({
        severity: 'warning',
        rule: 'aggregate-current',
        partId: parts.find(p => p.kind === 'mcu')?.id || parts[0]?.id,
        explanation: `Rated parts draw ${totalMa} mA (${chipName} limit ~${limitMa} mA), ` +
          `but ${unratedKinds.join(', ')} cannot be rated — ` +
          `the total is a lower bound, not a sum. The actual current may exceed the limit.`,
        fix: 'Check the current through unrated parts with the multimeter.',
        msg: 'aggregate-current/near', args: { totalMa, chip: chipName, limitMa, unrated: unratedKinds.slice() },
      });
    }
  }

  // ── Retro-bench extractors ────────────────────────────────────────
  // If the circuit contains a W65C02 or Z80 CPU, run the bus extractor
  // to check for contention, open vectors, and wiring errors. Refusals
  // surface as DRC warnings so the user sees them in the Warnings panel.
  const hasW65c02 = parts.some(p => p.kind === 'w65c02');
  const hasZ80 = parts.some(p => p.kind === 'z80');
  if (hasW65c02 || hasZ80) {
    // Shape-adapt wires for extractor and floating-pin checks — through
    // the one canonical dialect reader.
    const flatWires = wires.map(flatWire);
    try {
      const circuitData = { parts, wires: flatWires };
      if (hasW65c02 && _extract6502) {
        const result = _extract6502(circuitData);
        for (const reason of result.reasons || []) {
          warnings.push({
            severity: 'danger', rule: 'bus-extract-6502',
            partId: parts.find(p => p.kind === 'w65c02')?.id,
            explanation: reason,
            fix: 'Check the address decode wiring on the breadboard.',
            msg: 'bus-extract-6502', args: { reason },
          });
        }
        for (const note of result.notes || []) {
          warnings.push({
            severity: 'info', rule: 'bus-extract-6502-note',
            partId: parts.find(p => p.kind === 'w65c02')?.id,
            explanation: note,
            msg: 'bus-extract-6502-note', args: { note },
          });
        }
      }
      if (hasZ80 && _extractZ80) {
        const result = _extractZ80(circuitData);
        for (const reason of result.reasons || []) {
          warnings.push({
            severity: 'danger', rule: 'bus-extract-z80',
            partId: parts.find(p => p.kind === 'z80')?.id,
            explanation: reason,
            fix: 'Check the address decode wiring on the breadboard.',
            msg: 'bus-extract-z80', args: { reason },
          });
        }
        for (const note of result.notes || []) {
          warnings.push({
            severity: 'info', rule: 'bus-extract-z80-note',
            partId: parts.find(p => p.kind === 'z80')?.id,
            explanation: note,
            msg: 'bus-extract-z80-note', args: { note },
          });
        }
      }
    } catch (e) {
      warnings.push({
        severity: 'warning', rule: 'bus-extract-error',
        explanation: `Bus extractor failed: ${e.message}`,
        msg: 'bus-extract-error', args: { message: e.message },
      });
    }

    // ── Floating control inputs on retro CPUs ─────────────────────
    // From tebl/BE6502 errata: undriven IRQB/NMIB/RDY/BE on the
    // W65C02 or INTb/NMIb/WAITb/BUSRQb on the Z80 pick up noise and
    // cause random interrupts or halts at speed. A pull-up resistor
    // to VCC fixes it.
    // Reuse flatWires from the extractor block above (already shaped)
    // Build a set of terminals that have at least one wire connected
    const wiredTerminals = new Set();
    for (const w of flatWires) {
      wiredTerminals.add(`${w.from}.${w.fromTerminal}`);
      wiredTerminals.add(`${w.to}.${w.toTerminal}`);
    }

    if (hasW65c02) {
      const cpu = parts.find(p => p.kind === 'w65c02');
      const controlPins = [
        { pin: 'irqb', symptom: 'Random interrupts — the CPU sees phantom IRQ edges from noise on the floating line.' },
        { pin: 'nmib', symptom: 'Spurious NMI — the CPU jumps to the NMI vector unpredictably.' },
        { pin: 'rdy', symptom: 'The CPU halts randomly — RDY sampled LOW stalls the bus.' },
        { pin: 'be', symptom: 'Bus tri-states randomly — BE LOW disconnects the CPU from the bus.' },
      ];
      for (const { pin, symptom } of controlPins) {
        if (!wiredTerminals.has(`${cpu.id}.${pin}`)) {
          warnings.push({
            severity: 'warning', rule: 'floating-control-6502',
            partId: cpu.id,
            explanation: `${pin.toUpperCase()} is floating (no net). ${symptom}`,
            fix: `Add a 3.3 kΩ pull-up resistor from ${pin.toUpperCase()} to VCC.`,
            msg: 'floating-control-6502', args: { pin: pin.toUpperCase() },
          });
        }
      }

      // ── Missing reset circuit ─────────────────────────────────────
      // tebl found 1 MHz operation needs supervised reset — a bare
      // RESB wire (just pulled high) works at low speed but glitches
      // at full clock. An RC + supervisory circuit is the real fix.
      const resbWired = wiredTerminals.has(`${cpu.id}.resb`);
      const hasResetCircuit = resbWired && parts.some(p =>
        p.kind === 'capacitor' && flatWires.some(w =>
          (w.from === p.id || w.to === p.id) &&
          (w.from === cpu.id && w.fromTerminal === 'resb' ||
           w.to === cpu.id && w.toTerminal === 'resb')));
      if (resbWired && !hasResetCircuit) {
        warnings.push({
          severity: 'info', rule: 'bare-reset-6502',
          partId: cpu.id,
          explanation: 'RESB is wired but has no RC reset circuit. At 1 MHz the CPU may not reset cleanly on power-up — tebl/BE6502 errata documents this.',
          fix: 'Add a 1 µF capacitor from RESB to GND and a 1 kΩ resistor from RESB to VCC for a reliable power-on reset.',
          msg: 'bare-reset-6502', args: {},
        });
      }
    }

    if (hasZ80) {
      const cpu = parts.find(p => p.kind === 'z80');
      const controlPins = [
        { pin: 'intb', symptom: 'Random interrupts — the Z80 sees phantom INT edges from noise.' },
        { pin: 'nmib', symptom: 'Spurious NMI — the Z80 jumps to $0066 unpredictably.' },
        { pin: 'waitb', symptom: 'The CPU stalls randomly — WAIT sampled LOW freezes the bus cycle.' },
        { pin: 'busrqb', symptom: 'Bus tri-states randomly — BUSRQ LOW disconnects the CPU.' },
      ];
      for (const { pin, symptom } of controlPins) {
        if (!wiredTerminals.has(`${cpu.id}.${pin}`)) {
          warnings.push({
            severity: 'warning', rule: 'floating-control-z80',
            partId: cpu.id,
            explanation: `${pin.toUpperCase()} is floating (no net). ${symptom}`,
            fix: `Add a 3.3 kΩ pull-up resistor from ${pin.toUpperCase()} to VCC.`,
            msg: 'floating-control-z80', args: { pin: pin.toUpperCase() },
          });
        }
      }
    }
  }

  // Stamp every warning with the part's kind so downstream consumers
  // (DrcPanel, regression tests) can identify phantom parts instantly.
  const kindMap = new Map(parts.map(p => [p.id, p.kind]));
  for (const w of warnings) {
    if (w.partId) w.partKind = kindMap.get(w.partId) || undefined;
  }

  return warnings;
}
