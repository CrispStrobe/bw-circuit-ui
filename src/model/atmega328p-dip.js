// ATmega328P PDIP-28, Microchip DS40002061B §1 (Pin Configurations).
// Use the D0–D13 / A0–A5 names exposed by the Code dialect and AVR runner.
const pins = [
  'reset', 'd0', 'd1', 'd2', 'd3', 'd4', 'vcc', 'gnd', 'xtal1', 'xtal2', 'd5', 'd6', 'd7', 'd8',
  'd9', 'd10', 'd11', 'd12', 'd13', 'avcc', 'aref', 'gnd2', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5',
];

export const atmega328pDip = {
  kind: 'atmega328p',
  w: 200,
  h: 38,
  dip: { label: 'ATmega328P', subtitle: 'PDIP-28' },
  terminals: pins.map((name, pin) => ({
    name,
    x: 9 + (pin < 14 ? pin : 27 - pin) * 14,
    y: pin < 14 ? 38 : 0,
  })),
};

export const atmega328pFootprint = {
  refTerminal: 'a5',
  straddlesGutter: true,
  leads: Object.fromEntries(pins.map((name, pin) => [name, {
    dRow: pin < 14 ? 5 : 0,
    dCol: pin < 14 ? pin : 27 - pin,
  }])),
};
