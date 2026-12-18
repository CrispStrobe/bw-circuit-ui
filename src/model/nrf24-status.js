/**
 * Pure live-status formatter for nRF24L01+ 2.4 GHz transceiver device state
 * exposed by bw-board (`src/devices/nrf24.js`).
 *
 * @module
 */

const REG_CONFIG = 0x00;
const REG_RF_CH = 0x05;
const REG_OBSERVE_TX = 0x08;
const REG_RPD = 0x09;

/**
 * Format live nRF24L01+ telemetry lines for PartTooltip / inspector.
 *
 * @param {object | null | undefined} state - bw-board device state for an nrf24l01 part
 * @param {boolean} [de=false] - German localization flag
 * @returns {string[]}
 */
export function formatNrf24Status(state, de = false) {
  if (!state || !Array.isArray(state.regs)) return [];
  const cfg = state.regs[REG_CONFIG] ?? 0;
  const ch = (state.regs[REG_RF_CH] ?? 2) & 0x7f;
  const mhz = 2400 + ch;
  const pwrUp = !!(cfg & 0x02);
  const primRx = !!(cfg & 0x01);
  const ce = !!state._ce;

  let mode;
  if (!pwrUp) {
    mode = de ? 'Ausgeschaltet' : 'Power-down';
  } else if (primRx) {
    mode = ce ? (de ? 'RX aktiv' : 'RX listening') : (de ? 'RX Standby' : 'RX standby');
  } else {
    mode = ce ? (de ? 'TX aktiv' : 'TX active') : (de ? 'TX Standby' : 'TX standby');
  }

  const lines = [];
  lines.push(`${mode} · CH ${ch} (${mhz} MHz)`);

  const rxLen = Array.isArray(state.rxFifo) ? state.rxFifo.length : 0;
  const txLen = (Array.isArray(state.txFifo) ? state.txFifo.length : 0)
    + (Array.isArray(state.ackFifo) ? state.ackFifo.length : 0);
  lines.push(`FIFO: RX ${rxLen}/3 · TX ${txLen}/3`);

  const flags = [];
  const stFlags = state._stFlags || 0;
  if (stFlags & 0x40) flags.push('RX_DR');
  if (stFlags & 0x20) flags.push('TX_DS');
  if (stFlags & 0x10) flags.push('MAX_RT');
  if (state.regs[REG_RPD] & 0x01) flags.push('RPD');
  if (flags.length) {
    lines.push(`${de ? 'Status' : 'Flags'}: ${flags.join(' ')}`);
  }

  const obs = state.regs[REG_OBSERVE_TX] ?? 0;
  const plos = (obs >> 4) & 0x0f;
  const arc = obs & 0x0f;
  if (plos > 0 || arc > 0) {
    lines.push(de ? `Verloren ${plos} · Wiederh. ${arc}` : `Lost ${plos} · Retries ${arc}`);
  }

  return lines;
}
