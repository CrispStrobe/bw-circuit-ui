/**
 * Breadboard footprints — which holes a part's leads occupy.
 *
 * Each entry maps terminal names to offsets from a reference hole.
 * dRow is row offset (0 = same row), dCol is column offset.
 * For gutter-straddling parts (DIP), reference is in the top block
 * and leads span to the bottom block (row offset 5 = crosses gutter).
 *
 * Row mapping: a=0 b=1 c=2 d=3 e=4 [gutter] f=5 g=6 h=7 i=8 j=9
 */

const TOP_ROWS = ['a', 'b', 'c', 'd', 'e'];
const BOTTOM_ROWS = ['f', 'g', 'h', 'i', 'j'];

/**
 * @typedef {object} Footprint
 * @property {string} refTerminal — terminal placed at the reference hole
 * @property {Record<string, {dRow: number, dCol: number}>} leads
 * @property {boolean} [straddlesGutter]
 */

/** @type {Record<string, Footprint>} */
const BUILTIN_FOOTPRINTS = {

  // ── Retro bench DIPs ─────────────────────────────────────────
  // Generated from the datasheet-audited sidecars (left column
  // top→bottom = pins 1..N/2 on row e; right column = pins
  // N..N/2+1 on row e; pin 1 bottom-left like the physical chip.
  // These are what lets seat-examples.mjs seat the 6502/Z80
  // benches the way the real machines are built.
  '62256': {refTerminal: 'vcc', straddlesGutter: true, leads: {'a14': {dRow: 5, dCol: 0}, 'a12': {dRow: 5, dCol: 1}, 'a7': {dRow: 5, dCol: 2}, 'a6': {dRow: 5, dCol: 3}, 'a5': {dRow: 5, dCol: 4}, 'a4': {dRow: 5, dCol: 5}, 'a3': {dRow: 5, dCol: 6}, 'a2': {dRow: 5, dCol: 7}, 'a1': {dRow: 5, dCol: 8}, 'a0': {dRow: 5, dCol: 9}, 'd0': {dRow: 5, dCol: 10}, 'd1': {dRow: 5, dCol: 11}, 'd2': {dRow: 5, dCol: 12}, 'gnd': {dRow: 5, dCol: 13}, 'vcc': {dRow: 0, dCol: 0}, 'web': {dRow: 0, dCol: 1}, 'a13': {dRow: 0, dCol: 2}, 'a8': {dRow: 0, dCol: 3}, 'a9': {dRow: 0, dCol: 4}, 'a11': {dRow: 0, dCol: 5}, 'oeb': {dRow: 0, dCol: 6}, 'a10': {dRow: 0, dCol: 7}, 'csb': {dRow: 0, dCol: 8}, 'd7': {dRow: 0, dCol: 9}, 'd6': {dRow: 0, dCol: 10}, 'd5': {dRow: 0, dCol: 11}, 'd4': {dRow: 0, dCol: 12}, 'd3': {dRow: 0, dCol: 13}}},
  w65c02: {refTerminal: 'resb', straddlesGutter: true, leads: {'vpb': {dRow: 5, dCol: 0}, 'rdy': {dRow: 5, dCol: 1}, 'phi1o': {dRow: 5, dCol: 2}, 'irqb': {dRow: 5, dCol: 3}, 'mlb': {dRow: 5, dCol: 4}, 'nmib': {dRow: 5, dCol: 5}, 'sync': {dRow: 5, dCol: 6}, 'vdd': {dRow: 5, dCol: 7}, 'a0': {dRow: 5, dCol: 8}, 'a1': {dRow: 5, dCol: 9}, 'a2': {dRow: 5, dCol: 10}, 'a3': {dRow: 5, dCol: 11}, 'a4': {dRow: 5, dCol: 12}, 'a5': {dRow: 5, dCol: 13}, 'a6': {dRow: 5, dCol: 14}, 'a7': {dRow: 5, dCol: 15}, 'a8': {dRow: 5, dCol: 16}, 'a9': {dRow: 5, dCol: 17}, 'a10': {dRow: 5, dCol: 18}, 'a11': {dRow: 5, dCol: 19}, 'resb': {dRow: 0, dCol: 0}, 'phi2o': {dRow: 0, dCol: 1}, 'sob': {dRow: 0, dCol: 2}, 'phi2': {dRow: 0, dCol: 3}, 'be': {dRow: 0, dCol: 4}, 'rwb': {dRow: 0, dCol: 6}, 'd0': {dRow: 0, dCol: 7}, 'd1': {dRow: 0, dCol: 8}, 'd2': {dRow: 0, dCol: 9}, 'd3': {dRow: 0, dCol: 10}, 'd4': {dRow: 0, dCol: 11}, 'd5': {dRow: 0, dCol: 12}, 'd6': {dRow: 0, dCol: 13}, 'd7': {dRow: 0, dCol: 14}, 'a15': {dRow: 0, dCol: 15}, 'a14': {dRow: 0, dCol: 16}, 'a13': {dRow: 0, dCol: 17}, 'a12': {dRow: 0, dCol: 18}, 'vss': {dRow: 0, dCol: 19}}},
  z80: {refTerminal: 'a10', straddlesGutter: true, leads: {'a11': {dRow: 5, dCol: 0}, 'a12': {dRow: 5, dCol: 1}, 'a13': {dRow: 5, dCol: 2}, 'a14': {dRow: 5, dCol: 3}, 'a15': {dRow: 5, dCol: 4}, 'clk': {dRow: 5, dCol: 5}, 'd4': {dRow: 5, dCol: 6}, 'd3': {dRow: 5, dCol: 7}, 'd5': {dRow: 5, dCol: 8}, 'd6': {dRow: 5, dCol: 9}, 'vcc': {dRow: 5, dCol: 10}, 'd2': {dRow: 5, dCol: 11}, 'd7': {dRow: 5, dCol: 12}, 'd0': {dRow: 5, dCol: 13}, 'd1': {dRow: 5, dCol: 14}, 'intb': {dRow: 5, dCol: 15}, 'nmib': {dRow: 5, dCol: 16}, 'haltb': {dRow: 5, dCol: 17}, 'mreqb': {dRow: 5, dCol: 18}, 'iorqb': {dRow: 5, dCol: 19}, 'a10': {dRow: 0, dCol: 0}, 'a9': {dRow: 0, dCol: 1}, 'a8': {dRow: 0, dCol: 2}, 'a7': {dRow: 0, dCol: 3}, 'a6': {dRow: 0, dCol: 4}, 'a5': {dRow: 0, dCol: 5}, 'a4': {dRow: 0, dCol: 6}, 'a3': {dRow: 0, dCol: 7}, 'a2': {dRow: 0, dCol: 8}, 'a1': {dRow: 0, dCol: 9}, 'a0': {dRow: 0, dCol: 10}, 'gnd': {dRow: 0, dCol: 11}, 'rfshb': {dRow: 0, dCol: 12}, 'm1b': {dRow: 0, dCol: 13}, 'resetb': {dRow: 0, dCol: 14}, 'busrqb': {dRow: 0, dCol: 15}, 'waitb': {dRow: 0, dCol: 16}, 'busakb': {dRow: 0, dCol: 17}, 'wrb': {dRow: 0, dCol: 18}, 'rdb': {dRow: 0, dCol: 19}}},
  i8086: { refTerminal: 'vcc', straddlesGutter: true, leads: { a0: { dRow: 5, dCol: 0 }, a1: { dRow: 5, dCol: 1 }, a2: { dRow: 5, dCol: 2 }, a3: { dRow: 5, dCol: 3 }, a4: { dRow: 5, dCol: 4 }, a5: { dRow: 5, dCol: 5 }, a6: { dRow: 5, dCol: 6 }, a7: { dRow: 5, dCol: 7 }, a8: { dRow: 5, dCol: 8 }, a9: { dRow: 5, dCol: 9 }, a10: { dRow: 5, dCol: 10 }, a11: { dRow: 5, dCol: 11 }, a12: { dRow: 5, dCol: 12 }, a13: { dRow: 5, dCol: 13 }, a14: { dRow: 5, dCol: 14 }, a15: { dRow: 5, dCol: 15 }, a16: { dRow: 5, dCol: 16 }, a17: { dRow: 5, dCol: 17 }, a18: { dRow: 5, dCol: 18 }, a19: { dRow: 5, dCol: 19 }, d0: { dRow: 0, dCol: 19 }, d1: { dRow: 0, dCol: 18 }, d2: { dRow: 0, dCol: 17 }, d3: { dRow: 0, dCol: 16 }, d4: { dRow: 0, dCol: 15 }, d5: { dRow: 0, dCol: 14 }, d6: { dRow: 0, dCol: 13 }, d7: { dRow: 0, dCol: 12 }, mio: { dRow: 0, dCol: 11 }, rdb: { dRow: 0, dCol: 10 }, wrb: { dRow: 0, dCol: 9 }, ale: { dRow: 0, dCol: 8 }, clk: { dRow: 0, dCol: 7 }, reset: { dRow: 0, dCol: 6 }, ready: { dRow: 0, dCol: 5 }, intr: { dRow: 0, dCol: 4 }, nmi: { dRow: 0, dCol: 3 }, intab: { dRow: 0, dCol: 2 }, gnd: { dRow: 0, dCol: 1 }, vcc: { dRow: 0, dCol: 0 } } },
  '28c256': {refTerminal: 'vcc', straddlesGutter: true, leads: {'a14': {dRow: 5, dCol: 0}, 'a12': {dRow: 5, dCol: 1}, 'a7': {dRow: 5, dCol: 2}, 'a6': {dRow: 5, dCol: 3}, 'a5': {dRow: 5, dCol: 4}, 'a4': {dRow: 5, dCol: 5}, 'a3': {dRow: 5, dCol: 6}, 'a2': {dRow: 5, dCol: 7}, 'a1': {dRow: 5, dCol: 8}, 'a0': {dRow: 5, dCol: 9}, 'd0': {dRow: 5, dCol: 10}, 'd1': {dRow: 5, dCol: 11}, 'd2': {dRow: 5, dCol: 12}, 'gnd': {dRow: 5, dCol: 13}, 'vcc': {dRow: 0, dCol: 0}, 'web': {dRow: 0, dCol: 1}, 'a13': {dRow: 0, dCol: 2}, 'a8': {dRow: 0, dCol: 3}, 'a9': {dRow: 0, dCol: 4}, 'a11': {dRow: 0, dCol: 5}, 'oeb': {dRow: 0, dCol: 6}, 'a10': {dRow: 0, dCol: 7}, 'ceb': {dRow: 0, dCol: 8}, 'd7': {dRow: 0, dCol: 9}, 'd6': {dRow: 0, dCol: 10}, 'd5': {dRow: 0, dCol: 11}, 'd4': {dRow: 0, dCol: 12}, 'd3': {dRow: 0, dCol: 13}}},
  w65c22: {refTerminal: 'ca1', straddlesGutter: true, leads: {'vss': {dRow: 5, dCol: 0}, 'pa0': {dRow: 5, dCol: 1}, 'pa1': {dRow: 5, dCol: 2}, 'pa2': {dRow: 5, dCol: 3}, 'pa3': {dRow: 5, dCol: 4}, 'pa4': {dRow: 5, dCol: 5}, 'pa5': {dRow: 5, dCol: 6}, 'pa6': {dRow: 5, dCol: 7}, 'pa7': {dRow: 5, dCol: 8}, 'pb0': {dRow: 5, dCol: 9}, 'pb1': {dRow: 5, dCol: 10}, 'pb2': {dRow: 5, dCol: 11}, 'pb3': {dRow: 5, dCol: 12}, 'pb4': {dRow: 5, dCol: 13}, 'pb5': {dRow: 5, dCol: 14}, 'pb6': {dRow: 5, dCol: 15}, 'pb7': {dRow: 5, dCol: 16}, 'cb1': {dRow: 5, dCol: 17}, 'cb2': {dRow: 5, dCol: 18}, 'vdd': {dRow: 5, dCol: 19}, 'ca1': {dRow: 0, dCol: 0}, 'ca2': {dRow: 0, dCol: 1}, 'rs0': {dRow: 0, dCol: 2}, 'rs1': {dRow: 0, dCol: 3}, 'rs2': {dRow: 0, dCol: 4}, 'rs3': {dRow: 0, dCol: 5}, 'resb': {dRow: 0, dCol: 6}, 'd0': {dRow: 0, dCol: 7}, 'd1': {dRow: 0, dCol: 8}, 'd2': {dRow: 0, dCol: 9}, 'd3': {dRow: 0, dCol: 10}, 'd4': {dRow: 0, dCol: 11}, 'd5': {dRow: 0, dCol: 12}, 'd6': {dRow: 0, dCol: 13}, 'd7': {dRow: 0, dCol: 14}, 'phi2': {dRow: 0, dCol: 15}, 'cs1': {dRow: 0, dCol: 16}, 'cs2b': {dRow: 0, dCol: 17}, 'rwb': {dRow: 0, dCol: 18}, 'irqb': {dRow: 0, dCol: 19}}},
  w65c51: {refTerminal: 'vdd', straddlesGutter: true, leads: {'vss': {dRow: 5, dCol: 0}, 'cs0': {dRow: 5, dCol: 1}, 'cs1b': {dRow: 5, dCol: 2}, 'resb': {dRow: 5, dCol: 3}, 'rwb': {dRow: 5, dCol: 4}, 'irqb': {dRow: 5, dCol: 5}, 'phi2': {dRow: 5, dCol: 6}, 'd0': {dRow: 5, dCol: 7}, 'd1': {dRow: 5, dCol: 8}, 'd2': {dRow: 5, dCol: 9}, 'd3': {dRow: 5, dCol: 10}, 'd4': {dRow: 5, dCol: 11}, 'd5': {dRow: 5, dCol: 12}, 'd6': {dRow: 5, dCol: 13}, 'vdd': {dRow: 0, dCol: 0}, 'xtli': {dRow: 0, dCol: 1}, 'xtlo': {dRow: 0, dCol: 2}, 'dcdb': {dRow: 0, dCol: 3}, 'dsrb': {dRow: 0, dCol: 4}, 'rxd': {dRow: 0, dCol: 5}, 'dtrb': {dRow: 0, dCol: 6}, 'ctsb': {dRow: 0, dCol: 7}, 'rtsb': {dRow: 0, dCol: 8}, 'txd': {dRow: 0, dCol: 10}, 'rs1': {dRow: 0, dCol: 11}, 'rs0': {dRow: 0, dCol: 12}, 'd7': {dRow: 0, dCol: 13}}},
  mc6850: {refTerminal: 'ctsb', straddlesGutter: true, leads: {'vss': {dRow: 5, dCol: 0}, 'rxd': {dRow: 5, dCol: 1}, 'rxclk': {dRow: 5, dCol: 2}, 'txclk': {dRow: 5, dCol: 3}, 'rtsb': {dRow: 5, dCol: 4}, 'txd': {dRow: 5, dCol: 5}, 'irqb': {dRow: 5, dCol: 6}, 'cs0': {dRow: 5, dCol: 7}, 'cs2b': {dRow: 5, dCol: 8}, 'cs1': {dRow: 5, dCol: 9}, 'rs': {dRow: 5, dCol: 10}, 'vcc': {dRow: 5, dCol: 11}, 'ctsb': {dRow: 0, dCol: 0}, 'dcdb': {dRow: 0, dCol: 1}, 'd0': {dRow: 0, dCol: 2}, 'd1': {dRow: 0, dCol: 3}, 'd2': {dRow: 0, dCol: 4}, 'd3': {dRow: 0, dCol: 5}, 'd4': {dRow: 0, dCol: 6}, 'd5': {dRow: 0, dCol: 7}, 'd6': {dRow: 0, dCol: 8}, 'd7': {dRow: 0, dCol: 9}, 'e': {dRow: 0, dCol: 10}, 'rw': {dRow: 0, dCol: 11}}},
  '74hc00': {refTerminal: 'vcc', straddlesGutter: true, leads: {'1a': {dRow: 5, dCol: 0}, '1b': {dRow: 5, dCol: 1}, '1y': {dRow: 5, dCol: 2}, '2a': {dRow: 5, dCol: 3}, '2b': {dRow: 5, dCol: 4}, '2y': {dRow: 5, dCol: 5}, 'gnd': {dRow: 5, dCol: 6}, 'vcc': {dRow: 0, dCol: 0}, '4b': {dRow: 0, dCol: 1}, '4a': {dRow: 0, dCol: 2}, '4y': {dRow: 0, dCol: 3}, '3b': {dRow: 0, dCol: 4}, '3a': {dRow: 0, dCol: 5}, '3y': {dRow: 0, dCol: 6}}},
  // DIP footprints generated from the sidecars' pin order, same
  // pin-1-bottom-left convention as the retro chips (2026-08-16):
  // 74HC595 seats the LED-chaser's shift register, the ATtinys seat
  // the Blinkenrocket-class boards.
  '74hc595': {refTerminal: 'vcc', straddlesGutter: true, leads: {'qb': {dRow: 5, dCol: 0}, 'qc': {dRow: 5, dCol: 1}, 'qd': {dRow: 5, dCol: 2}, 'qe': {dRow: 5, dCol: 3}, 'qf': {dRow: 5, dCol: 4}, 'qg': {dRow: 5, dCol: 5}, 'qh': {dRow: 5, dCol: 6}, 'gnd': {dRow: 5, dCol: 7}, 'qh_s': {dRow: 0, dCol: 7}, 'srclr': {dRow: 0, dCol: 6}, 'srclk': {dRow: 0, dCol: 5}, 'rclk': {dRow: 0, dCol: 4}, 'oe': {dRow: 0, dCol: 3}, 'ser': {dRow: 0, dCol: 2}, 'qa': {dRow: 0, dCol: 1}, 'vcc': {dRow: 0, dCol: 0}}},
  attiny88: {refTerminal: 'pc5', straddlesGutter: true, leads: {'pc6': {dRow: 5, dCol: 0}, 'pd0': {dRow: 5, dCol: 1}, 'pd1': {dRow: 5, dCol: 2}, 'pd2': {dRow: 5, dCol: 3}, 'pd3': {dRow: 5, dCol: 4}, 'pd4': {dRow: 5, dCol: 5}, 'vcc': {dRow: 5, dCol: 6}, 'gnd': {dRow: 5, dCol: 7}, 'pb6': {dRow: 5, dCol: 8}, 'pb7': {dRow: 5, dCol: 9}, 'pd5': {dRow: 5, dCol: 10}, 'pd6': {dRow: 5, dCol: 11}, 'pd7': {dRow: 5, dCol: 12}, 'pb0': {dRow: 5, dCol: 13}, 'pc5': {dRow: 0, dCol: 0}, 'pc4': {dRow: 0, dCol: 1}, 'pc3': {dRow: 0, dCol: 2}, 'pc2': {dRow: 0, dCol: 3}, 'pc1': {dRow: 0, dCol: 4}, 'pc0': {dRow: 0, dCol: 5}, 'gnd2': {dRow: 0, dCol: 6}, 'pc7': {dRow: 0, dCol: 7}, 'avcc': {dRow: 0, dCol: 8}, 'pb5': {dRow: 0, dCol: 9}, 'pb4': {dRow: 0, dCol: 10}, 'pb3': {dRow: 0, dCol: 11}, 'pb2': {dRow: 0, dCol: 12}, 'pb1': {dRow: 0, dCol: 13}}},
  stm32f030: {refTerminal: 'pa14', straddlesGutter: true, leads: {'boot0': {dRow: 5, dCol: 0}, 'pf0': {dRow: 5, dCol: 1}, 'pf1': {dRow: 5, dCol: 2}, 'nrst': {dRow: 5, dCol: 3}, 'vcc2': {dRow: 5, dCol: 4}, 'pa0': {dRow: 5, dCol: 5}, 'pa1': {dRow: 5, dCol: 6}, 'pa2': {dRow: 5, dCol: 7}, 'pa3': {dRow: 5, dCol: 8}, 'pa4': {dRow: 5, dCol: 9}, 'pa14': {dRow: 0, dCol: 0}, 'pa13': {dRow: 0, dCol: 1}, 'pa10': {dRow: 0, dCol: 2}, 'pa9': {dRow: 0, dCol: 3}, 'vcc': {dRow: 0, dCol: 4}, 'gnd': {dRow: 0, dCol: 5}, 'pb1': {dRow: 0, dCol: 6}, 'pa7': {dRow: 0, dCol: 7}, 'pa6': {dRow: 0, dCol: 8}, 'pa5': {dRow: 0, dCol: 9}}},
  attiny85: {refTerminal: 'vcc', straddlesGutter: true, leads: {'pb5': {dRow: 5, dCol: 0}, 'pb3': {dRow: 5, dCol: 1}, 'pb4': {dRow: 5, dCol: 2}, 'gnd': {dRow: 5, dCol: 3}, 'pb0': {dRow: 0, dCol: 3}, 'pb1': {dRow: 0, dCol: 2}, 'pb2': {dRow: 0, dCol: 1}, 'vcc': {dRow: 0, dCol: 0}}},
  attiny2313: {refTerminal: 'vcc', straddlesGutter: true, leads: {'pa2': {dRow: 5, dCol: 0}, 'pd0': {dRow: 5, dCol: 1}, 'pd1': {dRow: 5, dCol: 2}, 'pa1': {dRow: 5, dCol: 3}, 'pa0': {dRow: 5, dCol: 4}, 'pd2': {dRow: 5, dCol: 5}, 'pd3': {dRow: 5, dCol: 6}, 'pd4': {dRow: 5, dCol: 7}, 'pd5': {dRow: 5, dCol: 8}, 'gnd': {dRow: 5, dCol: 9}, 'pd6': {dRow: 0, dCol: 9}, 'pb0': {dRow: 0, dCol: 8}, 'pb1': {dRow: 0, dCol: 7}, 'pb2': {dRow: 0, dCol: 6}, 'pb3': {dRow: 0, dCol: 5}, 'pb4': {dRow: 0, dCol: 4}, 'pb5': {dRow: 0, dCol: 3}, 'pb6': {dRow: 0, dCol: 2}, 'pb7': {dRow: 0, dCol: 1}, 'vcc': {dRow: 0, dCol: 0}}},
  attiny13: {refTerminal: 'vcc', straddlesGutter: true, leads: {'pb5': {dRow: 5, dCol: 0}, 'pb3': {dRow: 5, dCol: 1}, 'pb4': {dRow: 5, dCol: 2}, 'gnd': {dRow: 5, dCol: 3}, 'pb0': {dRow: 0, dCol: 3}, 'pb1': {dRow: 0, dCol: 2}, 'pb2': {dRow: 0, dCol: 1}, 'vcc': {dRow: 0, dCol: 0}}},
  at24c64: {refTerminal: 'vcc', straddlesGutter: true, leads: {'a0': {dRow: 5, dCol: 0}, 'a1': {dRow: 5, dCol: 1}, 'a2': {dRow: 5, dCol: 2}, 'gnd': {dRow: 5, dCol: 3}, 'sda': {dRow: 0, dCol: 3}, 'scl': {dRow: 0, dCol: 2}, 'wp': {dRow: 0, dCol: 1}, 'vcc': {dRow: 0, dCol: 0}}},
  // Single-lead power taps: one leg into a strip (or rail) is how a real
  // supply wire lands on a board.
  vcc: {
    refTerminal: 'vcc',
    leads: { vcc: { dRow: 0, dCol: 0 } },
  },
  gnd: {
    refTerminal: 'gnd',
    leads: { gnd: { dRow: 0, dCol: 0 } },
  },
  resistor: {
    refTerminal: 'a',
    leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 4 } },
  },
  led: {
    refTerminal: 'anode',
    leads: { anode: { dRow: 0, dCol: 0 }, cathode: { dRow: 0, dCol: 1 } },
  },
  capacitor: {
    refTerminal: 'a',
    leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 } },
  },
  potentiometer: {
    refTerminal: 'a',
    leads: { a: { dRow: 0, dCol: 0 }, wiper: { dRow: 0, dCol: 2 }, b: { dRow: 0, dCol: 4 } },
  },
  button: {
    refTerminal: 'a',
    straddlesGutter: true,
    leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 5, dCol: 0 } },
  },
  buzzer: {
    refTerminal: 'a',
    leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } },
  },
  seven_segment: {
    refTerminal: 'a',
    straddlesGutter: true,
    leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 5, dCol: 0 } },
  },
  ir_receiver: {
    refTerminal: 'out',
    leads: { out: { dRow: 0, dCol: 0 }, vcc: { dRow: 0, dCol: 1 }, gnd: { dRow: 0, dCol: 2 } },
  },
  temp_sensor: {
    refTerminal: 'dq',
    leads: { dq: { dRow: 0, dCol: 0 }, vcc: { dRow: 0, dCol: 1 }, gnd: { dRow: 0, dCol: 2 } },
  },
  eeprom: {
    refTerminal: 'sda',
    straddlesGutter: true,
    leads: { sda: { dRow: 0, dCol: 0 }, scl: { dRow: 5, dCol: 0 } },
  },
  shift_register: {
    refTerminal: 'data',
    straddlesGutter: true,
    leads: { data: { dRow: 0, dCol: 0 }, clock: { dRow: 0, dCol: 1 }, latch: { dRow: 5, dCol: 0 } },
  },
  diode: {
    refTerminal: 'anode',
    leads: { anode: { dRow: 0, dCol: 0 }, cathode: { dRow: 0, dCol: 2 } },
  },
  switch: {
    refTerminal: 'a',
    leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 3 } },
  },
  led_matrix: {
    refTerminal: 'a',
    straddlesGutter: true,
    leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 5, dCol: 0 } },
  },
  char_lcd: {
    refTerminal: 'rs',
    leads: {
      rs: { dRow: 0, dCol: 0 }, e: { dRow: 0, dCol: 1 },
      d4: { dRow: 0, dCol: 2 }, d5: { dRow: 0, dCol: 3 },
      d6: { dRow: 0, dCol: 4 }, d7: { dRow: 0, dCol: 5 },
    },
  },
  npn: { refTerminal: 'emitter', leads: { emitter: { dRow: 0, dCol: 0 }, base: { dRow: 0, dCol: 1 }, collector: { dRow: 0, dCol: 2 } } },
  pnp: { refTerminal: 'emitter', leads: { emitter: { dRow: 0, dCol: 0 }, base: { dRow: 0, dCol: 1 }, collector: { dRow: 0, dCol: 2 } } },
  nmos: { refTerminal: 'source', leads: { source: { dRow: 0, dCol: 0 }, gate: { dRow: 0, dCol: 1 }, drain: { dRow: 0, dCol: 2 } } },
  pmos: { refTerminal: 'gate', leads: { gate: { dRow: 0, dCol: 0 }, drain: { dRow: 0, dCol: 1 }, source: { dRow: 0, dCol: 2 } } },
  opamp: {
    refTerminal: 'inn',
    straddlesGutter: true,
    leads: { inn: { dRow: 0, dCol: 0 }, inp: { dRow: 0, dCol: 1 }, out: { dRow: 5, dCol: 0 } },
  },
  '555': { refTerminal: 'vcc', straddlesGutter: true, leads: { gnd: { dRow: 5, dCol: 0 }, trigger: { dRow: 5, dCol: 1 }, output: { dRow: 5, dCol: 2 }, reset: { dRow: 5, dCol: 3 }, vcc: { dRow: 0, dCol: 0 }, discharge: { dRow: 0, dCol: 1 }, threshold: { dRow: 0, dCol: 2 }, control: { dRow: 0, dCol: 3 } } },
  ldr: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } } },
  ntc: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 } } },
  relay: { refTerminal: 'coil_a', leads: { coil_a: { dRow: 0, dCol: 0 }, coil_b: { dRow: 0, dCol: 1 }, no: { dRow: 0, dCol: 3 }, com: { dRow: 0, dCol: 4 }, nc: { dRow: 0, dCol: 5 } } },
  dc_motor: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } } },
  servo: { refTerminal: 'signal', leads: { signal: { dRow: 0, dCol: 0 }, vcc: { dRow: 0, dCol: 1 }, gnd: { dRow: 0, dCol: 2 } } },
  rgb_led: { refTerminal: 'r_anode', leads: { r_anode: { dRow: 0, dCol: 0 }, cathode: { dRow: 0, dCol: 1 }, g_anode: { dRow: 0, dCol: 2 }, b_anode: { dRow: 0, dCol: 3 } } },
  zener: { refTerminal: 'anode', leads: { anode: { dRow: 0, dCol: 0 }, cathode: { dRow: 0, dCol: 2 } } },
  inductor: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 3 } } },
  // New tier-1 parts
  photodiode: { refTerminal: 'anode', leads: { anode: { dRow: 0, dCol: 0 }, cathode: { dRow: 0, dCol: 1 } } },
  solar_cell: { refTerminal: 'pos', leads: { pos: { dRow: 0, dCol: 0 }, neg: { dRow: 0, dCol: 1 } } },
  light_bulb: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } } },
  vibration_motor: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 } } },
  gearmotor: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } } },
  motor_encoder: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 }, enc_a: { dRow: 0, dCol: 3 }, enc_b: { dRow: 0, dCol: 4 } } },
  tilt_sensor: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 } } },
  // 'com', as the sidecar and engine both say — 'common' here seated a
  // lead no terminal owns and the switch's centre pole floated (third
  // sighting of the ghost-terminal disease, same part).
  slide_switch: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, com: { dRow: 0, dCol: 1 }, b: { dRow: 0, dCol: 2 } } },
  tip120: { refTerminal: 'emitter', leads: { emitter: { dRow: 0, dCol: 0 }, base: { dRow: 0, dCol: 1 }, collector: { dRow: 0, dCol: 2 } } },
  // 3-pin sensors (TO-92 or module)
  // Lead names are the part's terminals (its sidecar's footprint): these three
  // said sig / vout / vcc,d_minus,d_plus, names the part does not have, so one
  // leg of each seated on no hole (fixed 2026-11-23 with the art faces).
  soil_moisture: { refTerminal: 'vcc', leads: { vcc: { dRow: 0, dCol: 0 }, gnd: { dRow: 0, dCol: 1 }, out: { dRow: 0, dCol: 2 } } },
  pir_sensor: { refTerminal: 'vcc', leads: { vcc: { dRow: 0, dCol: 0 }, out: { dRow: 0, dCol: 1 }, gnd: { dRow: 0, dCol: 2 } } },
  tmp36: { refTerminal: 'vcc', leads: { vcc: { dRow: 0, dCol: 0 }, out: { dRow: 0, dCol: 1 }, gnd: { dRow: 0, dCol: 2 } } },
  ir_remote: { refTerminal: 'anode', leads: { anode: { dRow: 0, dCol: 0 }, cathode: { dRow: 0, dCol: 1 } } },
  clock_display: { refTerminal: 'clk', leads: { clk: { dRow: 0, dCol: 0 }, dio: { dRow: 0, dCol: 1 }, vcc: { dRow: 0, dCol: 2 }, gnd: { dRow: 0, dCol: 3 } } },
  neopixel: { refTerminal: 'din', leads: { din: { dRow: 0, dCol: 0 }, vcc: { dRow: 0, dCol: 1 }, gnd: { dRow: 0, dCol: 2 }, dout: { dRow: 0, dCol: 3 } } },
  char_lcd_i2c: { refTerminal: 'gnd', leads: { gnd: { dRow: 0, dCol: 0 }, vcc: { dRow: 0, dCol: 1 }, sda: { dRow: 0, dCol: 2 }, scl: { dRow: 0, dCol: 3 } } },
  ssd1306: { refTerminal: 'vcc', leads: { vcc: { dRow: 0, dCol: 0 }, gnd: { dRow: 0, dCol: 1 }, sda: { dRow: 0, dCol: 2 }, scl: { dRow: 0, dCol: 3 } } },
  sh1106: { refTerminal: 'vcc', leads: { vcc: { dRow: 0, dCol: 0 }, gnd: { dRow: 0, dCol: 1 }, sda: { dRow: 0, dCol: 2 }, scl: { dRow: 0, dCol: 3 } } },
  // 4-pin sensors/modules
  ultrasonic: { refTerminal: 'vcc', leads: { vcc: { dRow: 0, dCol: 0 }, trig: { dRow: 0, dCol: 1 }, echo: { dRow: 0, dCol: 2 }, gnd: { dRow: 0, dCol: 3 } } },
  gas_sensor: { refTerminal: 'vcc', leads: { vcc: { dRow: 0, dCol: 0 }, gnd: { dRow: 0, dCol: 1 }, dout: { dRow: 0, dCol: 2 }, aout: { dRow: 0, dCol: 3 } } },
  // DIP ICs (straddle gutter). 2026-11-24: the 555, PCF8574, L293D and 8086
  // entries had pins 1..N/2 in row e, the chip seen from underneath; they are
  // now the bw-parts footprints (pin 1 bottom-left in row f), which is also
  // where their breadboard-pitch art puts the legs.
  l293d: { refTerminal: 'vcc1', straddlesGutter: true, leads: { en1: { dRow: 5, dCol: 0 }, in1: { dRow: 5, dCol: 1 }, out1: { dRow: 5, dCol: 2 }, gnd1: { dRow: 5, dCol: 3 }, gnd2: { dRow: 5, dCol: 4 }, out2: { dRow: 5, dCol: 5 }, in2: { dRow: 5, dCol: 6 }, vcc2: { dRow: 5, dCol: 7 }, en2: { dRow: 0, dCol: 7 }, in3: { dRow: 0, dCol: 6 }, out3: { dRow: 0, dCol: 5 }, gnd3: { dRow: 0, dCol: 4 }, gnd4: { dRow: 0, dCol: 3 }, out4: { dRow: 0, dCol: 2 }, in4: { dRow: 0, dCol: 1 }, vcc1: { dRow: 0, dCol: 0 } } },
  relay_dpdt: { refTerminal: 'coil_a', leads: { coil_a: { dRow: 0, dCol: 0 }, coil_b: { dRow: 0, dCol: 1 }, no1: { dRow: 0, dCol: 3 }, com1: { dRow: 0, dCol: 4 }, nc1: { dRow: 0, dCol: 5 }, no2: { dRow: 0, dCol: 7 }, com2: { dRow: 0, dCol: 8 }, nc2: { dRow: 0, dCol: 9 } } },
  pcf8574: { refTerminal: 'vcc', straddlesGutter: true, leads: { a0: { dRow: 5, dCol: 0 }, a1: { dRow: 5, dCol: 1 }, a2: { dRow: 5, dCol: 2 }, p0: { dRow: 5, dCol: 3 }, p1: { dRow: 5, dCol: 4 }, p2: { dRow: 5, dCol: 5 }, p3: { dRow: 5, dCol: 6 }, gnd: { dRow: 5, dCol: 7 }, p4: { dRow: 0, dCol: 7 }, p5: { dRow: 0, dCol: 6 }, p6: { dRow: 0, dCol: 5 }, p7: { dRow: 0, dCol: 4 }, int: { dRow: 0, dCol: 3 }, scl: { dRow: 0, dCol: 2 }, sda: { dRow: 0, dCol: 1 }, vcc: { dRow: 0, dCol: 0 } } },
  header: { refTerminal: 'p1', leads: { p1: { dRow: 0, dCol: 0 }, p2: { dRow: 0, dCol: 1 }, p3: { dRow: 0, dCol: 2 }, p4: { dRow: 0, dCol: 3 }, p5: { dRow: 0, dCol: 4 }, p6: { dRow: 0, dCol: 5 }, p7: { dRow: 0, dCol: 6 }, p8: { dRow: 0, dCol: 7 } } },
  usb_a: { refTerminal: 'vbus', leads: { vbus: { dRow: 0, dCol: 0 }, dm: { dRow: 0, dCol: 1 }, dp: { dRow: 0, dCol: 2 }, gnd: { dRow: 0, dCol: 3 } } },
  keypad: {
    refTerminal: 'r1', straddlesGutter: true,
    leads: { r1: { dRow: 0, dCol: 0 }, r2: { dRow: 0, dCol: 1 }, r3: { dRow: 0, dCol: 2 }, r4: { dRow: 0, dCol: 3 },
      c1: { dRow: 5, dCol: 0 }, c2: { dRow: 5, dCol: 1 }, c3: { dRow: 5, dCol: 2 }, c4: { dRow: 5, dCol: 3 } },
  },
  dip_switch: { refTerminal: 's0_b', straddlesGutter: true, leads: { s0_a: { dRow: 5, dCol: 0 }, s1_a: { dRow: 5, dCol: 1 }, s2_a: { dRow: 5, dCol: 2 }, s3_a: { dRow: 5, dCol: 3 }, s0_b: { dRow: 0, dCol: 0 }, s1_b: { dRow: 0, dCol: 1 }, s2_b: { dRow: 0, dCol: 2 }, s3_b: { dRow: 0, dCol: 3 } } },
  // MERGED after the 930000d vendor sync: upstream's gate footprints
  // arrived, but the sync also deleted lite's mcu/dev-board entries and
  // the gutter-straddle mapping — both restored below. Upstream owes
  // itself these entries; until then this file intentionally diverges.
  // Pin 1 (P1.0) sits BOTTOM-left, as on the physical DIP-40 with the
  // notch to the left: pins 1..20 run left→right along the bottom row,
  // 40..21 along the top. The rows were swapped until 2026-08-15 — the
  // owner saw every seated STC12 render "as if one turned the chip
  // upside down". refTerminal is the top-left pin (VCC, pin 40) so the
  // reference stays at offset (0,0) per the footprint contract.
  mcu: {
    refTerminal: 'VCC', straddlesGutter: true,
    leads: {
      ...Object.fromEntries(['P1.0','P1.1','P1.2','P1.3','P1.4','P1.5','P1.6','P1.7','RST','P3.0','P3.1','P3.2','P3.3','P3.4','P3.5','P3.6','P3.7','XTAL2','XTAL1','GND'].map((name, i) => [name, { dRow: 5, dCol: i }])),
      ...Object.fromEntries(['P2.0','P2.1','P2.2','P2.3','P2.4','P2.5','P2.6','P2.7','P4.4','P4.5','P4.6','P0.7','P0.6','P0.5','P0.4','P0.3','P0.2','P0.1','P0.0','VCC'].map((name, i) => [name, { dRow: 0, dCol: 19 - i }])),
    },
  },
  // Development boards: NO builtin entries — deliberately.
  //
  // Nano and Pico are genuine breadboard modules and their sidecars declare
  // the real dual-row, gutter-straddling footprints (all 30/43 pins, lowercase
  // terminal names matching the engine parts). Builtin flat single-row stubs
  // (D0..D13 in row a, uppercase, half the pins missing) used to SHADOW those
  // sidecars via the FOOTPRINTS proxy: every auto-seated Nano lay flat across
  // the top rows with its body over the rail, and the uppercase leadMap keys
  // never matched the engine's lowercase terminals (owner screenshot,
  // 2026-08-17). Deleting the stubs lets the sidecar footprints win.
  //
  // Uno and Mega are NOT breadboard-seatable (female headers, standoff feet);
  // they float beside the board and connect by explicit wires — exactly how
  // the Mega, which never had a builtin entry, has always behaved.
  // Two-lead parts whose only footprint was their sidecar's (2026-11-23).
  // The FOOTPRINTS proxy below finds a sidecar footprint only when the
  // sidecars are REGISTERED, and a headless loader that does not register
  // them (the gallery gates, any script that injects just the engine) found
  // none — so Circuit.fromJSON dropped the seat and a seated electrolytic sat
  // on no net at all (sb3 lab-charge-pump with `cres` as a polarized_cap).
  // Copied verbatim from the sidecars; the seating contract test holds them
  // equal (test/two-lead-builtin-footprints.test.js).
  polarized_cap: { refTerminal: 'pos', leads: { pos: { dRow: 0, dCol: 0 }, neg: { dRow: 0, dCol: 2 } } },
  battery: { refTerminal: 'pos', leads: { pos: { dRow: 0, dCol: 0 }, neg: { dRow: 0, dCol: 1 } } },
  piezo: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 } } },
  phototransistor: { refTerminal: 'collector', leads: { collector: { dRow: 0, dCol: 0 }, emitter: { dRow: 0, dCol: 3 } } },
  ir_transmitter: { refTerminal: 'anode', leads: { anode: { dRow: 0, dCol: 0 }, cathode: { dRow: 0, dCol: 1 } } },
  led_7color: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, k: { dRow: 0, dCol: 1 } } },
  flex_sensor: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 4 } } },
  force_sensor: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 4 } } },
  fuse: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 4 } } },
  reed_switch: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 3 } } },
  ammeter: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 } } },
  voltmeter: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 } } },
  analog_meter: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 } } },
  spectrum_display: { refTerminal: 'vcc', leads: { vcc: { dRow: 0, dCol: 0 }, gnd: { dRow: 0, dCol: 1 } } },
  // LM386 audio amplifier, PDIP-8, pin 1 bottom-left like the DIPs above:
  // 1 GAIN, 2 −IN, 3 +IN, 4 GND along row f; 8 GAIN, 7 BYPASS, 6 VS, 5 VOUT
  // along row e. Kept here as well as in its sidecar for the same reason.
  // Speaker, earphone and the crystal-set parts (bw-parts 2026-11-23), kept
  // here as well as in their sidecars for the same headless-load reason and
  // held equal to them by test/speaker-radio-parts.test.js. All one row:
  // antenna and earth are one-lead parts; the tuning capacitor's two leads sit
  // at the potentiometer's outer columns; the ferrite coil's five leads run
  // a, tap, b (main winding) then c1, c2 (coupling winding).
  speaker: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } } },
  earphone: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 } } },
  antenna: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 } } },
  earth: { refTerminal: 'earth', leads: { earth: { dRow: 0, dCol: 0 } } },
  tuning_cap: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 4 } } },
  // Field probe (bw-parts 2026-11-23): a one-lead bare wire, like the antenna.
  field_probe: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 } } },
  ferrite_coil: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, tap: { dRow: 0, dCol: 1 }, b: { dRow: 0, dCol: 2 }, c1: { dRow: 0, dCol: 3 }, c2: { dRow: 0, dCol: 4 } } },
  // Sensing transducers (bw-parts 2026-11-23), same headless-load reason,
  // held equal to their sidecars by test/sensing-transducer-parts.test.js.
  thermocouple: { refTerminal: 'pos', leads: { pos: { dRow: 0, dCol: 0 }, neg: { dRow: 0, dCol: 1 } } },
  air_coil: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 3 } } },
  electrolysis_cell: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } } },
  // Salt-film humidity comb and the dual-gate MOSFET (bw-parts 2026-11-24),
  // held equal to their sidecars by test/mosfet-humidity-parts.test.js.
  humidity_comb: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } } },
  dual_gate_mosfet: { refTerminal: 'drain', leads: { drain: { dRow: 0, dCol: 0 }, gate2: { dRow: 0, dCol: 1 }, gate1: { dRow: 0, dCol: 2 }, source: { dRow: 0, dCol: 3 } } },
  // New kinds of 2026-11-24 (bw-parts #28), held equal to their sidecars by
  // test/r6-new-parts.test.js.
  ptc_sensor: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } } },
  spark_gap: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } } },
  bending_ruler: { refTerminal: 'vcc', leads: { vcc: { dRow: 0, dCol: 0 }, gnd: { dRow: 0, dCol: 1 }, ao: { dRow: 0, dCol: 2 } } },
  // Magnetic field source and coil pendulum (bw-parts, 2026-11-25), held
  // equal to their sidecars by test/magnetic-field-parts.test.js.
  induction_loop: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 3 } } },
  coil_pendulum: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 3 } } },
  // Laser diode module (bw-parts optical-link parts, 2026-11-23): two leads
  // one column apart, like an LED. light_path has no leads and no footprint.
  laser_diode: { refTerminal: 'anode', leads: { anode: { dRow: 0, dCol: 0 }, cathode: { dRow: 0, dCol: 1 } } },
  vhf_coil: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 2 } } },
  varicap: { refTerminal: 'anode', leads: { anode: { dRow: 0, dCol: 0 }, cathode: { dRow: 0, dCol: 4 } } },
  // The VHF receiver's IF parts and the dipole (bw-parts, r7), held equal to
  // their sidecars by test/r7-radio-parts.test.js.
  ceramic_filter: { refTerminal: 'in', leads: { in: { dRow: 0, dCol: 0 }, gnd: { dRow: 0, dCol: 1 }, out: { dRow: 0, dCol: 2 } } },
  fm_if: { refTerminal: 'in', leads: { in: { dRow: 0, dCol: 0 }, gnd: { dRow: 0, dCol: 1 }, vcc: { dRow: 0, dCol: 2 }, out: { dRow: 0, dCol: 3 } } },
  dipole: { refTerminal: 'a', leads: { a: { dRow: 0, dCol: 0 }, b: { dRow: 0, dCol: 1 } } },
  lm386: { refTerminal: 'gain8', straddlesGutter: true, leads: { gain1: { dRow: 5, dCol: 0 }, inn: { dRow: 5, dCol: 1 }, inp: { dRow: 5, dCol: 2 }, gnd: { dRow: 5, dCol: 3 }, vout: { dRow: 0, dCol: 3 }, vs: { dRow: 0, dCol: 2 }, bypass: { dRow: 0, dCol: 1 }, gain8: { dRow: 0, dCol: 0 } } },
  // Logic gates: 3-pin inline (2-input gates) or 2-pin inline (NOT)
  gate_and:  { refTerminal: 'in0', leads: { in0: { dRow: 0, dCol: 0 }, in1: { dRow: 0, dCol: 1 }, out: { dRow: 0, dCol: 3 } } },
  gate_or:   { refTerminal: 'in0', leads: { in0: { dRow: 0, dCol: 0 }, in1: { dRow: 0, dCol: 1 }, out: { dRow: 0, dCol: 3 } } },
  gate_nand: { refTerminal: 'in0', leads: { in0: { dRow: 0, dCol: 0 }, in1: { dRow: 0, dCol: 1 }, out: { dRow: 0, dCol: 3 } } },
  gate_nor:  { refTerminal: 'in0', leads: { in0: { dRow: 0, dCol: 0 }, in1: { dRow: 0, dCol: 1 }, out: { dRow: 0, dCol: 3 } } },
  gate_xor:  { refTerminal: 'in0', leads: { in0: { dRow: 0, dCol: 0 }, in1: { dRow: 0, dCol: 1 }, out: { dRow: 0, dCol: 3 } } },
  gate_not:  { refTerminal: 'in0', leads: { in0: { dRow: 0, dCol: 0 }, out: { dRow: 0, dCol: 2 } } },
};

