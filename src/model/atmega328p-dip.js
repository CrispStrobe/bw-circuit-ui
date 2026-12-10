// ATmega328P PDIP-28, Microchip DS40002061B §1 (Pin Configurations).
// Use the D0–D13 / A0–A5 names exposed by the Code dialect and AVR runner.
//
// The ATmega168P is the same family in the same package: the 48/88/168/328
// family shares one PDIP-28 pinout, and only the memory differs (16 KB flash,
// 1 KB SRAM, 512 B EEPROM against the 328P's 32 KB, 2 KB and 1 KB; the same
// sizes as bw-board's avr-chips ATMEGA168P). Both parts share the pin list and
// the breadboard footprint; each carries its own label and sizes.
const pins = [
  'reset', 'd0', 'd1', 'd2', 'd3', 'd4', 'vcc', 'gnd', 'xtal1', 'xtal2', 'd5', 'd6', 'd7', 'd8',
  'd9', 'd10', 'd11', 'd12', 'd13', 'avcc', 'aref', 'gnd2', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5',
];

const dip28 = (kind, label, memory) => ({
  kind,
  w: 200,
  h: 38,
  dip: { label, subtitle: 'PDIP-28' },
  memory,
  terminals: pins.map((name, pin) => ({
    name,
    x: 9 + (pin < 14 ? pin : 27 - pin) * 14,
    y: pin < 14 ? 38 : 0,
  })),
});

export const atmega328pDip = dip28('atmega328p', 'ATmega328P',
  { flashBytes: 32 * 1024, sramBytes: 2048, eepromBytes: 1024 });

export const atmega168pDip = dip28('atmega168p', 'ATmega168P',
  { flashBytes: 16 * 1024, sramBytes: 1024, eepromBytes: 512 });

export const atmega328pFootprint = {
  refTerminal: 'a5',
  straddlesGutter: true,
  leads: Object.fromEntries(pins.map((name, pin) => [name, {
    dRow: pin < 14 ? 5 : 0,
    dCol: pin < 14 ? pin : 27 - pin,
  }])),
};

/** Bare PDIP-28 ATmega devices of the generic `mcu` kind, by params.device. */
export const ATMEGA_DIP28 = Object.freeze({
  atmega328p: atmega328pDip,
  atmega168p: atmega168pDip,
});

/** The DIP-28 sidecar for a bare ATmega device, or null. */
export function atmegaDip28(device) {
  return ATMEGA_DIP28[String(device || '').toLowerCase()] || null;
}
