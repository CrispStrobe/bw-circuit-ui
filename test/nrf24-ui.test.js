import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatNrf24Status } from '../src/model/nrf24-status.js';
import { PALETTE_DE } from '../src/i18n/palette-de.js';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

describe('nRF24L01+ circuit-ui support', () => {
  it('sidecar defines exact 8-terminal pinout (vcc, gnd, ce, csn, sck, mosi, miso, irq)', () => {
    const sidecar = JSON.parse(read('src/parts-data/nrf24l01.json'));
    assert.equal(sidecar.kind, 'nrf24l01');
    assert.deepEqual(
      sidecar.terminals.map((t) => t.name),
      ['vcc', 'gnd', 'ce', 'csn', 'sck', 'mosi', 'miso', 'irq'],
    );
  });

  it('PartPalette lists nrf24l01 with German i18n label and tooltip', () => {
    const palette = read('src/components/PartPalette.jsx');
    assert.match(palette, /kind:\s*'nrf24l01',\s*label:\s*'nRF24L01\+ 2\.4 GHz'/);
    assert.ok(PALETTE_DE['nRF24L01+ 2.4 GHz'], 'German label exists');
    const tipMatch = palette.slice(palette.indexOf("kind: 'nrf24l01'")).match(/tooltip:\s*'([^']+)'/);
    assert.ok(tipMatch && PALETTE_DE[tipMatch[1]], 'German tooltip exists');
  });

  it('SVG art preserves viewBox and draws antenna, IC, and pin labels', () => {
    const svg = read('src/parts-data/nrf24l01.svg');
    assert.match(svg, /viewBox="0 0 64 45"/);
    assert.match(svg, /nRF24L01\+/);
    for (const pin of ['VCC', 'GND', 'CE', 'CSN', 'SCK', 'MOSI', 'MISO', 'IRQ']) {
      assert.ok(svg.includes(`>${pin}<`), `SVG labels ${pin}`);
    }
  });

  it('formatNrf24Status formats power-down, active RX, TX, FIFOs, flags, and OBSERVE_TX', () => {
    assert.deepEqual(formatNrf24Status(null), []);

    const regs = new Array(0x1e).fill(0);
    regs[0x00] = 0x08; // PWR_UP=0
    regs[0x05] = 76;   // CH 76 -> 2476 MHz
    const down = formatNrf24Status({ regs, _ce: false, txFifo: [], rxFifo: [], ackFifo: [], _stFlags: 0 });
    assert.equal(down[0], 'Power-down · CH 76 (2476 MHz)');
    assert.equal(down[1], 'FIFO: RX 0/3 · TX 0/3');

    regs[0x00] = 0x0b; // PWR_UP | PRIM_RX
    regs[0x09] = 1;    // RPD
    const rx = formatNrf24Status({
      regs,
      _ce: true,
      txFifo: [],
      rxFifo: [{ pipe: 1, bytes: [1, 2, 3] }],
      ackFifo: [{ pipe: 1, bytes: [9] }],
      _stFlags: 0x40,
    });
    assert.equal(rx[0], 'RX listening · CH 76 (2476 MHz)');
    assert.equal(rx[1], 'FIFO: RX 1/3 · TX 1/3');
    assert.equal(rx[2], 'Flags: RX_DR RPD');

    regs[0x00] = 0x0a; // PWR_UP, TX
    regs[0x08] = 0x25; // PLOS=2, ARC=5
    regs[0x09] = 0;
    const tx = formatNrf24Status({
      regs,
      _ce: false,
      txFifo: [],
      rxFifo: [],
      ackFifo: [],
      _stFlags: 0x10,
    }, true);
    assert.equal(tx[0], 'TX Standby · CH 76 (2476 MHz)');
    assert.equal(tx[2], 'Status: MAX_RT');
    assert.equal(tx[3], 'Verloren 2 · Wiederh. 5');
  });
});