/**
 * Compute a leadMap (terminal → hole id) from a reference hole and footprint.
 *
 * @param {Footprint} footprint
 * @param {string} refHole — the hole the reference terminal sits on (e.g. "e5")
 * @returns {Record<string, string>} terminal → hole id
 */
/**
 * Rotate a footprint's lead offsets by quarter turns on the hole lattice.
 * 90° clockwise maps (dRow, dCol) → (dCol, −dRow) — a horizontal resistor
 * stands up along its column. Pure; computeLeadMap decides whether the
 * rotated holes actually exist from a given reference.
 * @param {object} footprint @param {number} quarterTurns 0..3
 */
export function rotateFootprint(footprint, quarterTurns) {
  const q = ((quarterTurns % 4) + 4) % 4;
  const rot = (r, c) => {
    for (let i = 0; i < q; i++) { const t = r; r = c; c = -t; }
    return { dRow: r, dCol: c };
  };
  const leads = {};
  for (const [terminal, o] of Object.entries(footprint.leads)) {
    leads[terminal] = rot(o.dRow, o.dCol);
  }
  return { ...footprint, leads };
}

/**
 * The reference row a gutter-straddling part seats at, from its physical
 * row spacing. Pitch accounting on the standard grid: a..e step 1 pitch
 * each, e→f across the gutter is 3 pitches (0.3"). A classic DIP spans
 * 0.3" → e/f; the Nano's rows sit 0.6" apart → b/f (three free rows
 * inside); the Pico's 0.7" → a/f (four free rows). Sidecars declare
 * `rowSpanPitches`; absent means the DIP default. The dRow-5 leads land
 * in f from ANY top-block reference (computeLeadMap's straddle branch),
 * so this row choice alone sets the physical width.
 * @param {Footprint} footprint
 * @returns {string} row letter for the reference hole
 */
