/**
 * Stud Grid live state — what the designer's simulation shows on the plate.
 *
 * The plate is NOT simulated on its own. Its nets are the circuit's nets
 * (verifyLayout proves it), and every part piece keeps its circuit component
 * id (`piece.part`), so the plate reads the same board the editor reads:
 * LED brightness, a lamp's and a motor's device state, a buzzer's tone, a
 * switch's control. A piece with no component behind it (a battery holder
 * the converter added for a supply post, a wire, a single snap) has nothing
 * to show but current flow, and that follows the editor's own rule.
 *
 * Pure functions over plain data, so the Node tests drive them with a stub
 * board and the Plate view with the live one.
 *
 * @module
 */

import { moduleById, placedGeometry } from './catalogue.js';

/** What a part kind shows on the plate while simulating. */
export const LIVE_KIND = Object.freeze({
  led: 'light', ir_transmitter: 'light', light_bulb: 'lamp', rgb_led: 'rgb',
  dc_motor: 'motor',
  buzzer: 'sound', piezo: 'sound', speaker: 'sound', earphone: 'sound',
  um66t: 'module-sound', kd9561: 'module-sound',
  button: 'press', switch: 'toggle', slide_switch: 'toggle',
});

/** Kinds the user can operate on the plate, and how. */
export const OPERABLE = Object.freeze({ button: 'press', switch: 'toggle', slide_switch: 'toggle' });

/**
 * Plate net → the engine's net id, read through any circuit terminal on that
 * plate net. Supply holders the converter added have no circuit terminal, but
 * every supply net also carries some real part's terminal, so it still maps.
 * @param {{modules: Array}} netlist          from extractStudNetlist
 * @param {Array<{id: string, terminals: Array}>} resolvedNets  the engine's
 * @returns {Map<number, string>}
 */
export function plateNetIds(netlist, resolvedNets) {
  const engineNet = new Map();
  for (const n of resolvedNets ?? []) {
    for (const t of n.terminals) engineNet.set(`${t.part}.${String(t.terminal).toLowerCase()}`, n.id);
  }
  const out = new Map();
  const consider = (part, terminal, net) => {
    if (net == null || out.has(net)) return;
    const id = engineNet.get(`${part}.${String(terminal).toLowerCase()}`);
    if (id != null) out.set(net, id);
  };
  for (const m of netlist?.modules ?? []) {
    for (const [t, net] of Object.entries(m.terminals)) consider(m.part, t, net);
  }
  for (const e of netlist?.externals ?? []) consider(e.part, e.terminal, e.net);
  return out;
}

/**
 * The editor's current-dot rule (BoardCanvas Wires): a net far from
 * mid-rail moves dots faster, a net near it shows none. Seconds per
 * cycle, or null for no dots. SIM mode only — the caller decides that.
 * @param {number|null|undefined} v  node voltage
 * @param {number} [vcc]
 */
export function flowDuration(v, vcc = 5.0) {
  if (v == null || !Number.isFinite(v)) return null;
  const fromMid = Math.abs(v - vcc / 2) / (vcc / 2);
  if (fromMid < 0.05) return null;
  return Math.max(0.5, 3 - fromMid * 2.5);
}

/**
 * Live readings for every part piece, from the active board.
 * @param {{pieces: Array}} layout
 * @param {{
 *   ledBrightness?: (id: string) => number,
 *   buzzerTone?: (id: string) => ({on: boolean, hz: number}|null),
 *   deviceState?: (id: string) => object|null,
 *   rgbBrightness?: (id: string) => number[]|object|null,
 *   control?: (id: string) => number|undefined,
 *   parts?: Array,
 * }} read
 * @returns {Map<string, object>} part id → {live, level?, rgb?, speed?, angle?, on?, hz?, closed?}
 */
export function readPlateLive(layout, read) {
  const out = new Map();
  const byId = new Map((read.parts ?? []).map(p => [p.id, p]));
  const safe = (f, ...a) => { try { return f ? f(...a) : null; } catch { return null; } };
  for (const pc of layout?.pieces ?? []) {
    if (pc.type !== 'part' || out.has(pc.part)) continue;
    const kind = LIVE_KIND[pc.kind];
    if (!kind) continue;
    const id = pc.part;
    if (kind === 'light') {
      out.set(id, { live: kind, level: clamp01(safe(read.ledBrightness, id) ?? 0) });
    } else if (kind === 'lamp') {
      out.set(id, { live: kind, level: clamp01(safe(read.deviceState, id)?.brightness ?? 0) });
    } else if (kind === 'rgb') {
      const v = safe(read.rgbBrightness, id);
      const rgb = Array.isArray(v) ? v : v ? [v.r ?? 0, v.g ?? 0, v.b ?? 0] : [0, 0, 0];
      out.set(id, { live: kind, rgb: rgb.map(x => clamp01(Number(x) || 0)), level: clamp01(Math.max(...rgb.map(Number).filter(Number.isFinite), 0)) });
    } else if (kind === 'motor') {
      const ds = safe(read.deviceState, id) ?? {};
      const speed = Number(ds.velocity ?? ds.omega ?? 0);
      out.set(id, { live: kind, speed: Number.isFinite(speed) ? speed : 0, angle: Number(ds.angle) || 0 });
    } else if (kind === 'sound') {
      const tone = safe(read.buzzerTone, id);
      out.set(id, { live: kind, on: !!tone?.on && (tone.hz ?? 0) > 0, hz: tone?.hz ?? 0 });
    } else if (kind === 'module-sound') {
      // The melody / sound-effect modules: playing while powered (their
      // engine model drives OUT, tri-stated below its supply threshold).
      const ds = safe(read.deviceState, id);
      const on = !!ds && (ds._playing === true || (ds.drives?.out?.rTh ?? 1e9) < 1e6);
      out.set(id, { live: 'sound', on, hz: 0 });
    } else if (kind === 'press' || kind === 'toggle') {
      const c = safe(read.control, id);
      const part = byId.get(id);
      const authored = part?.params?.closed ?? part?.params?.pressed ?? part?.params?.position;
      const v = c ?? (authored === true ? 1 : authored === false ? 0 : authored);
      out.set(id, { live: kind, closed: Number(v) === 1 });
    }
  }
  return out;
}

const clamp01 = (x) => Math.min(1, Math.max(0, Number(x) || 0));

/**
 * The paths current dots run along on the plate: every wire bar, end to end,
 * and every jumper lead, with the net's engine id.
 * @param {{pieces: Array}} layout
 * @param {Map<number, string>} netIds  from plateNetIds
 * @returns {Array<{net: string, from: {x:number,y:number}, to: {x:number,y:number}, jumper: boolean}>}
 */
export function plateConductors(layout, netIds) {
  const out = [];
  for (const pc of layout?.pieces ?? []) {
    if (pc.type === 'wire') {
      const g = placedGeometry(moduleById(pc.module), pc.x, pc.y, pc.rot);
      const ends = [...g.snaps].sort((a, b) => a.x - b.x || a.y - b.y);
      const net = netIds.get(pc.net);
      if (net != null) out.push({ net, from: ends[0], to: ends.at(-1), jumper: false });
    } else if (pc.type === 'jumper') {
      const net = netIds.get(pc.net);
      if (net != null) out.push({ net, from: pc.ends[0], to: pc.ends[1], jumper: true });
    }
  }
  return out;
}
