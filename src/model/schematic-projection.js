/**
 * Schematic projection — the circuit, redrawn as a schematic. A PROJECTION:
 * pure function of (parts, nets), no state of its own, no interaction world.
 * The canvas stays the single editable model; this view renders beside it,
 * regenerated on every change, exactly like the reference simulators'
 * auto-generated schematic.
 *
 * Layout: hub and spokes. The most-connected part sits in the middle; each
 * part hangs on the side and at the height of the hub pin it reaches, deeper
 * parts continue outward in line with their parent. Circuits with no hub
 * fall back to ranks by net-graph distance from a source. Parts become
 * columns of standard symbols; nets route as orthogonal trunk-and-stub wires
 * with junction dots, detours where a trunk is blocked, labels last. It will not win beauty contests against a hand-drawn
 * schematic — neither does any auto-generated one — but every connection is
 * faithful and every part is identifiable.
 *
 * @module
 */

import { shapeFor, artReachesPins, artCopper, portGlyph, mirrorShape, placedShape } from './schematic-symbols.js';
import { dist } from './exact-hypot.js';

const COL_W = 150;
const ROW_H = 110;
const MARGIN_X = 70;
const MARGIN_Y = 55;
const PIN_HALF = 30; // horizontal reach of a symbol's pins
const PIN_PITCH = 18;
const SYMBOL_GAP_Y = 30;
const CROSS_COST = 400; // a detour may run this much longer to avoid one crossing
const PAIR_MAX_CROSSINGS = 0;
const TREE_MAX_PINS = 6; // collided nets this small are joined by detours, not labels
const LEADER_END_CLEARANCE = 6;
// The hub is the most-connected part. Thresholds measured at 6/3, 4/2, 4/1,
// 3/1 and 2/1: every step down improved the corpus, so any part with a
// neighbour can anchor the layout and the rank grid is only the fallback.
const HUB_MIN_PINS = 2;
const HUB_MIN_NEIGHBOURS = 1;
// Two-terminal kinds the placement may turn end for end. Polar ones are drawn
// MIRRORED (placedShape), so the bar stays on the cathode lead.
const FLIPPABLE = new Set(['resistor', 'ldr', 'ntc', 'capacitor', 'inductor', 'fuse', 'button', 'switch', 'crystal',
  'led', 'diode', 'zener', 'polarized_cap', 'buzzer', 'piezo', 'dc_motor']);
const TREE_MAX_CROSSINGS = 1; // one crossing reads better than a net of labels (measured, stage 4e)
// In a dense hub sheet a blocked two-pin net may cross one wire rather than
// become two labels. Trunks stay crossing-free there: allowing them one cost
// 78 crossings and a label over a body for 50 fewer islands (stage 4e).
const STRICT_PAIR_CROSSINGS = 1;
const PAIR_REACH = 2 * COL_W; // dense sheets: two-pin nets this close stay copper

const SOURCE_KINDS = new Set(['vsource', 'isource', 'vcc']);
// Supply and ground posts are drawn the conventional way: as a power PORT at
// every pin on their net, never as one isolated symbol wired to everything
// through labels. Measured before this (docs/SCHEMATIC-READABILITY-PLAN.md):
// 4,011 lone VCC/GND symbols and 19,983 rail labels over 2,547 circuits, with
// ground drawn in the upper half of 1,862 sheets.
const PORT_KINDS = new Set(['vcc', 'gnd']);
// Lead names of two-terminal and discrete parts: they say which END of a
// part a pin is, not what signal the net carries.
const GENERIC_TERMINAL = /^(a|b|k|pos|neg|plus|minus|anode|cathode|collector|base|emitter|gate|drain|source|wiper|common|com|in|out|p|n|t?[12]|pin\d*|\d+|vcc|vdd|gnd|vss|v\+|v-)$/i;
// Names that state a signal's function, preferred over an MCU port name.
const FUNCTION_NAME = /^(sda|scl|sck|sclk|mosi|miso|copi|cipo|cs|ss|ce|csn|nss|tx|rx|txd|rxd|rst|reset|nreset|en|int|irq|clk|clock|data|latch|dout|din|ser|srclk|rclk|oe|we|rd|wr|ale|trigger|threshold|discharge|q\d+|d\d+|ad\d+|io\d+|db\d+|pwm|dir|step)$/i;

/**
 * @param {Array<object>} parts - circuit parts (breadboards/meters are skipped)
 * @param {Array<{id: string, terminals: Array<{part: string, terminal: string}>}>} nets
 *   The ENGINE nets — wires and breadboard strips already merged, so the
 *   schematic shows electrical truth, not drawing artifacts.
 */