export function straddleRefRow(footprint) {
  const span = footprint.rowSpanPitches ?? 3;
  return { 3: 'e', 4: 'd', 5: 'c', 6: 'b', 7: 'a' }[span] ?? 'e';
}

export function computeLeadMap(footprint, refHole) {
  const refRow = refHole[0];
  const refCol = Number(refHole.slice(1));

  // Determine the row block for offset mapping
  const topIdx = TOP_ROWS.indexOf(refRow);
  const botIdx = BOTTOM_ROWS.indexOf(refRow);
  if (topIdx < 0 && botIdx < 0) {
    throw new Error(`Reference hole "${refHole}" is on a rail — parts go on terminal rows only`);
  }

  const leadMap = {};
  for (const [terminal, offset] of Object.entries(footprint.leads)) {
    let rowIdx, col;
    if (topIdx >= 0) {
      // A DIP straddles the breadboard gutter. Its second pin row is the
      // first row below the gutter (f), not five rows farther down. The old
      // generic mapping put the MCU legs in e and j, so the art could never
      // line up with the holes and a cable on the adjacent strip was not the
      // pin's electrical neighbour.
      if (footprint.straddlesGutter && offset.dRow >= 5) {
        rowIdx = 5 + (offset.dRow - 5);
      } else {
        rowIdx = topIdx + offset.dRow;
      }
    } else {
      rowIdx = botIdx + 5 + offset.dRow; // 5 = gutter offset in unified index
    }
    col = refCol + offset.dCol;

    let row;
    if (rowIdx < 5) row = TOP_ROWS[rowIdx];
    else row = BOTTOM_ROWS[rowIdx - 5];

    if (!row) throw new Error(`Footprint offset dRow=${offset.dRow} goes off the board from "${refHole}"`);
    leadMap[terminal] = `${row}${col}`;
  }
  return leadMap;
}

// Sidecar fallback: a part whose sidecar declares its own `footprint`
// (the matrix8x8 was the first) is seatable WITHOUT an entry above —
// bw-parts owns that geometry the same way it owns terminals. A Proxy
// keeps all 17 existing `FOOTPRINTS[kind]` call sites working
// untouched; Object.keys/entries still see only the built-ins, which
// is what the contract tests iterate (sidecar footprints are validated
// by bw-parts' own checks).
import { getSidecar } from './parts-registry.js';

export const FOOTPRINTS = new Proxy(BUILTIN_FOOTPRINTS, {
  get(target, kind) {
    if (kind in target) return target[kind];
    if (typeof kind !== 'string') return undefined;
    const sc = getSidecar(kind);
    return (sc && sc.footprint) || undefined;
  },
  has(target, kind) {
    if (kind in target) return true;
    if (typeof kind !== 'string') return false;
    const sc = getSidecar(kind);
    return !!(sc && sc.footprint);
  },
});