export function projectSchematic(parts, nets) {
  const electrical = parts.filter(p => p.kind !== 'breadboard' && p.kind !== 'meter');
  const partById = new Map(electrical.map(p => [p.id, p]));

  // part → its nets, net → its member pins (only for known parts)
  const partNets = new Map(electrical.map(p => [p.id, new Set()]));
  const netPins = new Map();
  for (const net of nets) {
    const pins = net.terminals.filter(t => partById.has(t.part));
    if (pins.length === 0) continue;
    netPins.set(net.id, pins);
    for (const t of pins) partNets.get(t.part).add(net.id);
  }

  // Rank by BFS from sources through shared nets.
  const rank = new Map();
  const queue = [];
  for (const p of electrical) {
    if (SOURCE_KINDS.has(p.kind)) { rank.set(p.id, 0); queue.push(p.id); }
  }
  while (queue.length > 0) {
    const id = queue.shift();
    for (const netId of partNets.get(id) ?? []) {
      for (const t of netPins.get(netId) ?? []) {
        if (!rank.has(t.part)) {
          rank.set(t.part, (rank.get(id) ?? 0) + 1);
          queue.push(t.part);
        }
      }
    }
  }
  let maxRank = 0;
  for (const r of rank.values()) maxRank = Math.max(maxRank, r);
  for (const p of electrical) {
    if (!rank.has(p.id)) rank.set(p.id, maxRank + 1); // disconnected: far right
  }

  // Columns, rows within column ordered by (barycenter of neighbours, id).
  const cols = new Map();
  for (const p of electrical) {
    if (PORT_KINDS.has(p.kind)) continue;
    const c = rank.get(p.id);
    if (!cols.has(c)) cols.set(c, []);
    cols.get(c).push(p);
  }

  // A part's DECLARED terminal list and the RESOLVED NETS are two different
  // truths about the same part, and in the shipped corpus they disagree. A
  // seated MCU ships `terminals: ["pb0"]` — only the terminal an explicit wire
  // names — while its `seat.leadMap` drops 28 leads into breadboard holes, so
  // the strips resolve nets that attribute `vcc`, `avcc` and `gnd` to that same
  // part. Drawing the declared list alone renders an ATtiny88 as a one-pin
  // symbol with no supply and no ground, which is a teaching falsehood: the
  // chip is powered, and the drawing says it is not.
  //
  // Measured before this union existed: 763 connected terminals across 365 of
  // 2,098 shipped circuits had no drawn pin. The correspondence gate could not
  // see it, because it restricts the SOLVER side of the comparison to terminals
  // the projection chose to draw — so a terminal the projection omits leaves
  // both sides of the equation at once and the gate stays green. That is the
  // same shape of blind spot as the two already recorded in the audit.
  const netTerms = new Map(electrical.map(p => [p.id, new Map()]));
  for (const pins of netPins.values()) {
    for (const t of pins) {
      const m = netTerms.get(t.part);
      const lc = String(t.terminal).toLowerCase();
      if (m && !m.has(lc)) m.set(lc, t.terminal);
    }
  }
  const declaredAndWired = p => {
    const all = [...(p.terminals ?? [])];
    const seen = new Set(all.map(n => String(n).toLowerCase()));
    for (const [lc, name] of netTerms.get(p.id) ?? []) {
      if (!seen.has(lc)) { seen.add(lc); all.push(name); }
    }
    return all;
  };
  const connectedTerms = p => {
    const all = declaredAndWired(p);
    const used = all.filter(name => {
      const netId = findPinNet(nets, p.id, name);
      return netId && (netPins.get(netId) ?? []).length >= 2;
    });
    return used.length ? used : all.slice(0, 2);
  };
  // A generic box splits its pins in terminal order, first half left. The
  // hub may instead get an explicit side and row per pin (pinSides), chosen
  // so each pin faces the parts it connects to.
  const pinSides = new Map(); // partId -> Map(terminal -> {side, index}), plus .perSide
  const boxPerSide = (p, terms = connectedTerms(p)) => pinSides.get(p.id)?.perSide ?? Math.ceil(terms.length / 2);
  const boxSlot = (p, name, i, terms) => {
    const own = pinSides.get(p.id);
    const perSide = boxPerSide(p, terms);
    if (own?.has(name)) { const {side, index} = own.get(name); return {side, offset: index - (perSide - 1) / 2}; }
    return {side: i < perSide ? 'left' : 'right', offset: (i % perSide) - (perSide - 1) / 2};
  };
  const halfHeight = p => {
    const perSide = Math.max(1, boxPerSide(p));
    return Math.max(20, ((perSide - 1) * PIN_PITCH) / 2 + 16);
  };
  const rowOf = new Map();
  const layoutCol = new Map();
  const flipped = new Set(); // two-terminal parts drawn right-to-left
  let hubPlaced = false;
  const hubPinY = new Map(); // netId -> {y, hub}: the hub's pin row on that net
  // A graph rank can contain dozens of parallel LEDs, bus devices or display
  // segments. One unbounded rank column produced 390×3356 schematics which
  // looked empty at fit scale and were impractical to pan. Preserve rank
  // order, but wrap large ranks into adjacent visual columns.
  // Eight also matches common 8-bit buses/LED banks, keeping one logical
  // bank in one column instead of splitting it 6+2 and making unrelated
  // horizontal nets appear as a daisy chain.
  const maxRows = Math.max(8, Math.ceil(Math.sqrt(Math.max(1, electrical.length) * 1.5)));
  let nextLayoutCol = 0;
  for (const c of [...cols.keys()].sort((a, b) => a - b)) {
    const members = cols.get(c);
    const bary = (p) => {
      let sum = 0, n = 0;
      for (const netId of partNets.get(p.id)) {
        for (const t of netPins.get(netId)) {
          if (t.part !== p.id && rowOf.has(t.part)) { sum += rowOf.get(t.part); n++; }
        }
      }
      return n > 0 ? sum / n : Number.POSITIVE_INFINITY;
    };
    members.sort((a, b) => (bary(a) - bary(b)) || a.id.localeCompare(b.id));
    let subcol = 0;
    let rowsInSubcol = 0;
    let subcolHeight = 0;
    for (const p of members) {
      const itemHeight = halfHeight(p) * 2 + SYMBOL_GAP_Y;
      if (rowsInSubcol > 0 && (rowsInSubcol >= maxRows || subcolHeight + itemHeight > 820)) {
        subcol++;
        rowsInSubcol = 0;
        subcolHeight = 0;
      }
      layoutCol.set(p.id, nextLayoutCol + subcol);
      rowOf.set(p.id, rowsInSubcol++);
      subcolHeight += itemHeight;
    }
    nextLayoutCol += subcol + 1;
  }

  // A fixed 110px row only works for two-pin parts. A DIP with twenty
  // connected pins is roughly 180px tall, so neighbouring packages used to
  // overlap before routing even began. Pack each visual column using the
  // actual connected-pin height instead.
  const yOf = new Map();
  const visualCols = new Map();
  for (const p of electrical) {
    const col = layoutCol.get(p.id);
    if (!visualCols.has(col)) visualCols.set(col, []);
    visualCols.get(col).push(p);
  }
  for (const members of visualCols.values()) {
    members.sort((a, b) => rowOf.get(a.id) - rowOf.get(b.id));
    let cursor = MARGIN_Y;
    for (const p of members) {
      const half = halfHeight(p);
      yOf.set(p.id, cursor + half);
      cursor += half * 2 + SYMBOL_GAP_Y;
    }
  }

  // The hub's pins face their parts. Sub-circuits hanging off the hub (parts
  // joined to each other by signal nets, not through the hub) keep all their
  // hub pins on ONE side, largest first onto the emptier side; a supply pin
  // goes top (VCC) or bottom (GND) of the emptier side, where its port glyph
  // points away from the box. Within a side, original terminal order.
  const assignHubSides = (h, terms) => {
    const supplyOf = (netId) => {
      const pins = netPins.get(netId) ?? [];
      if (pins.some(t => partById.get(t.part)?.kind === 'gnd' || /^(gnd\d*|vss)$/i.test(t.terminal))) return 'gnd';
      if (pins.some(t => partById.get(t.part)?.kind === 'vcc' || /^(vcc|vdd|5v|3v3)$/i.test(t.terminal))) return 'vcc';
      // A battery's + rail is the supply too: its pin belongs on top, with
      // the source hanging off it, not inside a signal group.
      const src = (t) => SOURCE_KINDS.has(partById.get(t.part)?.kind) || partById.get(t.part)?.kind === 'battery';
      if (pins.some(t => src(t) && /^(pos|plus|\+|p)$/i.test(t.terminal))) return 'vcc';
      if (pins.some(t => src(t) && /^(neg|minus|-|n)$/i.test(t.terminal))) return 'gnd';
      return null;
    };
    const comp = new Map();
    const signalNeighbours = (id) => {
      const out = [];
      for (const netId of partNets.get(id) ?? []) {
        if (supplyOf(netId)) continue;
        for (const t of netPins.get(netId) ?? []) if (t.part !== id && t.part !== h.id) out.push(t.part);
      }
      return out;
    };
    for (const p of electrical) {
      if (p.id === h.id || comp.has(p.id) || PORT_KINDS.has(p.kind)) continue;
      const stack = [p.id]; comp.set(p.id, p.id);
      while (stack.length) for (const n of signalNeighbours(stack.pop())) {
        if (!comp.has(n) && !PORT_KINDS.has(partById.get(n)?.kind)) { comp.set(n, p.id); stack.push(n); }
      }
    }
    const groups = new Map(); // key -> terms
    const vcc = [], gnd = [];
    terms.forEach(name => {
      const netId = findPinNet(nets, h.id, name);
      const sup = netId ? supplyOf(netId) : null;
      if (sup === 'vcc') { vcc.push(name); return; }
      if (sup === 'gnd') { gnd.push(name); return; }
      const other = (netPins.get(netId) ?? []).find(t => t.part !== h.id && comp.has(t.part));
      const key = other ? comp.get(other.part) : `pin:${name}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(name);
    });
    const left = [], right = [];
    const order = [...groups.values()].sort((a, b) => b.length - a.length || terms.indexOf(a[0]) - terms.indexOf(b[0]));
    for (const g of order) (left.length <= right.length ? left : right).push(...g);
    const byTerm = (a, b) => terms.indexOf(a) - terms.indexOf(b);
    // keep each side in original order, groups contiguous by first terminal
    const sortSide = (side) => {
      const gs = order.filter(g => side.includes(g[0])).sort((a, b) => byTerm(a[0], b[0]));
      return gs.flat();
    };
    const L = sortSide(left), R = sortSide(right);
    for (const name of vcc) (L.length <= R.length ? L : R).unshift(name);
    for (const name of gnd) (L.length <= R.length ? L : R).push(name);
    // Facing pin names share one row of the box: at the smallest pin-name
    // size a row holds 16 characters (see pinNameSize). A pair longer than
    // that (555: threshold + discharge) moves the right one down a row.
    for (let i = 0; i < Math.min(L.length, R.length); i++) {
      if (L[i] != null && R[i] != null && String(L[i]).length + String(R[i]).length > 16) R.splice(i, 0, null);
    }
    const m = new Map();
    L.forEach((name, index) => { if (name != null) m.set(name, {side: 'left', index}); });
    R.forEach((name, index) => { if (name != null) m.set(name, {side: 'right', index}); });
    m.perSide = Math.max(1, L.length, R.length);
    pinSides.set(h.id, m);
  };

  // ── Placement by topology: hub and spokes ────────────────────────────────
  // Most shipped circuits are one MCU (or one big IC) with peripherals hung
  // off its pins. The rank grid above cannot spread that star: every
  // peripheral is one hop from the source, so they all land in one or two
  // columns and their wires cross the sheet. Here the hub sits in the
  // middle; each peripheral branch goes on the side of the hub pin it
  // connects to, at that pin's height, and a branch's deeper parts continue
  // outward in line with their parent, so a chain reads straight.
  // Supply nets do not join a branch (they are drawn as ports).
  const isSupplyLike = (netId) => (netPins.get(netId) ?? []).some(t =>
    ['gnd', 'vcc'].includes(partById.get(t.part)?.kind) || /^(gnd|vcc|5v|3v3|vdd|vss)$/i.test(t.terminal));
  {
    const placeable = electrical.filter(p => !PORT_KINDS.has(p.kind));
    const neighbours = (id) => {
      const out = new Set();
      for (const netId of partNets.get(id) ?? []) {
        if (isSupplyLike(netId)) continue;
        for (const t of netPins.get(netId) ?? []) {
          if (t.part !== id && !PORT_KINDS.has(partById.get(t.part)?.kind)) out.add(t.part);
        }
      }
      return out;
    };
    let hub = null;
    for (const p of placeable) {
      const n = connectedTerms(p).length;
      if (n < HUB_MIN_PINS || neighbours(p.id).size < HUB_MIN_NEIGHBOURS) continue;
      // Ties go to a source, then to the lower id: a battery loop is drawn
      // the textbook way, source on the left and the chain to its right.
      const src = SOURCE_KINDS.has(p.kind) || p.kind === 'battery';
      // Next tie-break: the part that declares more terminals (an Arduino
      // over a 4-pin I2C display wired to the same four nets).
      const decl = declaredAndWired(p).length;
      const better = !hub || n > hub.n || (n === hub.n && (src !== hub.src ? src
        : decl !== hub.decl ? decl > hub.decl : p.id < hub.p.id));
      if (better) hub = {p, n, src, decl};
    }
    if (hub) {
      hubPlaced = true;
      const h = hub.p;
      const terms = connectedTerms(h);
      if (!hub.src && terms.length > 2 && !shapeFor(h.kind, h.params ?? {})) assignHubSides(h, terms);
      const hubY = MARGIN_Y + halfHeight(h);
      const pinOf = new Map(); // net -> {side, y} of the hub's first pin on it
      terms.forEach((name, i) => {
        const netId = findPinNet(nets, h.id, name);
        if (!netId || pinOf.has(netId)) return;
        const slot = terms.length <= 2 ? {side: i === 0 ? 'left' : 'right', offset: 0} : boxSlot(h, name, i, terms);
        const {side, offset} = slot;
        // A source hub keeps the textbook convention: source on the left,
        // everything to its right. Measured cost against no source rule:
        // 8 fewer defect-free drawings, 14 more crossings (ledger, stage 4).
        pinOf.set(netId, {side: hub.src ? 'right' : side, y: hubY + offset * PIN_PITCH});
        hubPinY.set(netId, {y: hubY + offset * PIN_PITCH, hub: h.id});
      });
      // Depth from the hub, and for each part the hub pin it hangs from and
      // the parent it continues.
      const depth = new Map([[h.id, 0]]);
      const attach = new Map();
      const parent = new Map();
      const queue = [];
      for (const [netId, pin] of [...pinOf.entries()].sort((a, b) => a[1].y - b[1].y)) {
        if (isSupplyLike(netId)) continue;
        for (const t of netPins.get(netId) ?? []) {
          const q = partById.get(t.part);
          if (!q || q.id === h.id || PORT_KINDS.has(q.kind) || depth.has(q.id)) continue;
          depth.set(q.id, 1); attach.set(q.id, pin); queue.push(q.id);
        }
      }
      while (queue.length) {
        const id = queue.shift();
        for (const n of [...neighbours(id)].sort()) {
          if (depth.has(n)) continue;
          depth.set(n, depth.get(id) + 1); attach.set(n, attach.get(id)); parent.set(n, id);
          queue.push(n);
        }
      }
      const reached = placeable.filter(p => depth.has(p.id) && p.id !== h.id);
      const maxDepth = side => Math.max(0, ...reached.filter(p => attach.get(p.id).side === side).map(p => depth.get(p.id)));
      const hubCol = maxDepth('left');
      const colOf = (p) => hubCol + (attach.get(p.id).side === 'left' ? -1 : 1) * depth.get(p.id);
      const newCol = new Map([[h.id, hubCol]]);
      const newY = new Map([[h.id, hubY]]);
      // Each column keeps its occupied spans. A part goes to the free spot
      // CLOSEST to its target height, above or below, not merely under the
      // last part placed: with a top-down cursor, a resistor whose LED sat
      // half-way down a busy sheet landed a screen below it and the pair
      // became two labels (pc109: led_addr0 / rla0).
      const used = new Map(); // column -> [[top, bottom]] incl. the gap
      const occupy = (col, top, bottom) => {
        if (!used.has(col)) used.set(col, []);
        used.get(col).push([top, bottom]);
      };
      occupy(hubCol, hubY - halfHeight(h) - SYMBOL_GAP_Y / 2, hubY + halfHeight(h) + SYMBOL_GAP_Y / 2);
      const freeAt = (col, y, half) => (used.get(col) ?? []).every(([t, b]) =>
        y + half + SYMBOL_GAP_Y / 2 <= t || y - half - SYMBOL_GAP_Y / 2 >= b);
      const place = (p, col, target) => {
        const half = halfHeight(p);
        const lo = MARGIN_Y + half;
        const want = Math.max(lo, target);
        let y = want;
        if (!freeAt(col, y, half)) {
          // candidates: just above or just below each occupied span
          const cands = [];
          for (const [t, b] of used.get(col) ?? []) {
            cands.push(t - SYMBOL_GAP_Y / 2 - half, b + SYMBOL_GAP_Y / 2 + half);
          }
          y = cands.filter(c => c >= lo && freeAt(col, c, half))
            .sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b)[0];
        }
        newCol.set(p.id, col); newY.set(p.id, y);
        occupy(col, y - half - SYMBOL_GAP_Y / 2, y + half + SYMBOL_GAP_Y / 2);
      };
      const order = [...reached].sort((a, b) => depth.get(a.id) - depth.get(b.id) ||
        attach.get(a.id).y - attach.get(b.id).y || a.id.localeCompare(b.id));
      for (const p of order) {
        const target = parent.has(p.id) ? newY.get(parent.get(p.id)) : attach.get(p.id).y;
        place(p, colOf(p), target);
        // A non-polar two-terminal part turns its hub-facing lead toward the
        // hub, so the chain reads straight instead of looping round itself.
        if (FLIPPABLE.has(p.kind)) {
          const ts = connectedTerms(p);
          if (ts.length === 2) {
            const from = parent.get(p.id) ?? h.id;
            // The lead on the SIGNAL net shared with the parent: both leads
            // of an LDR can meet the hub, one of them on its supply rail.
            const facing = ts.findIndex(name => {
              const netId = findPinNet(nets, p.id, name);
              return !isSupplyLike(netId) && (netPins.get(netId) ?? []).some(t => t.part === from);
            });
            const want = attach.get(p.id).side === 'right' ? 0 : 1; // index of the lead on the hub side
            if (facing >= 0 && facing !== want) flipped.add(p.id);
          }
        } else {
          // A part with fixed lead positions (a transistor's base left,
          // collector and emitter right) turns the same way when the lead
          // toward its parent is on the far side: on the hub's left a
          // driver transistor's base faces the hub and its collector the
          // motor and diode beyond it, instead of both leaving as labels
          // (arduino-sk-p10-zoetrope).
          // Only on the hub's left: on its right the part already faces it
          // the textbook way, and turning by whichever lead meets the
          // parent flipped half of a column of transistors (8 crossings in
          // lab-transistor-two-diodes).
          const anchors = shapeFor(p.kind, p.params ?? {})?.anchors;
          if (anchors && attach.get(p.id).side === 'left') {
            const from = parent.get(p.id) ?? h.id;
            const facing = connectedTerms(p).find(name => {
              const netId = findPinNet(nets, p.id, name);
              return !isSupplyLike(netId) && (netPins.get(netId) ?? []).some(t => t.part === from);
            });
            const side = facing != null ? anchors[String(facing).toLowerCase()]?.side : null;
            const want = attach.get(p.id).side === 'right' ? 'left' : 'right';
            if ((side === 'left' || side === 'right') && side !== want) flipped.add(p.id);
          }
        }
      }
      // Parts the hub never reaches (other sub-circuits, parts tied only by
      // supply): the rank grid's own order, in columns right of everything.
      const rest = placeable.filter(p => !newCol.has(p.id));
      if (rest.length) {
        const base = Math.max(...newCol.values()) + 1;
        const restCols = [...new Set(rest.map(p => layoutCol.get(p.id)))].sort((a, b) => a - b);
        for (const p of rest.sort((a, b) => rowOf.get(a.id) - rowOf.get(b.id))) {
          place(p, base + restCols.indexOf(layoutCol.get(p.id)), MARGIN_Y);
        }
      }
      layoutCol.clear(); yOf.clear();
      for (const [id, col] of newCol) layoutCol.set(id, col);
      for (const [id, y] of newY) yOf.set(id, y);
    }
  }

  // Every other generic box gets its pin sides from where its partners
  // were placed: a pin faces the column its partner sits in, and each side
  // runs top to bottom in the partners' order. In terminal order a seven-
  // segment display's a..d sat left and e..g right while every resistor
  // they drive sat to its right: 11 crossings in a sheet that needs none.
  // The box keeps its height (each side holds at most its old count), so
  // nothing placed around it moves.
  for (const p of electrical) {
    if (pinSides.has(p.id) || !layoutCol.has(p.id) || PORT_KINDS.has(p.kind)) continue;
    if (shapeFor(p.kind, p.params ?? {})) continue;
    const terms = connectedTerms(p);
    if (terms.length < 3) continue;
    const col = layoutCol.get(p.id), y0 = yOf.get(p.id) ?? 0;
    // A side holds half the pins, unless the column has room for the box
    // to grow to all of them: an 8x8 matrix left of its MCU, every pin
    // wired to it, put its rows on the far side as six labels
    // (blinkenrocket-pendant).
    const halfFor = (perSide) => Math.max(20, ((perSide - 1) * PIN_PITCH) / 2 + 16);
    const roomFor = (perSide) => !electrical.some(o => o.id !== p.id && layoutCol.get(o.id) === col &&
      yOf.has(o.id) && Math.abs(yOf.get(o.id) - y0) < halfHeight(o) + halfFor(perSide) + SYMBOL_GAP_Y);
    const cap = roomFor(terms.length) ? terms.length : Math.ceil(terms.length / 2);
    const info = terms.map((name, i) => {
      const netId = findPinNet(nets, p.id, name);
      const supply = netId && isSupplyLike(netId);
      let pull = 0, ys = [];
      // A supply pin is drawn as a port glyph: where the other ends of its
      // rail sit says nothing about which side it should face.
      if (!supply) for (const t of netPins.get(netId) ?? []) {
        if (t.part === p.id || !layoutCol.has(t.part)) continue;
        const dc = layoutCol.get(t.part) - col;
        pull += Math.sign(dc);
        // The hub's own pin row, not its centre: a box beside an MCU then
        // runs in the MCU's pin order (crossings 558 -> 468, stage 4g).
        const hp = hubPinY.get(netId);
        ys.push(hp && hp.hub === t.part ? hp.y : (yOf.get(t.part) ?? y0));
      }
      const y = ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : y0;
      return {name, i, supply, pull, y};
    });
    if (info.every(t => t.pull === 0)) continue; // nothing to face: keep terminal order
    const L = [], R = [];
    // strongest preferences first, so overflow pushes the weakest across
    for (const t of [...info].sort((a, b) => a.supply - b.supply || Math.abs(b.pull) - Math.abs(a.pull) || a.i - b.i)) {
      let side = t.pull < 0 ? L : t.pull > 0 ? R : (L.length <= R.length ? L : R);
      if (side.length >= cap) side = side === L ? R : L;
      side.push(t);
    }
    const supplyRank = (t) => !t.supply ? 1 : /^(gnd\d*|vss|neg|minus|-)$/i.test(t.name) ? 2 : 0;
    const sortSide = (side) => side.sort((a, b) => supplyRank(a) - supplyRank(b) || a.y - b.y || a.i - b.i);
    sortSide(L); sortSide(R);
    const m = new Map();
    L.forEach((t, index) => m.set(t.name, {side: 'left', index}));
    R.forEach((t, index) => m.set(t.name, {side: 'right', index}));
    m.perSide = Math.max(1, L.length, R.length);
    pinSides.set(p.id, m);
  }

  // Symbols with pin geometry: 2-pin parts run left→right; more pins split
  // across the two sides in terminal order.
  //
  // ONLY CONNECTED terminals get pins. A DIP-40 MCU on a bench uses three
  // of its forty terminals; laying out all forty spread its connection
  // points ±170px beyond the little box — wires attached to invisible
  // spots far outside the symbol (and above the canvas), which read as
  // "the chip is connected to nothing" (owner screenshots, 2026-08-10).
  // ── pin names must not collide, and the box cannot always grow ──────────
  //
  // A labelled box is 52px wide (±26) and its pin names are drawn INWARD from
  // ±22, left-anchored on the left side and right-anchored on the right. Two
  // long names facing each other across one row therefore meet in the middle
  // and neither can be read — which loses the one thing the labelled box
  // exists to provide. Measured over 2,098 shipped circuits: 105 such pairs,
  // in three kinds (555 ×57, rgb_led ×28, relay ×20).
  //
  // Widening the box is the conventional answer and is not available here:
  // the worst pair (`trigger` + `discharge`, sixteen characters) needs an
  // inset of 31.2px while the PINS sit at 30, so a box wide enough to hold
  // the names would swallow its own pins, and pushing the pins out moves the
  // routing band that COL_W/PIN_HALF/BAND are all derived from.
  //
  // So the NAMES shrink instead, per symbol, only as far as that symbol needs
  // and never below PIN_NAME_MIN. At the floor a row can hold 44/(0.6·4.5) ≈
  // 16 characters, which covers the widest pair in the corpus with 0.4px to
  // spare. A symbol that needs less keeps more: the median case lands at
  // 5.2px, not at the floor. If a future part needs MORE than the floor
  // allows, the corpus gate says so rather than the drawing silently
  // overlapping again.
  //
  // TEXT_ADVANCE duplicates a constant in scripts/schematic-audit.mjs on
  // purpose: the audit measures this drawing with its own copy, so if the two
  // ever disagree the gate goes red instead of the fix and the check agreeing
  // with each other about a model neither of them checks.
  const TEXT_ADVANCE = 0.6;      // monospace advance, em per character
  const PIN_NAME_SIZE = 6.5;
  const PIN_NAME_MIN = 4.5;
  const PIN_NAME_INSET = 22;     // where a name starts, measured from the symbol centre
  const pinNameSize = (pins) => {
    const byRow = new Map();
    for (const pin of pins) {
      const k = Math.round(pin.y);
      if (!byRow.has(k)) byRow.set(k, {left: 0, right: 0});
      const row = byRow.get(k);
      const chars = String(pin.name ?? '').length;
      if (pin.side === 'left') row.left = Math.max(row.left, chars);
      else row.right = Math.max(row.right, chars);
    }
    let size = PIN_NAME_SIZE;
    for (const {left, right} of byRow.values()) {
      if (!left || !right) continue;                 // one side only: nothing to meet
      const chars = left + right;
      if (!chars) continue;
      // Both names together may span at most 2 · PIN_NAME_INSET, less a 1px
      // margin: at exactly 2 · INSET the two boxes TOUCH, which the detector
      // (a strict overlap) forgives and a reader does not.
      const fits = (2 * PIN_NAME_INSET - 1) / (TEXT_ADVANCE * chars);
      if (fits < size) size = fits;
    }
    return Math.max(PIN_NAME_MIN, Math.min(PIN_NAME_SIZE, size));
  };

  const symbols = [];
  for (const p of electrical) {
    if (PORT_KINDS.has(p.kind)) continue;
    const col = layoutCol.get(p.id);
    const row = rowOf.get(p.id);
    const x = MARGIN_X + col * COL_W;
    const y = yOf.get(p.id) ?? (MARGIN_Y + row * ROW_H);
    // ONE definition of "which terminals get pins", shared with halfHeight
    // above. It used to be written twice; two copies of a rule are two rules.
    const terms = connectedTerms(p);
    const perSide = boxPerSide(p, terms);
    const art = flipped.has(p.id) ? mirrorShape(shapeFor(p.kind, p.params ?? {})) : shapeFor(p.kind, p.params ?? {});
    const layOut = (useAnchors) => terms.map((name, i) => {
      const anchor = useAnchors ? art?.anchors?.[String(name).toLowerCase()] : null;
      if (anchor) {
        return {
          name,
          netId: findPinNet(nets, p.id, name),
          side: anchor.side,
          x: x + anchor.x,
          y: y + anchor.y,
        };
      }
      let side, offset;
      if (terms.length <= 2) {
        side = (i === 0) !== flipped.has(p.id) ? 'left' : 'right';
        offset = 0;
      } else {
        ({side, offset} = boxSlot(p, name, i, terms));
      }
      const netId = findPinNet(nets, p.id, name);
      return {
        name,
        netId,
        side,
        x: x + (side === 'left' ? -PIN_HALF : PIN_HALF),
        y: y + offset * PIN_PITCH,
      };
    });
    // Artwork is used only if it REACHES every pin. A symbol description
    // carries its leads at fixed local coordinates; the projection places
    // pins on its own grid, and the two coincide only for a two-terminal
    // part with leads at y=0 or where the art declares `anchors`. Where they
    // do not, the drawing lands a wire on blank space beside the part —
    // measured at 403 pins across 109 shipped circuits — so the labelled
    // generic box takes over, which draws a lead to every pin by
    // construction. See artReachesPins in schematic-symbols.js.
    let pins = layOut(true);
    const generic = !art || !artReachesPins(art, pins.map(pin => ({x: pin.x - x, y: pin.y - y})));
    if (generic && art) pins = layOut(false);
    symbols.push({
      id: p.id, kind: p.kind, label: p.declName || p.id,
      params: p.params ?? {}, col, row, x, y, pins,
      pinsPerSide: perSide, generic, ...(pinSides.has(p.id) ? {pinLayout: true} : {}), ...(flipped.has(p.id) ? {flipped: true} : {}),
      pinNameSize: generic ? pinNameSize(pins) : PIN_NAME_SIZE,
    });
  }

  // Implicit ground: if there is no explicit GND post, the negative terminal
  // of the first voltage source is the reference node. The schematic must show
  // that fact instead of silently dropping the ground symbol.
  const hasExplicitGround = electrical.some(p => p.kind === 'gnd');
  let implicitGroundNetId = null;
  if (!hasExplicitGround) {
    for (const net of nets) {
      if (net.terminals.some(t => t.terminal === 'neg' &&
          electrical.some(p => p.id === t.part && p.kind === 'vsource'))) {
        implicitGroundNetId = net.id;
        break;
      }
    }
  }

  // Net routing: every trunk lives in a GAP between symbol columns, never
  // inside one — a trunk snapped to a pin midpoint used to run straight
  // through neighbouring symbols, and two nets in the same band drew as
  // near-parallel lines 8px apart that read as one blurred wire (owner
  // screenshots, 2026-08-10). Nets sharing a gap fan out on an even grid.
  const wires = [];
  const junctions = [];
  const netLabels = [];
  // A label's TEXT is opaque ink, and it is placed DURING routing, so a route
  // committed later can land on a text that was already drawn. The leader
  // never had this problem because it is registered as a conductor and later
  // routes avoid it; the text was registered as nothing at all. Boxes
  // accumulate here and the router treats a foreign net's text like a symbol
  // body — something to route around rather than through.
  const labelBoxes = [];
  // A symbol's own text -- its name above, its value below -- is ink a net
  // label must not land on. Seeded here with no net, so every label avoids
  // it; the geometry mirrors schematic-svg.js (name 9px at labelY, value 8px
  // at +19 for art that shows one). Measured before: a net label THRESHOLD
  // on the 555's name in pc58-555-audio-pulse. ROUTES ignore these boxes
  // (symText): dodging a name cost 773 islands and 743 broken pairs, a wire
  // lost to save a word. Names move off copper after routing instead.
  for (const sym of symbols) {
    const art = sym.generic ? null : placedShape(sym);
    let nameY = -24;
    if (!art) {
      const perSide = Math.max(1, sym.pinsPerSide || Math.ceil((sym.pins || []).length / 2));
      nameY = Math.min(nameY, -Math.max(20, ((perSide - 1) * PIN_PITCH) / 2 + 16) - 6);
    }
    const nameW = TEXT_ADVANCE * 9 * String(sym.label || '').length;
    labelBoxes.push({netId: null, symText: true, left: sym.x - nameW / 2, right: sym.x + nameW / 2,
      top: sym.y + nameY - 7, bottom: sym.y + nameY + 2});
    if (art?.value) {
      labelBoxes.push({netId: null, symText: true, left: sym.x - 14, right: sym.x + 14,
        top: sym.y + 19 - 6, bottom: sym.y + 19 + 2});
    }
  }
  const netIds = [...netPins.keys()].sort();
  const supplyKindOf = (netId) => {
    if (netId === implicitGroundNetId) return 'gnd';
    const terms = netPins.get(netId) || [];
    if (terms.some(t => partById.get(t.part)?.kind === 'gnd' || /^gnd$/i.test(t.terminal))) return 'gnd';
    if (terms.some(t => partById.get(t.part)?.kind === 'vcc' || /^(vcc|5v|3v3)$/i.test(t.terminal))) return 'vcc';
    return null;
  };
  const isSupplyNet = (netId) => supplyKindOf(netId) !== null;
  // First pass: pick each net's gap (between column g-1 and g).
  const routed = [];
  const gapUse = new Map(); // gap index → nets in it
  for (const netId of netIds) {
    const pins = [];
    for (const s of symbols) {
      for (const pin of s.pins) if (pin.netId === netId) pins.push(pin);
    }
    // A supply net is drawn as ports, so ONE drawn pin on it is still a
    // connection: its partner is the rail, which is no longer a symbol.
    const supply = isSupplyNet(netId);
    if (pins.length < (supply ? 1 : 2)) continue;
    if (supply && (netPins.get(netId) ?? []).length < 2 && netId !== implicitGroundNetId) continue;
    const midX = (Math.min(...pins.map(p => p.x)) + Math.max(...pins.map(p => p.x))) / 2;
    // Gap g sits at MARGIN_X + g*COL_W - COL_W/2; choose the nearest.
    const gap = Math.max(0, Math.round((midX - MARGIN_X + COL_W / 2) / COL_W));
    if (!supply) {
      if (!gapUse.has(gap)) gapUse.set(gap, []);
      gapUse.get(gap).push(netId);
    }
    routed.push({ netId, pins, gap });
  }
  // Dense digital machines become less truthful, not more, when every bus
  // bit is drawn as a full-height trunk. Conventional schematics use repeated
  // net labels for exactly this case. Small teaching circuits retain direct
  // wires; dense circuits get short labelled stubs with stable N01... names.
  // Supply nets are ports, not trunks, so they do not make a drawing dense.
  const trunked = routed.filter(r => !isSupplyNet(r.netId));
  const pinCount = trunked.reduce((n, r) => n + r.pins.length, 0);
  const dense = trunked.length > 18 || pinCount > 52;
  // A dense sheet placed around a hub keeps its copper where copper is
  // clean: a trunk that would cross another net is labelled instead
  // (strictTrunks), rather than labelling every net up front.
  const strictTrunks = dense && hubPlaced;
  const labelledRouting = dense && !strictTrunks;
  const netName = (r, index) => {
    const kind = supplyKindOf(r.netId);
    if (kind === 'gnd') return 'GND';
    if (kind === 'vcc') return 'VCC';
    return `N${String(index + 1).padStart(2, '0')}`;
  };
  // A label text IS the connection when routing falls back to labels: a
  // reader has nothing else to go on. So the text must identify the net
  // uniquely. netName's GND/VCC heuristics are not injective — a board with
  // a power switch has VBUS and VSYS nets that both look like "VCC", and
  // drawing both as "VCC" renders the switch shorted. Disambiguate the
  // second and later claimants; the first keeps the plain name, so circuits
  // without a collision render byte-identically.
  // A signal net is named from its PINS, the way a person labels one: SDA,
  // CLK, Q3, D13 -- not N04, which tells a reader nothing. Measured at the
  // pinned corpus: 6,525 nets were drawn as N0x, almost all carrying a pin
  // name that says what they are. Two-terminal lead names (a, b, anode, ...)
  // are not signal names. Protocol/function names outrank MCU port names.
  // A name two nets would share (1Y on two 74xx chips) is qualified by its
  // part (ic2.1Y) on every claimant, never suffixed into a different-looking
  // pin name (1Y2). N0x remains only for nets with no usable pin name.
  const signalCandidate = (r) => {
    let best = null;
    for (const t of netPins.get(r.netId) || []) {
      const name = String(t.terminal);
      if (GENERIC_TERMINAL.test(name)) continue;
      // A single letter (a seven-segment's `d`) names a lead, not a signal:
      // it ranks below a port name such as D3.
      const rank = FUNCTION_NAME.test(name) ? 0 : name.length > 1 ? 1 : 2;
      const part = partById.get(t.part);
      const width = part ? declaredAndWired(part).length : 99;
      const cand = { text: name.toUpperCase(), part: part?.declName || t.part, rank, width };
      if (!best || rank < best.rank || (rank === best.rank && (width < best.width
          || (width === best.width && cand.text < best.text)))) best = cand;
    }
    return best;
  };
  const routeName = new Map(); // netId -> label text
  {
    const signal = new Map();   // netId -> candidate
    const claims = new Map();   // text -> claimant count
    for (const r of routed) {
      if (supplyKindOf(r.netId)) continue;
      const c = signalCandidate(r);
      if (!c) continue;
      signal.set(r.netId, c);
      claims.set(c.text, (claims.get(c.text) ?? 0) + 1);
    }
    const used = new Map(); // text -> how many nets have claimed it
    for (const [i, r] of routed.entries()) {
      const c = signal.get(r.netId);
      const base = c ? (claims.get(c.text) > 1 ? `${c.part}.${c.text}` : c.text) : netName(r, i);
      const seen = used.get(base) ?? 0;
      used.set(base, seen + 1);
      routeName.set(r.netId, seen === 0 ? base : `${base}${seen + 1}`);
    }
  }
  // A label's LEADER is drawn in the same stroke as copper, so it obeys the
  // same rule: it may cross another net's conductor and must not touch one. It
  // used to be neither checked nor registered, so a route could end exactly on
  // one — 43 of 2,098 circuits, e.g. in 46-port-overcurrent net b40's wire
  // ended at (305,117), which is a point on net b27's VCC leader spanning
  // x=300..313 at y=117. Shorten the leader until it is clear; the text
  // follows it, and a leader is only there to join a pin to its own text.
  // Short first: a leader is only there to join a pin to its own text, and
  // the shortest clear one is the tidiest. The two LONG candidates are tried
  // last and exist for one measured case — a foreign trunk parked ~17px out
  // sits inside the reach of every short length, and a vertical nudge cannot
  // help because the trunk spans the whole column. Reaching PAST it puts the
  // text in clear space; the leader then crosses that trunk, which is a
  // legal X crossing and what the contact rule has always allowed.
  const LEADER_LENGTHS = [13, 10, 8, 6, 4, 18, 22];
  // The text may also be nudged along the leader's PERPENDICULAR when no
  // leader length puts it in clear space. A label is read by its proximity to
  // its own pin, and 7px against an 18px pin pitch keeps that unambiguous
  // while moving the glyphs off another net's wire. Zero first, so a drawing
  // that needs no nudge renders byte-identically.
  const LABEL_NUDGES = [0, -7, 7, -12, 12];
  const LABEL_TEXT_SIZE = 6.5;
  const labelPin = (r, text, pin, port = null) => {
    const vectors = {
      left: [-1, 0, 'end'], right: [1, 0, 'start'],
      top: [0, -1, 'middle'], bottom: [0, 1, 'middle'],
    };
    const primary = vectors[pin.side] || vectors.right;
    // The pin's OTHER side, as a last resort. A pin points AWAY from its
    // symbol, so the flip points the label back INTO it — which is why the
    // flipped candidates carry a clearance test the primary ones never
    // needed: the leader and the text must clear every symbol BODY as well as
    // foreign copper. Without that, flipping would trade a label lying on
    // another net's wire for a label lying across a chip, and call it
    // progress. (Label text over a body is its own defect and measured
    // separately: 8 occurrences across the corpus before this change, in
    // char_lcd_i2c and lm358, none of them caused here.)
    const flipped = [-primary[0], -primary[1],
      primary[2] === 'end' ? 'start' : primary[2] === 'start' ? 'end' : primary[2]];
    // Measured: for the eight cases this exists for, the straight flip NEVER
    // lands. The pin is 30px from its symbol centre and the body reaches 26,
    // so a flipped leader crosses the body at every length but the shortest,
    // and at the shortest the TEXT lands on the body instead. So the search
    // also goes round the pin rather than only through it: up and down are
    // the other two sides available, they are already in `vectors`, and they
    // clear the body by leaving the row entirely. Same rule as the flip —
    // any direction that is not the pin's own must clear the body.
    const AROUND = [flipped, vectors.top, vectors.bottom];
    // A leader's free end with foreign copper just beyond it reads as the
    // leader running on into that wire.
    const endNearForeign = (e, netId) => allConductors.some(o => o.netId !== netId &&
      o.netId !== SYMBOL_NET && e.x >= o.x1 - LEADER_END_CLEARANCE && e.x <= o.x2 + LEADER_END_CLEARANCE &&
      e.y >= o.y1 - LEADER_END_CLEARANCE && e.y <= o.y2 + LEADER_END_CLEARANCE);
    // Text over text is unreadable whichever net each belongs to. Pin names
    // made labels longer (ic2.1Y vs N04), and nothing had checked this:
    // 122 overlaps across 33 circuits appeared the moment names grew.
    const boxHitsLabel = (bx) => labelBoxes.some(o =>
      bx.x1 < o.right && o.left < bx.x2 && bx.y1 < o.bottom && o.top < bx.y2);
    const crossesAnyBody = (a, b) => symbols.some(sym => segmentCrossesBody(a, b, bodyBounds(sym)));
    const boxCrossesAnyBody = (bx) => symbols.some(sym => {
      const box = bodyBounds(sym);
      return bx.x1 < box.right && box.left < bx.x2 && bx.y1 < box.bottom && box.top < bx.y2;
    });
    const [dx, dy, anchor] = primary;
    // The drawn text box, for a given leader length and perpendicular nudge.
    // Mirrors what both renderers emit: monospace at LABEL_TEXT_SIZE, the
    // anchor deciding which edge `x` is, and 0.7em of cap height above the
    // baseline.
    const textBox = (len, nudge, [vx, vy, va]) => {
      const tx = pin.x + vx * (len + 3) + (vy === 0 ? 0 : nudge);
      const ty = pin.y + vy * (len + 3) + (vy === 0 ? 2.5 + nudge : (vy < 0 ? -2 : 7));
      const w = TEXT_ADVANCE * LABEL_TEXT_SIZE * String(text).length;
      // Ascenders to 0.75em above the baseline, descenders (g, y, p) to
      // 0.2em below it. With cap height only and no descent, ROW5 and
      // dis2.COL7 sat 0.5 px apart by this box and touched on screen
      // (17 text-on-text overlaps, all of this kind).
      const x1 = va === 'end' ? tx - w : va === 'middle' ? tx - w / 2 : tx;
      return {x: tx, y: ty, x1, x2: x1 + w, y1: ty - 0.75 * LABEL_TEXT_SIZE, y2: ty + 0.2 * LABEL_TEXT_SIZE};
    };
    // Primary direction first and unchanged, so every drawing that already
    // had a clear position renders byte-identically; the flip is reached only
    // where no length and no nudge on the pin's own side is clear.
    let chosen = null;
    for (const dir of [primary, ...AROUND]) {
      const isFlip = dir !== primary;
      const [vx, vy] = dir;
      for (const nudge of LABEL_NUDGES) {
        for (const l of LEADER_LENGTHS) {
          const a = {x: pin.x, y: pin.y};
          const b2 = {x: pin.x + vx * l, y: pin.y + vy * l};
          if (segmentTouchesForeignConductor(a, b2, r.netId)) continue;
          if (endNearForeign(b2, r.netId)) continue;
          if (isFlip && crossesAnyBody(a, b2)) continue;
          const b = textBox(l, nudge, dir);
          if (boxTouchesForeignConductor(b.x1, b.y1, b.x2, b.y2, r.netId)) continue;
          // The primary direction points away from the pin's OWN body, not
          // from every body: a top-facing pin with a symbol stacked above it
          // put its text on that symbol (sb3 lab-beats: potentiometer
          // `tune`'s wiper label N10 over resistor rmB, 18px of row gap).
          // So the text clears every body in every direction; a shorter
          // leader or a nudge usually fits, and only when nothing does is the
          // fallback below allowed to land it there.
          if (boxCrossesAnyBody(b)) continue;
          if (boxHitsLabel(b)) continue;
          chosen = {len: l, box: b, dir};
          break;
        }
        if (chosen) break;
      }
      if (chosen) break;
    }
    // Nothing clear: keep the leader rule's answer, which is the one that
    // matters for connectivity, and let the corpus ratchet record the text.
    // Fallback tiers, in order of what they give up. Truth first: a leader
    // touching foreign copper is a false connection (class P), text on
    // foreign copper misleads a reader (W), text over a body only hides ink.
    // Before the tiers existed the fallback kept the primary direction even
    // when its leader touched copper; power ports moving symbols exposed it
    // (pc96-four-bit-adder N14, disp-sevenseg N13).
    const leaderClear = (dir, l) => {
      const a = {x: pin.x, y: pin.y};
      const b2 = {x: pin.x + dir[0] * l, y: pin.y + dir[1] * l};
      return !segmentTouchesForeignConductor(a, b2, r.netId) && (dir === primary || !crossesAnyBody(a, b2));
    };
    // Reach further before giving anything up: longer leaders and wider
    // nudges, text clear of copper AND bodies; only then allow a body.
    // Tiers: clear of everything; then may touch another label's text; only
    // last may cover a body (class X, gated at 0, outranks text-on-text).
    // A leader end beside foreign copper (a look of connection) is given up
    // first, then text-on-text; text over a body (class X, gated at 0) last.
    for (const [endOk, bodyOk, labelOk] of [[false, false, false], [true, false, false],
      [false, false, true], [true, false, true], [true, true, true]]) {
      for (const dir of [primary, ...AROUND]) {
        if (chosen) break;
        // The far reach (nudge past ±45, leader past 74) only before the
        // last tier gives up a body: pc114's XOR outputs all face one gap
        // since boxes face their partners (stage 4f).
        const far = bodyOk ? [] : [-54, 54, -63, 63, -72, 72];
        for (const nudge of [...LABEL_NUDGES, -18, 18, -27, 27, -36, 36, -45, 45, ...far]) {
          if (chosen) break;
          for (const l of [...LEADER_LENGTHS, 26, 30, 36, 44, 52, 62, 74, ...(bodyOk ? [] : [88, 104])]) {
            if (!leaderClear(dir, l)) continue;
            if (!endOk && endNearForeign({x: pin.x + dir[0] * l, y: pin.y + dir[1] * l}, r.netId)) continue;
            const b = textBox(l, nudge, dir);
            if (boxTouchesForeignConductor(b.x1, b.y1, b.x2, b.y2, r.netId)) continue;
            if (!bodyOk && boxCrossesAnyBody(b)) continue;
            if (!labelOk && boxHitsLabel(b)) continue;
            chosen = {len: l, box: b, dir};
            break;
          }
        }
      }
    }
    for (const dir of [primary, ...AROUND]) {
      if (chosen) break;
      const l = LEADER_LENGTHS.find(len => leaderClear(dir, len));
      if (l != null) chosen = {len: l, box: textBox(l, 0, dir), dir};
    }
    if (!chosen) {
      const l = LEADER_LENGTHS.find(len => !segmentTouchesForeignConductor(
        {x: pin.x, y: pin.y}, {x: pin.x + dx * len, y: pin.y + dy * len}, r.netId)) ?? 13;
      chosen = {len: l, box: textBox(l, 0, primary), dir: primary};
    }
    const [cx, cy, canchor] = chosen.dir;
    const x2 = pin.x + cx * chosen.len, y2 = pin.y + cy * chosen.len;
    netLabels.push({netId: r.netId, text,
      x1: pin.x, y1: pin.y, x2, y2,
      x: chosen.box.x, y: chosen.box.y,
      anchor: canchor, ...(port ? {port} : {})});
    registerConductor({x: pin.x, y: pin.y}, {x: x2, y: y2}, r.netId);
    labelBoxes.push({netId: r.netId, left: chosen.box.x1, right: chosen.box.x2,
      top: chosen.box.y1, bottom: chosen.box.y2});
    // A power port's glyph is ink no route may touch OR cross: a wire through
    // a ground symbol's bars reads as grounded, whatever the convention says
    // about crossings. Reserve its box the way label text is reserved.
    const glyph = port ? portGlyph({x2, y2, port}) : [];
    if (glyph.length) {
      const xs = glyph.flatMap(g => [g[0], g[2]]), ys = glyph.flatMap(g => [g[1], g[3]]);
      labelBoxes.push({netId: r.netId, left: Math.min(...xs) - 1, right: Math.max(...xs) + 1,
        top: Math.min(...ys) - 1, bottom: Math.max(...ys) + 1});
    }
  };
  const bodyBounds = (s) => {
    const art = s.generic ? null : placedShape(s);
    if (art) return {left: s.x - 25, right: s.x + 25, top: s.y - 22, bottom: s.y + 22};
    const halfH = Math.max(20, ((Math.max(1, s.pinsPerSide) - 1) * PIN_PITCH) / 2 + 16);
    return {left: s.x - 26, right: s.x + 26, top: s.y - halfH, bottom: s.y + halfH};
  };
  // A conductor may run through its OWN net's pins — that is what a stub does.
  // Through ANOTHER net's pin it must not: a line touching a pin reads as
  // attached to it, and `bodyBounds` above stops 26px from a symbol's centre
  // while its pins reach 30px, so a trunk placed in that 4px band ran straight
  // down a whole column of DIP pins. Measured before this check existed: 799 of
  // 2,107 shipped circuits drew at least one such conductor, 4,213 pin
  // incidences in all — 46-port-overcurrent drew one trunk through four MCU
  // port pins on four different nets, which reads as those four pins shorted.
  // The rendered-netlist gate could not see it: it excludes trunk-side vertices
  // from connectivity on the stated ground that they "sit in free space", which
  // is an assumption about geometry rather than a check of it.
  const PIN_CLEARANCE = 2; // a conductor within 2px of a pin reads as touching it
  const allPins = [];
  for (const s of symbols) for (const pin of s.pins) allPins.push(pin);
  const segmentHitsForeignPin = (a, b, netId) => {
    const horizontal = Math.abs(a.y - b.y) < 0.5;
    const vertical = Math.abs(a.x - b.x) < 0.5;
    if (!horizontal && !vertical) return false;
    for (const pin of allPins) {
      if (pin.netId && pin.netId === netId) continue;
      if (horizontal) {
        if (Math.abs(pin.y - a.y) >= PIN_CLEARANCE) continue;
        if (pin.x >= Math.min(a.x, b.x) && pin.x <= Math.max(a.x, b.x)) return true;
      } else {
        if (Math.abs(pin.x - a.x) >= PIN_CLEARANCE) continue;
        if (pin.y >= Math.min(a.y, b.y) && pin.y <= Math.max(a.y, b.y)) return true;
      }
    }
    return false;
  };

  // A conductor may CROSS another net's conductor — two lines meeting at a
  // proper X with no dot is the schematic convention for "not connected", and
  // orthogonal routing cannot avoid it. What it may NOT do is TOUCH one:
  //
  //   * end ON another net's line (a T), or share a corner vertex with it (an
  //     L). Convention reads a T as a branch — there is no reason to draw one
  //     otherwise — so a foreign T asserts a connection the solver denies.
  //   * run COLLINEAR with one within a few px over any shared span. Two lines
  //     that close together are one line to a reader.
  //
  // The router had no notion of another net's copper at all: it avoided symbol
  // bodies and (since the previous lane) foreign pins, and nothing else. Worse,
  // obstacleRoute derives its candidate coordinates from box edges, so every
  // net detouring around the same column proposes the SAME x, and the cheapest
  // candidate wins for all of them. Measured before this check existed, on
  // 2,098 shipped circuits:
  //
  //     foreign T, no dot          426 circuits / 3,461 incidences
  //     foreign shared corner       85 circuits /   218 incidences
  //     collinear within 4px       426 circuits / 1,807 incidences
  //
  // In arduino-05-arrays five different column nets ran down x=385 at dx=0,
  // overlapping 38-116px: five nets drawn as one wire. The existing class-H
  // gate was aimed at exactly this and reported 0, because it inspects only
  // `w.trunk` wires and every one of these is a `segments` detour.
  const MERGE_CLEARANCE = 4;  // two lines closer than this read as one
  const TOUCH = 0.75;
  // Committed foreign conductors, indexed four ways so the check stays cheap:
  // by the fixed axis (collinear tests) and by endpoint (contact tests).
  const hByY = new Map(), vByX = new Map(), hByEndX = new Map(), vByEndY = new Map();
  const push = (map, key, value) => {
    const k = Math.round(key);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(value);
  };
  const bucket = (map, key, span = 0) => {
    const out = [];
    for (let k = Math.round(key) - span; k <= Math.round(key) + span; k++) {
      const hit = map.get(k);
      if (hit) out.push(...hit);
    }
    return out;
  };
  /**
   * Does an axis-aligned BOX overlap a foreign net's conductor?
   *
   * A net label is a leader plus a TEXT, and `labelPin` used to clear only the
   * leader. The text is the other four fifths of the same mark and it is the
   * half a reader actually reads — "same text = same net" is the whole
   * contract once routing falls back to labels, so a label text lying across
   * another net's wire invites reading that wire as carrying that name.
   * Measured before this check existed: 172 label texts on foreign copper
   * across 104 of 2,098 circuits.
   *
   * Bucketed like the segment queries beside it; a text box is a handful of
   * rows and a few dozen columns, so this stays cheap at 22,000 labels.
   */
  // Text needs air, not just no overlap: a label 0.3 px from a trunk reads
  // as sitting on it (pc118: three labels against one bus trunk). A stroke
  // is 1.6 px wide, so keep TEXT_CLEAR from a conductor's centre line.
  const TEXT_CLEAR = 1.5;
  const boxTouchesForeignConductor = (bx1, by1, bx2, by2, netId) => {
    const c = Math.max(TOUCH, TEXT_CLEAR);
    for (let k = Math.floor(by1 - c) - 1; k <= Math.ceil(by2 + c) + 1; k++) {
      for (const seg of hByY.get(k) || []) {
        if (seg.netId === netId) continue;
        if (seg.x1 <= bx2 + c && bx1 - c <= seg.x2 && seg.y1 >= by1 - c && seg.y1 <= by2 + c) return true;
      }
    }
    for (let k = Math.floor(bx1 - c) - 1; k <= Math.ceil(bx2 + c) + 1; k++) {
      for (const seg of vByX.get(k) || []) {
        if (seg.netId === netId) continue;
        if (seg.y1 <= by2 + c && by1 - c <= seg.y2 && seg.x1 >= bx1 - c && seg.x1 <= bx2 + c) return true;
      }
    }
    return false;
  };
  const allConductors = [];
  const registerConductor = (a, b, netId) => {
    const seg = {netId, x1: Math.min(a.x, b.x), x2: Math.max(a.x, b.x),
      y1: Math.min(a.y, b.y), y2: Math.max(a.y, b.y)};
    allConductors.push(seg);
    if (Math.abs(a.y - b.y) < 0.5) {
      push(hByY, seg.y1, seg);
      push(hByEndX, seg.x1, seg); push(hByEndX, seg.x2, seg);
    } else if (Math.abs(a.x - b.x) < 0.5) {
      push(vByX, seg.x1, seg);
      push(vByEndY, seg.y1, seg); push(vByEndY, seg.y2, seg);
    }
  };
  // A SYMBOL's own copper is a conductor too, and until now the router could
  // not see any of it: everything it avoided came out of `projection.wires`,
  // and a symbol's strokes are drawn by the two renderers straight from
  // schematic-symbols.js. So a route could END on one. Measured over the
  // 2,098 shipped circuits: 7 do, all the same shape — `74-ammeter` draws a
  // potentiometer whose `b` terminal is UNCONNECTED, so its zigzag lead ends
  // at (300,163) with no pin, and another net's wire ends on exactly that
  // point. A reader sees that net joined to the pot's third terminal; the
  // solver has them apart.
  //
  // Only the parts of a symbol that stick OUT of its body box are registered:
  // interior strokes are already unreachable, because every route avoids the
  // box. A lead that ends at one of the symbol's own pins is registered under
  // that pin's net, so the net's own stub may meet it (that is what a stub is
  // for); a lead that ends at no pin gets a sentinel net id, which matches
  // nothing and is therefore foreign to everyone.
  const SYMBOL_NET = '\u0000symbol';
  const symbolLeads = (s) => {
    const art = s.generic ? null : placedShape(s);
    const box = bodyBounds(s);
    const out = [];
    const consider = (a, b) => {
      const outside = (p) => p.x < box.left - 0.5 || p.x > box.right + 0.5 ||
        p.y < box.top - 0.5 || p.y > box.bottom + 0.5;
      if (!outside(a) && !outside(b)) return;
      let netId = SYMBOL_NET;
      for (const pin of s.pins) {
        if (dist(pin.x - a.x, pin.y - a.y) <= 1.5 || dist(pin.x - b.x, pin.y - b.y) <= 1.5) {
          netId = pin.netId || SYMBOL_NET;
          break;
        }
      }
      out.push([a, b, netId]);
    };
    if (art) {
      for (const [a, b] of artCopper(art)) {
        consider({x: s.x + a.x, y: s.y + a.y}, {x: s.x + b.x, y: s.y + b.y});
      }
    } else {
      for (const pin of s.pins) {
        const edgeX = pin.side === 'left' ? s.x - 26 : s.x + 26;
        consider({x: edgeX, y: pin.y}, {x: pin.x, y: pin.y});
      }
      // The generic box's OUTLINE is drawn copper lying exactly ON the body
      // box, and segmentCrossesBody is strict (an edge is not inside), so a
      // route could run along it. sb3 lab-meissner-am: net n-col-t42 ran
      // y=343 from x=240 to 540 straight along the bottom edge of the generic
      // transformer box (393..446, 293..343) — a wire drawn on a symbol's
      // outline reads as joined to it (class S). Register the outline as
      // foreign to every net, so the collinear and contact rules keep routes
      // off it like any other conductor.
      const {left, right, top, bottom} = box;
      for (const [a, b] of [[{x: left, y: top}, {x: right, y: top}], [{x: right, y: top}, {x: right, y: bottom}],
        [{x: left, y: bottom}, {x: right, y: bottom}], [{x: left, y: top}, {x: left, y: bottom}]]) {
        out.push([a, b, SYMBOL_NET]);
      }
    }
    return out;
  };
  for (const s of symbols) {
    for (const [a, b, netId] of symbolLeads(s)) registerConductor(a, b, netId);
  }

  const registerRoute = (route) => {
    const segments = route.segments || [
      [{x: route.trunk.x, y: route.trunk.y1}, {x: route.trunk.x, y: route.trunk.y2}],
      ...route.stubs,
    ];
    for (const [a, b] of segments) registerConductor(a, b, route.netId);
  };
  const inSpan = (v, lo, hi) => v >= lo - TOUCH && v <= hi + TOUCH;
  const segmentTouchesForeignConductor = (a, b, netId) => {
    const horizontal = Math.abs(a.y - b.y) < 0.5;
    const vertical = Math.abs(a.x - b.x) < 0.5;
    if (!horizontal && !vertical) return false;
    const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    const fixed = horizontal ? a.y : a.x;
    // 1. collinear and close: two parallel lines that read as one
    for (const o of bucket(horizontal ? hByY : vByX, fixed, MERGE_CLEARANCE + 1)) {
      if (o.netId === netId) continue;
      if (Math.abs((horizontal ? o.y1 : o.x1) - fixed) >= MERGE_CLEARANCE) continue;
      const olo = horizontal ? o.x1 : o.y1, ohi = horizontal ? o.x2 : o.y2;
      if (Math.min(hi, ohi) - Math.max(lo, olo) > TOUCH) return true;
    }
    // 2. THIS segment's endpoint lands on a foreign perpendicular line
    for (const end of [lo, hi]) {
      for (const o of bucket(horizontal ? vByX : hByY, end, 1)) {
        if (o.netId === netId) continue;
        const operp = horizontal ? o.x1 : o.y1;
        if (Math.abs(operp - end) > TOUCH) continue;
        if (inSpan(fixed, horizontal ? o.y1 : o.x1, horizontal ? o.y2 : o.x2)) return true;
      }
    }
    // 3. a foreign perpendicular line's endpoint lands on THIS segment
    for (const o of bucket(horizontal ? vByEndY : hByEndX, fixed, 1)) {
      if (o.netId === netId) continue;
      const oFixed = horizontal ? o.x1 : o.y1;
      const oEnds = horizontal ? [o.y1, o.y2] : [o.x1, o.x2];
      if (!oEnds.some(e => Math.abs(e - fixed) <= TOUCH)) continue;
      if (inSpan(oFixed, lo, hi)) return true;
    }
    return false;
  };

  // Proper X crossings of foreign copper: legal (no junction is drawn), but
  // each one is a place a reader must check, so a detour pays for it.
  const crossCount = (a, b, netId) => {
    const horizontal = Math.abs(a.y - b.y) < 0.5;
    const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
    const fixed = horizontal ? a.y : a.x;
    let n = 0;
    for (const o of allConductors) {
      if (o.netId === netId || o.netId === SYMBOL_NET) continue;
      if (horizontal ? o.x1 !== o.x2 : o.y1 !== o.y2) continue; // must be perpendicular
      const perp = horizontal ? o.x1 : o.y1;
      const olo = horizontal ? o.y1 : o.x1, ohi = horizontal ? o.y2 : o.x2;
      if (perp > lo && perp < hi && fixed > olo && fixed < ohi) n++;
    }
    return n;
  };
  const segmentCrossesBody = (a, b, box) => {
    if (a.y === b.y) {
      return a.y > box.top && a.y < box.bottom &&
        Math.max(a.x, b.x) > box.left && Math.min(a.x, b.x) < box.right;
    }
    if (a.x === b.x) {
      return a.x > box.left && a.x < box.right &&
        Math.max(a.y, b.y) > box.top && Math.min(a.y, b.y) < box.bottom;
    }
    return false;
  };
  const routeCollisions = (route) => {
    const segments = route.segments || [
      [{x: route.trunk.x, y: route.trunk.y1}, {x: route.trunk.x, y: route.trunk.y2}],
      ...route.stubs,
    ];
    const hits = [];
    for (const s of symbols) {
      const box = bodyBounds(s);
      if (segments.some(([a, b]) => segmentCrossesBody(a, b, box))) hits.push(s.id);
    }
    if (segments.some(([a, b]) => segmentHitsForeignPin(a, b, route.netId))) hits.push('__foreign_pin__');
    if (segments.some(([a, b]) => segmentTouchesForeignConductor(a, b, route.netId))) hits.push('__foreign_conductor__');
    if (segments.some(([a, b]) => labelBoxes.some(bx => !bx.symText && bx.netId !== route.netId
      && segmentCrossesBody(a, b, bx)))) hits.push('__label_text__');
    return hits;
  };
  const collisionRoutedNets = [];
  const detouredRoutingNets = [];
  // A wire passing just beyond a foreign label leader's free end reads as
  // its continuation (76-multimeter: dp's detour 2px past COM0's leader).
  const reservedSlots = [];
  const nearSegment = (x, y, a, b, d) =>
    x >= Math.min(a.x, b.x) - d && x <= Math.max(a.x, b.x) + d &&
    y >= Math.min(a.y, b.y) - d && y <= Math.max(a.y, b.y) + d;
  const obstacleRoute = (start, end, netId) => {
    // Route geometry owns its points. Reusing pin objects here would shift
    // endpoints twice when projection bounds translate symbols and wires.
    start = {x: start.x, y: start.y};
    end = {x: end.x, y: end.y};
    const boxes = symbols.map(bodyBounds);
    const clear = ([a, b]) => (a.x === b.x || a.y === b.y) &&
      !boxes.some(box => segmentCrossesBody(a, b, box)) &&
      !segmentHitsForeignPin(a, b, netId) &&
      !segmentTouchesForeignConductor(a, b, netId) &&
      !labelBoxes.some(bx => !bx.symText && bx.netId !== netId && segmentCrossesBody(a, b, bx)) &&
      !netLabels.some(l => l.netId !== netId && nearSegment(l.x2, l.y2, a, b, LEADER_END_CLEARANCE)) &&
      !reservedSlots.some(bx => bx.netId !== netId && segmentCrossesBody(a, b, bx));
    const xs = new Set([start.x, end.x]);
    const ys = new Set([start.y, end.y]);
    for (const box of boxes) {
      xs.add(box.left - 10); xs.add(box.right + 10);
      ys.add(box.top - 10); ys.add(box.bottom + 10);
    }
    const compact = points => {
      const out = [];
      for (const point of points) {
        const last = out[out.length - 1];
        if (!last || last.x !== point.x || last.y !== point.y) out.push(point);
      }
      for (let i = 1; i < out.length - 1;) {
        const a = out[i - 1], b = out[i], c = out[i + 1];
        if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) out.splice(i, 1);
        else i++;
      }
      return out;
    };
    const candidates = [
      [start, end],
      [start, {x: end.x, y: start.y}, end],
      [start, {x: start.x, y: end.y}, end],
    ];
    for (const x of xs) candidates.push([start, {x, y: start.y}, {x, y: end.y}, end]);
    for (const y of ys) candidates.push([start, {x: start.x, y}, {x: end.x, y}, end]);
    for (const x of xs) for (const y of ys) {
      candidates.push([start, {x: start.x, y}, {x, y}, {x, y: end.y}, end]);
      candidates.push([start, {x, y: start.y}, {x, y}, {x: end.x, y}, end]);
    }
    let best = null, bestCost = Infinity;
    for (const raw of candidates) {
      const points = compact(raw);
      // Each segment owns endpoint objects; shared corner references would be
      // translated once per adjoining segment during bounds normalization.
      const segments = points.slice(1).map((point, i) => [
        {x: points[i].x, y: points[i].y}, {x: point.x, y: point.y},
      ]);
      if (!segments.every(clear)) continue;
      const length = segments.reduce((n, [a, b]) => n + Math.abs(a.x - b.x) + Math.abs(a.y - b.y), 0);
      const crossings = segments.reduce((n, [a, b]) => n + crossCount(a, b, netId), 0);
      const cost = length + Math.max(0, segments.length - 1) * 12 + crossings * CROSS_COST;
      if (cost < bestCost) { best = segments; bestCost = cost; best.crossings = crossings; }
    }
    return best;
  };

  // A net whose trunk hits a body need not become labels: join its pins one
  // detour at a time, nearest pin to the tree first (Prim). All or nothing --
  // a net drawn half as copper and half as labels is class K. A leg may meet
  // its own tree only at a pin; that pin then carries a junction dot.
  const detourTree = (r) => {
    const pins = r.pins;
    const inTree = [pins[0]];
    const rest = pins.slice(1);
    const legs = [];
    const degree = new Map(pins.map(p => [p, 0]));
    const own = [];
    let crossed = 0;
    const meetsOwn = (segs, from, to) => segs.some(([a, b]) => own.some(([c, d]) => {
      const lo = (u, v, k) => Math.min(u[k], v[k]), hi = (u, v, k) => Math.max(u[k], v[k]);
      const overlap = lo(a, b, 'x') <= hi(c, d, 'x') && lo(c, d, 'x') <= hi(a, b, 'x') &&
        lo(a, b, 'y') <= hi(c, d, 'y') && lo(c, d, 'y') <= hi(a, b, 'y');
      if (!overlap) return false;
      // touching exactly at the shared pin is the intended joint
      const at = (pt) => [a, b].some(q => q.x === pt.x && q.y === pt.y) && [c, d].some(q => q.x === pt.x && q.y === pt.y);
      return !(at(from) || at(to));
    }));
    while (rest.length) {
      let best = null;
      for (const q of rest) for (const t of inTree) {
        const dist = Math.abs(q.x - t.x) + Math.abs(q.y - t.y);
        if (!best || dist < best.dist) best = {q, t, dist};
      }
      const segs = obstacleRoute(best.t, best.q, r.netId);
      if (!segs || meetsOwn(segs, best.t, best.q)) return null;
      crossed += segs.crossings;
      if (crossed > TREE_MAX_CROSSINGS) return null;
      legs.push(segs);
      own.push(...segs);
      degree.set(best.t, degree.get(best.t) + 1);
      degree.set(best.q, degree.get(best.q) + 1);
      inTree.push(best.q);
      rest.splice(rest.indexOf(best.q), 1);
    }
    return {legs, junctions: pins.filter(p => degree.get(p) >= 2)};
  };

  // Second pass: spread the nets of each gap across its usable band.
  const BAND = COL_W - 2 * PIN_HALF - 24; // free space between column pin tips
  // Slot ORDER inside a gap decides whether its trunks cross each other's
  // stubs. Net-id order is arbitrary; a fan of resistors into an MCU drew
  // 6 crossings in a gap that has an order with none. Try a few orders and
  // keep the one whose stubs cross the fewest trunks (first wins ties, so
  // a gap already crossing-free keeps its order).
  {
    const routedById = new Map(routed.map(r => [r.netId, r]));
    const span = (r) => [Math.min(...r.pins.map(p => p.y)), Math.max(...r.pins.map(p => p.y))];
    for (const [gap, mates] of gapUse) {
      if (mates.length < 2 || mates.length > 24) continue;
      const gapCenter = MARGIN_X + gap * COL_W - COL_W / 2;
      const cost = (order) => {
        const step = Math.min(18, BAND / order.length);
        const xs = order.map((_, i) => gapCenter + (i - (order.length - 1) / 2) * step);
        let n = 0;
        order.forEach((a, i) => order.forEach((b, j) => {
          if (i === j) return;
          const [lo, hi] = span(routedById.get(b));
          for (const pin of routedById.get(a).pins) {
            if (pin.y <= lo || pin.y >= hi) continue;
            if (xs[j] > Math.min(pin.x, xs[i]) && xs[j] < Math.max(pin.x, xs[i])) n++;
          }
        }));
        return n;
      };
      const key = (f) => [...mates].sort((a, b) => f(routedById.get(a)) - f(routedById.get(b)) || a.localeCompare(b));
      const lo = (r) => span(r)[0], hi = (r) => span(r)[1];
      const leftY = (r) => Math.min(...r.pins.filter(p => p.x < gapCenter).map(p => p.y), Infinity);
      const candidates = [mates, key(lo), key(r => -lo(r)), key(hi), key(r => -hi(r)),
        key(r => lo(r) + hi(r)), key(r => -(lo(r) + hi(r))), key(leftY), key(r => -leftY(r))];
      let best = mates, bestCost = cost(mates);
      for (const c of candidates.slice(1)) {
        const k = cost(c);
        if (k < bestCost) { best = c; bestCost = k; }
      }
      if (best !== mates) gapUse.set(gap, best);
    }
  }
  // Ports FIRST: a glyph reserves its box, and only routes committed AFTER
  // the reservation can see it. Placed in net order alongside the routes,
  // 137 ports across 65 circuits had a foreign wire through their glyph.
  for (const r of routed) {
    const port = supplyKindOf(r.netId);
    if (!port) continue;
    const text = routeName.get(r.netId);
    for (const pin of r.pins) labelPin(r, text, pin, port);
  }
  // A dense sheet labels its nets, but a two-pin net between neighbours is
  // still one short wire, and a wire needs no reading. Route those FIRST,
  // while the sheet is empty, and label only what is left.
  const copperPairs = new Set();
  if (labelledRouting) {
    // Copper drawn first must leave room for the labels drawn after it: each
    // pin of a net that will surely be labelled keeps its default slot
    // (leader and text) free of other nets' detours. Without the reserve a
    // detour took the slot beside com0 in 76-multimeter, and COM0 landed on
    // COM1.
    for (const r of routed) {
      if (supplyKindOf(r.netId) || r.pins.length === 2) continue;
      const w = TEXT_ADVANCE * LABEL_TEXT_SIZE * String(routeName.get(r.netId)).length;
      for (const pin of r.pins) {
        const reach = 13 + 3 + w;
        const box = pin.side === 'left' ? {left: pin.x - reach, right: pin.x, top: pin.y - 7, bottom: pin.y + 4}
          : pin.side === 'right' ? {left: pin.x, right: pin.x + reach, top: pin.y - 7, bottom: pin.y + 4}
          : pin.side === 'top' ? {left: pin.x - w / 2 - 2, right: pin.x + w / 2 + 2, top: pin.y - 20, bottom: pin.y}
          : {left: pin.x - w / 2 - 2, right: pin.x + w / 2 + 2, top: pin.y, bottom: pin.y + 24};
        reservedSlots.push({netId: r.netId, ...box});
      }
    }
    for (const r of routed) {
      if (supplyKindOf(r.netId) || r.pins.length !== 2) continue;
      const [a, b] = r.pins;
      if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > PAIR_REACH) continue;
      const segments = obstacleRoute(a, b, r.netId);
      if (!segments || segments.crossings > PAIR_MAX_CROSSINGS) continue;
      const detour = {netId: r.netId, segments};
      wires.push(detour);
      registerRoute(detour);
      detouredRoutingNets.push(r.netId);
      copperPairs.add(r.netId);
    }
  }
  const deferred = [];
  for (const [routeIndex, r] of routed.entries()) {
    if (supplyKindOf(r.netId) || copperPairs.has(r.netId)) continue;
    if (labelledRouting) {
      const text = routeName.get(r.netId);
      for (const pin of r.pins) labelPin(r, text, pin);
      continue;
    }
    const mates = gapUse.get(r.gap);
    const slot = mates.indexOf(r.netId);
    const gapCenter = MARGIN_X + r.gap * COL_W - COL_W / 2;
    const spread = mates.length > 1 ? (slot - (mates.length - 1) / 2) * Math.min(18, BAND / mates.length) : 0;
    const trunkX = gapCenter + spread;
    const minY = Math.min(...r.pins.map(p => p.y));
    const maxY = Math.max(...r.pins.map(p => p.y));
    const points = [];
    for (const pin of r.pins.sort((a, b) => a.y - b.y || a.x - b.x)) {
      points.push([{ x: pin.x, y: pin.y }, { x: trunkX, y: pin.y }]);
    }
    const route = {
      netId: r.netId,
      trunk: { x: trunkX, y1: minY, y2: maxY },
      stubs: points,
    };
    const collisions = routeCollisions(route);
    if (strictTrunks && !collisions.length) {
      const segs = [[{x: trunkX, y: minY}, {x: trunkX, y: maxY}], ...points];
      if (segs.some(([a, b]) => crossCount(a, b, r.netId) > 0)) collisions.push('__crossing__');
    }
    if (collisions.length) {
      deferred.push({r, collisions});
      continue;
    }
    wires.push(route);
    registerRoute(route);
    if (r.pins.length > 2) {
      for (const pin of r.pins) junctions.push({ x: trunkX, y: pin.y, netId: r.netId });
    }
  }
  // Collided nets go LAST: every clean trunk is then on the sheet, so a
  // detour sees it and pays for crossing it, instead of a later trunk
  // crossing the detour unseen.
  for (const {r, collisions} of deferred) {
    const tree = r.pins.length > 2 && r.pins.length <= TREE_MAX_PINS ? detourTree(r) : null;
    if (tree) {
      for (const leg of tree.legs) {
        const detour = {netId: r.netId, segments: leg};
        wires.push(detour);
        registerRoute(detour);
      }
      for (const j of tree.junctions) junctions.push({x: j.x, y: j.y, netId: r.netId});
      detouredRoutingNets.push(r.netId);
      continue;
    }
    if (r.pins.length === 2) {
      const segments = obstacleRoute(r.pins[0], r.pins[1], r.netId);
      if (segments && !(strictTrunks && segments.crossings > STRICT_PAIR_CROSSINGS)) {
        const detour = {netId: r.netId, segments};
        wires.push(detour);
        registerRoute(detour);
        detouredRoutingNets.push(r.netId);
        continue;
      }
    }
    collisionRoutedNets.push({netId: r.netId, symbols: collisions});
  }
  for (const {netId} of collisionRoutedNets) {
    const r = routed.find(x => x.netId === netId);
    const text = routeName.get(r.netId);
    for (const pin of r.pins) labelPin(r, text, pin);
  }

  // Part names, placed LAST: once every conductor, leader, glyph and net
  // label exists, move a name that lands on any of them to the first clear
  // spot -- above (the default, so clear drawings stay byte-identical), then
  // nudged sideways, then below, then beside the body. Routes do not dodge
  // names (that cost wires); names dodge routes. Measured before: 1,969
  // names or labels on copper across 1,260 circuits.
  {
    const ink = [];
    const addSeg = (a, b) => ink.push({x1: Math.min(a.x, b.x) - 0.6, x2: Math.max(a.x, b.x) + 0.6,
      y1: Math.min(a.y, b.y) - 0.6, y2: Math.max(a.y, b.y) + 0.6});
    for (const w of wires) {
      const segs = w.segments || [[{x: w.trunk.x, y: w.trunk.y1}, {x: w.trunk.x, y: w.trunk.y2}], ...(w.stubs || [])];
      for (const seg of segs) for (let i = 0; i + 1 < seg.length; i++) addSeg(seg[i], seg[i + 1]);
    }
    for (const l of netLabels) {
      addSeg({x: l.x1, y: l.y1}, {x: l.x2, y: l.y2});
      for (const [x1, y1, x2, y2] of portGlyph(l)) addSeg({x: x1, y: y1}, {x: x2, y: y2});
    }
    const others = labelBoxes.filter(b => !b.symText)
      .map(b => ({x1: b.left, x2: b.right, y1: b.top, y2: b.bottom}));
    const hit = (bx, list) => list.some(o => bx.x1 < o.x2 && o.x1 < bx.x2 && bx.y1 < o.y2 && o.y1 < bx.y2);
    const placed = [];
    for (const sym of symbols) {
      const art = sym.generic ? null : placedShape(sym);
      const halfH = art ? 14 : Math.max(20, ((Math.max(1, sym.pinsPerSide || 1) - 1) * PIN_PITCH) / 2 + 16);
      const defaultY = art ? -24 : Math.min(-24, -halfH - 6);
      const w = TEXT_ADVANCE * 9 * String(sym.label || '').length;
      const below = (art?.value ? 30 : halfH + 13);
      const candidates = [
        [0, defaultY], [-(w / 2 + 8), defaultY], [w / 2 + 8, defaultY],
        [0, defaultY - 9], [0, below], [0, below + 9],
        [PIN_HALF + 6 + w / 2, -halfH - 2], [-(PIN_HALF + 6 + w / 2), -halfH - 2],
      ];
      const boxAt = ([dx, dy]) => ({x1: sym.x + dx - w / 2, x2: sym.x + dx + w / 2,
        y1: sym.y + dy - 7, y2: sym.y + dy + 2});
      const bodies = symbols.filter(o => o !== sym).map(o => {
        const b = bodyBounds(o); return {x1: b.left, x2: b.right, y1: b.top, y2: b.bottom};
      });
      const clear = (c) => { const bx = boxAt(c); return !hit(bx, ink) && !hit(bx, others) && !hit(bx, placed) && !hit(bx, bodies); };
      const pick = candidates.find(clear) ?? candidates[0];
      if (pick !== candidates[0]) sym.labelAt = {dx: pick[0], dy: pick[1]};
      placed.push(boxAt(pick));
    }
  }

  // Canvas bounds from the GEOMETRY, not the grid: multi-pin symbols and
  // fanned-out trunks extend past the nominal rows/columns, and anything
  // outside the viewBox was silently clipped — the wire running off the top
  // edge in the owner's screenshot.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const touch = (x, y) => {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  };
  for (const sym of symbols) {
    touch(sym.x - PIN_HALF - 20, sym.y - Math.max(28, ((sym.pinsPerSide || 1) - 1) * 9 + 24));
    touch(sym.x + PIN_HALF + 20, sym.y + Math.max(28, ((sym.pinsPerSide || 1) - 1) * 9 + 24));
    for (const pin of sym.pins) touch(pin.x, pin.y);
    if (sym.labelAt) {
      const w = TEXT_ADVANCE * 9 * String(sym.label || '').length;
      touch(sym.x + sym.labelAt.dx - w / 2, sym.y + sym.labelAt.dy - 9);
      touch(sym.x + sym.labelAt.dx + w / 2, sym.y + sym.labelAt.dy + 3);
    }
  }
  for (const w of wires) {
    if (w.segments) for (const seg of w.segments) for (const pt of seg) touch(pt.x, pt.y);
    else { touch(w.trunk.x, w.trunk.y1); touch(w.trunk.x, w.trunk.y2); }
  }
  for (const l of netLabels) { touch(l.x1, l.y1); touch(l.x, l.y); }
  if (!symbols.length) { minX = 0; minY = 0; maxX = 100; maxY = 60; }
  const shiftX = MARGIN_X - minX;
  const shiftY = MARGIN_Y - minY;
  for (const sym of symbols) {
    sym.x += shiftX; sym.y += shiftY;
    for (const pin of sym.pins) { pin.x += shiftX; pin.y += shiftY; }
  }
  for (const w of wires) {
    if (w.segments) {
      for (const seg of w.segments) for (const pt of seg) { pt.x += shiftX; pt.y += shiftY; }
    } else {
      w.trunk.x += shiftX; w.trunk.y1 += shiftY; w.trunk.y2 += shiftY;
      for (const seg of w.stubs) for (const pt of seg) { pt.x += shiftX; pt.y += shiftY; }
    }
  }
  for (const j of junctions) { j.x += shiftX; j.y += shiftY; }
  for (const l of netLabels) {
    l.x1 += shiftX; l.x2 += shiftX; l.x += shiftX;
    l.y1 += shiftY; l.y2 += shiftY; l.y += shiftY;
  }
  const width = (maxX - minX) + MARGIN_X * 2;
  const height = (maxY - minY) + MARGIN_Y * 2;

  return { symbols, wires, junctions, netLabels, labelledRouting, collisionRoutedNets,
    detouredRoutingNets, width, height };
}

function findPinNet(nets, partId, terminal) {
  for (const net of nets) {
    for (const t of net.terminals) {
      // Board sidecars use lowercase terminal names (d13/gp0),
      // while engine nets use canonical uppercase (D13/GP0).
      if (t.part === partId && (t.terminal === terminal ||
          String(t.terminal).toLowerCase() === String(terminal).toLowerCase())) {
        return net.id;
      }
    }
  }
  return null;
}
