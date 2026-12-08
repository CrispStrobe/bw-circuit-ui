/**
 * Stud Grid layout — place modules on the plate and join every net with
 * rigid stud wires, stacking where it helps.
 *
 * ── The problem ─────────────────────────────────────────────────────────────
 *
 * A net on a stud plate is a set of points: every module snap on the point
 * belongs to it. Two terminals of one net join for free if they STACK on the
 * same point, and otherwise through a chain of straight wires (2..7 studs, a
 * stud at every point they cover). A wire raised on pins may cross a part:
 * its stud over the part's middle rests on plastic and touches nothing.
 * Nothing may lie along a part, though: a piece stacked over or under a part
 * shares at most ONE point with it, so every part stays readable on the plate.
 * Placement and routing are one problem: where a part sits
 * decides which joins come free, and which wires are needed at all.
 *
 * ── The algorithm ───────────────────────────────────────────────────────────
 *
 * 1. ORDER. The supply goes first. After it, the next part is always the one
 *    sharing the most nets with parts already placed, so each placement has
 *    something to join.
 * 2. BEAM SEARCH over partial layouts. For each layout in the beam, every
 *    legal placement of the next part (point × rotation × level) is scored
 *    cheaply: stacking onto its own net is a bonus, the distance to each
 *    net's existing points costs. The best few are then placed FOR REAL. Each
 *    terminal not already on its net is routed with A*, and the whole layout
 *    is re-costed. The beam keeps the cheapest layouts.
 * 3. ROUTING is A* over (point, level-used-there). A move lays one straight
 *    wire at one level. It costs one piece plus its spacers, plus a little
 *    for height. The heuristic counts the wires still needed on a straight
 *    run, so it never over-estimates. If no wire route exists, a flexible
 *    jumper lead closes the net at a high cost, so the search only reaches
 *    for one when the plate is genuinely blocked.
 * 4. CLIPS. Bench instruments and breadboard bridges get a clip stud on top of
 *    a point of their net.
 * 5. If the beam dies, retry on the next larger plate.
 *
 * The output is never trusted on the searcher's word: `verifyLayout` (a
 * separate module, written from the rules and not from this code) re-derives
 * every net from the pieces and compares it with the circuit.
 *
 * Everything is deterministic: same circuit, same layout.
 *
 * @module
 */

import { Board } from './board.js';
import { placedGeometry, wireModule, WIRE_MAX_STUDS } from './catalogue.js';

export const PLATE_SIZES = [[10, 7], [14, 10], [20, 14]];
// Five levels: single snaps raise a piece as high as a build needs, and the
// top level stays free for lead ends and clips (see buildLevels).
export const LEVELS = 5;
const EXPANSION_CAP = 6000;
/**
 * Parts and rigid wires stop one level below the top. The top level is kept
 * for jumper ends and clips, so any point a part or wire has capped can still
 * take a jumper above it. Without the reserve, a piece at level 4 made its
 * point a dead end nothing could reach, every later join on that net failed,
 * and circuits that fit easily were refused as "no room" on every plate.
 */
const buildLevels = (levels) => Math.max(1, levels - 1);

const COST = {
  wire: 1,
  wireLen: 0.02,
  spacer: 0.35,
  level: 0.15,
  highWire: 0.8,      // a wire from level 3 up: a tower of wires on wires
  partLevel: 0.4,     // a part one level up (on its wires) is normal...
  highPart: 1.0,      // ...from level 3 up it is a tower: hard to build, hard to read
  coverBody: 0.9,     // a part bridging over another part's body hides it
  coverStud: 0.25,    // ...or over another part's stud it does not stand on
  crossBody: 0.6,     // a stud resting on a part's middle: legal, but it hides part of the face
  // A flexible lead is the last resort: a route of bars and single snaps is
  // what a builder reaches for first, even when it takes three or four pieces
  // (a long bar along an empty edge and short bars onto it).
  jumper: 12,
  walledIn: 3,        // a part still to come whose placed nets share no free area
  area: 0.006,
};

const wireLevelCost = (L) => COST.level * (L - 1) + COST.highWire * Math.max(0, L - 2);
const partLevelCost = (L) => COST.partLevel * (L - 1) + COST.highPart * Math.max(0, L - 2);

/**
 * What a part at `level` covering `points` hides of OTHER parts below it.
 * Standing on a stud of its own net is a join, not a cover.
 */
function coverCost(board, pieces, points, level, standsOn) {
  let c = 0;
  for (const pt of points) {
    const p = board.idx(pt.x, pt.y);
    for (let l = 1; l < level; l++) {
      const cell = board.cell(p, l);
      const b = board.body[cell];
      if (b && pieces[b - 1]?.type === 'part') c += COST.coverBody;
      const s = board.snap[cell];
      if (s && pieces[s - 1]?.type === 'part' && !standsOn.has(p)) c += COST.coverStud;
    }
  }
  return c;
}

// ── tiny binary heap ─────────────────────────────────────────────────────────
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(item, pri) {
    const a = this.a;
    a.push([pri, item]);
    let i = a.length - 1;
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (a[j][0] <= a[i][0]) break;
      [a[i], a[j]] = [a[j], a[i]];
      i = j;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top[1];
  }
}

// ── placing a piece ──────────────────────────────────────────────────────────

/**
 * Didactic rule: a part must stay readable. A piece stacked over or under a
 * part may share at most ONE point with it: a stud stacked on one of its
 * studs, or a bar crossing its middle. Two shared points means the piece
 * lies along the part and hides it (a bar on top of a battery, a resistor
 * stacked on a resistor).
 */
function hidesPart(board, pieces, geom, level, selfIsPart) {
  let shared = null; // owner → points shared (+1000 when it lies below)
  const check = (pt) => {
    const p = board.idx(pt.x, pt.y);
    for (let l = 1; l <= board.levels; l++) {
      if (l === level) continue;
      const c = board.cell(p, l);
      const o = board.snap[c] || board.body[c];
      if (!o || pieces[o - 1]?.type === 'jumper' || pieces[o - 1]?.type === 'clip') continue;
      if (!shared) shared = new Map();
      shared.set(o, (shared.get(o) ?? (l < level ? 1000 : 0)) + 1);
    }
  };
  for (const pt of geom.snaps) check(pt);
  for (const pt of geom.body) check(pt);
  if (!shared) return false;
  for (const [o, v] of shared) {
    if (v % 1000 < 2) continue;
    // Only the LOWER piece is hidden; a part on top of a wire hides a conductor.
    const lowerIsPart = v >= 1000 ? pieces[o - 1]?.type === 'part' : selfIsPart;
    if (lowerIsPart) return true;
  }
  return false;
}

/** Geometry check: does `mod` fit at (x, y, rot, level) with these nets? */
function fits(board, geom, level, netOfTerminal, pieces = null, isPart = false) {
  for (const s of geom.snaps) {
    if (!board.inside(s.x, s.y)) return false;
    const p = board.idx(s.x, s.y), n = netOfTerminal(s.terminal);
    if (!board.canSnap(p, level, n)) return false;
    // ...nor may the first stud of such a net slide in under plastic.
    if (board.needsAccess?.(n) && board.minBody[p] <= board.levels && !board.pointsOf(n).some(q => q !== p)) return false;
  }
  for (const b of geom.body) {
    if (!board.inside(b.x, b.y) || !board.canBody(board.idx(b.x, b.y), level)) return false;
    // A net with something still to join (a part to come, a clip) must keep
    // a stud open above. Plastic over its ONLY stud would wall it off.
    const p = board.idx(b.x, b.y), n = board.net[p];
    if (n && board.needsAccess?.(n) && board.pointsOf(n).length < 2) return false;
  }
  for (const q of geom.squares) {
    if (!board.inside(q.x, q.y) || !board.inside(q.x + 1, q.y + 1)) return false;
    if (!board.canSquare(board.idx(q.x, q.y), level)) return false;
  }
  // Two studs of one piece on one point is not a piece.
  const seen = new Set();
  for (const s of geom.snaps) {
    const k = s.y * board.w + s.x;
    if (seen.has(k)) return false;
    seen.add(k);
  }
  if (pieces && hidesPart(board, pieces, geom, level, isPart)) return false;
  return true;
}

function commit(state, piece, geom, netOfTerminal) {
  const owner = state.pieces.length + 1;
  const { board } = state;
  for (const s of geom.snaps) board.putSnap(board.idx(s.x, s.y), piece.level, netOfTerminal(s.terminal), owner);
  for (const b of geom.body) board.putBody(board.idx(b.x, b.y), piece.level, owner);
  for (const q of geom.squares) board.putSquare(board.idx(q.x, q.y), piece.level, owner);
  state.pieces.push(piece);
}

// ── routing ──────────────────────────────────────────────────────────────────

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/**
 * Cheapest chain of straight wires joining a point of `from` to a point of
 * `to`, both point-index sets of `net`. Returns the wires (not yet committed)
 * or null.
 */
export function routeWires(board, net, from, to, pieces = null) {
  const { w, levels } = board;
  const toList = [...to];
  const toSet = new Set(toList);
  const h = (p) => {
    const x = p % w, y = (p - x) / w;
    let best = Infinity;
    for (const t of toList) {
      const dx = Math.abs(t % w - x), dy = Math.abs(Math.floor(t / w) - y);
      const v = Math.ceil(dx / (WIRE_MAX_STUDS - 1)) + Math.ceil(dy / (WIRE_MAX_STUDS - 1));
      if (v < best) best = v;
    }
    return best * COST.wire;
  };
  // state = point * (levels + 1) + levelUsedHere (0 = none). Typed arrays
  // indexed by state: this search runs for every candidate placement, and
  // Maps of small objects made it the hot spot of the whole conversion.
  const S = levels + 1;
  const N = w * board.h * S;
  const g = new Float64Array(N).fill(Infinity);
  const prevS = new Int32Array(N).fill(-1);
  const prevLen = new Int8Array(N);
  const prevDir = new Int8Array(N);
  const closed = new Uint8Array(N);
  const heap = new Heap();
  for (const p of from) {
    const st = p * S;
    g[st] = 0;
    heap.push(st, h(p));
  }
  const top = buildLevels(levels);
  let expansions = 0;
  while (heap.size > 0) {
    const st = heap.pop();
    if (closed[st]) continue;
    closed[st] = 1;
    if (++expansions > EXPANSION_CAP) break;
    const p = Math.floor(st / S), used = st % S;
    // A popped state on a target point is the optimum.
    if (toSet.has(p) && prevS[st] >= 0) {
      const wires = [];
      let cur = st;
      while (prevS[cur] >= 0) {
        const q = Math.floor(cur / S), L = cur % S, len = prevLen[cur];
        const [dx, dy] = DIRS[prevDir[cur]];
        const from0 = q - (dx + dy * w) * len;
        const sx = Math.min(from0 % w, q % w), sy = Math.min(Math.floor(from0 / w), Math.floor(q / w));
        wires.push({ x: sx, y: sy, rot: dx !== 0 ? 0 : 1, len, level: L });
        cur = prevS[cur];
      }
      return { wires: wires.reverse(), cost: g[st] };
    }
    const x0 = p % w, y0 = (p - x0) / w;
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = DIRS[d];
      for (let L = 1; L <= top; L++) {
        if (L === used) continue;
        if (!board.canSnap(p, L, net)) continue;
        let spacers = board.spacersFor(p, L);
        // Parts this wire passes over or under, and at how many points: a
        // wire may share only one point with a part (see hidesPart).
        const touch = pieces ? new Map() : null;
        let hidden = false;
        const touchAt = (pt) => {
          for (let l = 1; l < L; l++) { // parts BELOW the wire are the ones it hides
            const c = board.cell(pt, l);
            const o = board.snap[c] || board.body[c];
            if (o && pieces[o - 1]?.type === 'part') {
              const n = (touch.get(o) ?? 0) + 1;
              touch.set(o, n);
              if (n > 1) hidden = true;
            }
          }
        };
        if (touch) touchAt(p);
        let crossing = board.restsOnBody(p, L) ? COST.crossBody : 0;
        for (let len = 1; len < WIRE_MAX_STUDS; len++) {
          const x = x0 + dx * len, y = y0 + dy * len;
          if (!board.inside(x, y)) break;
          const q = board.idx(x, y);
          if (!board.canSnap(q, L, net)) break; // a longer wire would cover q too
          if (touch) { touchAt(q); if (hidden) break; }
          spacers += board.spacersFor(q, L);
          if (board.restsOnBody(q, L)) crossing += COST.crossBody;
          const step = COST.wire + COST.wireLen * len + COST.spacer * spacers + crossing + wireLevelCost(L);
          const ns = q * S + L;
          const ng = g[st] + step;
          if (ng < g[ns]) {
            g[ns] = ng;
            prevS[ns] = st; prevLen[ns] = len; prevDir[ns] = d;
            // Reaching a target ends the route; it is finished lazily, so a
            // cheaper arrival found later still wins.
            heap.push(ns, toSet.has(q) ? ng : ng + h(q));
          }
        }
      }
    }
  }
  return null;
}

/** A flexible jumper between the cheapest pair of points, or null. */
function routeJumper(board, net, from, to) {
  let best = null;
  const lowest = (p) => {
    for (let L = board.top[p] + 1; L <= board.levels; L++) if (board.canSnap(p, L, net)) return L;
    return 0;
  };
  for (const a of from) {
    const La = lowest(a);
    if (!La) continue;
    for (const b of to) {
      const Lb = lowest(b);
      if (!Lb) continue;
      const d = Math.abs(a % board.w - b % board.w) + Math.abs(Math.floor(a / board.w) - Math.floor(b / board.w));
      const cost = COST.jumper + 0.05 * d + COST.spacer * (board.spacersFor(a, La) + board.spacersFor(b, Lb));
      if (!best || cost < best.cost) best = { a, b, La, Lb, cost };
    }
  }
  return best;
}

/** Join point sets `from` and `to` of `net` in `state`. False if impossible. */
function join(state, net, from, to) {
  const { board } = state;
  const r = routeWires(board, net, from, to, state.pieces);
  if (r) {
    let ok = true;
    for (const wr of r.wires) {
      const mod = wireModule(wr.len + 1);
      const geom = placedGeometry(mod, wr.x, wr.y, wr.rot);
      const netOf = () => net;
      if (!fits(board, geom, wr.level, netOf, state.pieces, false)) { ok = false; break; }
      commit(state, {
        type: 'wire', module: mod.id, x: wr.x, y: wr.y, rot: wr.rot, level: wr.level, net,
        nets: { w: net }, geom,
      }, geom, netOf);
    }
    if (ok) return true;
    // The route crossed itself at one level (A* does not track its own
    // studs past the last turn). What was laid stays and is still net-correct;
    // close the rest with a jumper below.
  }
  // Re-read the components: a partial wire chain may have extended `from`.
  const comp = componentOf(state, net, [...from][0]);
  const rest = board.pointsOf(net).filter(p => !comp.has(p));
  if (rest.length === 0) return true;
  const j = routeJumper(board, net, comp, rest);
  if (!j) return false;
  const owner = state.pieces.length + 1;
  board.putSnap(j.a, j.La, net, owner);
  board.putSnap(j.b, j.Lb, net, owner);
  state.pieces.push({
    type: 'jumper', net,
    ends: [
      { x: j.a % board.w, y: Math.floor(j.a / board.w), level: j.La },
      { x: j.b % board.w, y: Math.floor(j.b / board.w), level: j.Lb },
    ],
  });
  return true;
}

/**
 * The points electrically connected to point `start` through pieces of `net`:
 * stacking joins a point's pieces, a piece's same-terminal studs join each
 * other, jumpers join their two ends.
 */
function componentOf(state, net, start) {
  const { board } = state;
  // point adjacency from pieces of this net
  const adj = new Map();
  const link = (a, b) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push(b);
    adj.get(b).push(a);
  };
  for (const pc of state.pieces) {
    if (pc.type === 'jumper') {
      if (pc.net === net) link(board.idx(pc.ends[0].x, pc.ends[0].y), board.idx(pc.ends[1].x, pc.ends[1].y));
      continue;
    }
    if (!pc.geom) continue;
    const byTerm = new Map();
    for (const s of pc.geom.snaps) {
      if (pc.nets[s.terminal] !== net) continue;
      const p = board.idx(s.x, s.y);
      if (!byTerm.has(s.terminal)) byTerm.set(s.terminal, []);
      byTerm.get(s.terminal).push(p);
    }
    for (const pts of byTerm.values()) for (let i = 1; i < pts.length; i++) link(pts[0], pts[i]);
  }
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const p = stack.pop();
    for (const q of adj.get(p) ?? []) if (!seen.has(q)) { seen.add(q); stack.push(q); }
  }
  return seen;
}

// ── placement search ─────────────────────────────────────────────────────────

/** Static part order: supply first, then most-connected-to-placed. */
export function placementOrder(modules) {
  const left = modules.map((m, i) => ({ m, i, nets: new Set(Object.values(m.terminals)) }));
  const netDegree = new Map();
  for (const l of left) for (const n of l.nets) netDegree.set(n, (netDegree.get(n) ?? 0) + 1);
  const degree = (l) => [...l.nets].reduce((s, n) => s + (netDegree.get(n) ?? 0) - 1, 0);
  const order = [];
  const placedNets = new Set();
  const firstIdx = (() => {
    const supply = left.findIndex(l => l.m.mod.cat === 'power');
    if (supply >= 0) return supply;
    let best = 0;
    for (let i = 1; i < left.length; i++) if (degree(left[i]) > degree(left[best])) best = i;
    return best;
  })();
  let next = left.splice(firstIdx, 1)[0];
  while (next) {
    order.push(next.m);
    for (const n of next.nets) placedNets.add(n);
    if (left.length === 0) break;
    let bi = 0, bs = -Infinity;
    for (let i = 0; i < left.length; i++) {
      const shared = [...left[i].nets].filter(n => placedNets.has(n)).length;
      const s = shared * 100 + degree(left[i]) - left[i].i * 1e-3;
      if (s > bs) { bs = s; bi = i; }
    }
    next = left.splice(bi, 1)[0];
  }
  return order;
}

/**
 * Look-ahead: what the parts still to come will need. Free points (no net, no
 * piece) form regions. A net "reaches" every region next to one of its points.
 * A part still to come must touch each of its already-placed nets, so those
 * nets need a region they ALL reach; if there is none, that part can only be
 * wired with a jumper, and the layout that walled it in is charged for it now
 * rather than two parts later, when the beam can no longer undo it.
 */
function lookahead(board, pending) {
  if (!pending || pending.length === 0) return 0;
  const { w, h } = board;
  const n = w * h;
  const region = new Int32Array(n).fill(-1);
  let regions = 0;
  const free = (p) => board.net[p] === 0 && board.top[p] === 0;
  const stack = [];
  for (let p0 = 0; p0 < n; p0++) {
    if (region[p0] >= 0 || !free(p0)) continue;
    region[p0] = regions;
    stack.push(p0);
    while (stack.length) {
      const p = stack.pop();
      const x = p % w, y = (p - x) / w;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (region[q] < 0 && free(q)) { region[q] = regions; stack.push(q); }
      }
    }
    regions++;
  }
  const reach = new Map();
  const reachOf = (net) => {
    if (reach.has(net)) return reach.get(net);
    const set = new Set();
    for (const p of board.pointsOf(net)) {
      const x = p % w, y = (p - x) / w;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const r = region[ny * w + nx];
        if (r >= 0) set.add(r);
      }
    }
    reach.set(net, set);
    return set;
  };
  let c = 0;
  for (const m of pending) {
    const placed = [...new Set(Object.values(m.terminals))].filter(net => board.pointsOf(net).length > 0);
    if (placed.length === 0) continue;
    let common = null;
    for (const net of placed) {
      const r = reachOf(net);
      common = common === null ? new Set(r) : new Set([...common].filter(x => r.has(x)));
      if (common.size === 0) break;
    }
    if (common.size === 0) c += COST.walledIn;
  }
  return c;
}

function stateCost(state, pending) {
  let c = lookahead(state.board, pending);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const pc of state.pieces) {
    if (pc.type === 'wire') c += COST.wire + wireLevelCost(pc.level);
    else if (pc.type === 'jumper') c += COST.jumper;
    else if (pc.type === 'part') c += partLevelCost(pc.level) + (pc.cover ?? 0);
    const pts = pc.type === 'jumper' ? pc.ends : (pc.geom?.snaps ?? []);
    for (const s of pts) {
      if (s.x < minX) minX = s.x; if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y; if (s.y > maxY) maxY = s.y;
    }
  }
  c += COST.spacer * state.board.spacerCount();
  if (maxX >= minX) c += COST.area * (maxX - minX + 1) * (maxY - minY + 1);
  return c;
}

/** Cheap pre-score of one candidate placement. */
function quickScore(board, pieces, geom, level, nets, remaining) {
  const studs = new Set(geom.snaps.map(t => board.idx(t.x, t.y)));
  let s = partLevelCost(level) + coverCost(board, pieces, [...geom.snaps, ...geom.body], level, studs);
  const w = board.w;
  for (const t of geom.snaps) {
    const p = board.idx(t.x, t.y);
    const net = nets[t.terminal];
    s += COST.spacer * board.spacersFor(p, level);
    if (board.net[p] === net) { s -= 1.5; continue; }
    const pts = board.pointsOf(net);
    if (pts.length > 0) {
      let best = Infinity;
      for (const q of pts) {
        const dx = Math.abs(q % w - t.x), dy = Math.abs(Math.floor(q / w) - t.y);
        const v = Math.ceil(dx / (WIRE_MAX_STUDS - 1)) + Math.ceil(dy / (WIRE_MAX_STUDS - 1)) + 0.03 * (dx + dy);
        if (v < best) best = v;
      }
      s += best;
    }
    // A terminal whose net still has parts to come wants room to grow.
    if ((remaining.get(net) ?? 0) > 0) {
      let free = 0;
      for (const [dx, dy] of DIRS) {
        const x = t.x + dx, y = t.y + dy;
        if (board.inside(x, y) && board.net[board.idx(x, y)] === 0 && board.top[board.idx(x, y)] === 0) free++;
      }
      s += 0.15 * (4 - free);
    }
  }
  // Prefer the plate centre for the first pieces, so growth has room.
  const cx = (board.w - 1) / 2, cy = (board.h - 1) / 2;
  const mx = geom.snaps.reduce((a, t) => a + t.x, 0) / geom.snaps.length;
  const my = geom.snaps.reduce((a, t) => a + t.y, 0) / geom.snaps.length;
  s += 0.01 * (Math.abs(mx - cx) + Math.abs(my - cy));
  return s;
}

function placePart(state, m, x, y, rot, level) {
  const geom = placedGeometry(m.mod, x, y, rot);
  const nets = m.terminals;
  const netOf = (t) => nets[t];
  const { board } = state;
  if (!fits(board, geom, level, netOf, state.pieces, true)) return false;
  // Before committing: which nets already have points, and where.
  const before = new Map();
  for (const t of Object.keys(nets)) {
    const n = nets[t];
    if (!before.has(n)) before.set(n, new Set(board.pointsOf(n)));
  }
  const studs = new Set(geom.snaps.map(t => board.idx(t.x, t.y)));
  const cover = coverCost(board, state.pieces, [...geom.snaps, ...geom.body], level, studs);
  commit(state, {
    type: 'part', part: m.part, kind: m.kind, label: m.label, params: m.params,
    module: m.mod.id, x, y, rot, level, nets, geom, cover,
  }, geom, netOf);
  // Join each terminal group that did not land on its net.
  for (const net of before.keys()) {
    const groups = geom.snaps.filter(s => nets[s.terminal] === net);
    for (const s of groups) {
      const p = board.idx(s.x, s.y);
      const comp = componentOf(state, net, p);
      const others = board.pointsOf(net).filter(q => !comp.has(q));
      if (others.length === 0) continue;
      if (!join(state, net, comp, new Set(others))) return false;
    }
  }
  return true;
}

function cloneState(state) {
  return { board: state.board.clone(), pieces: state.pieces.slice(), cost: state.cost };
}

/**
 * Lay out a Stud Grid netlist (from extractStudNetlist).
 * @returns {{ok: boolean, w?: number, h?: number, levels?: number, pieces?: Array, spacers?: Array, reason?: string}}
 */
export function layoutStudGrid(netlist, opts = {}) {
  const sizes = opts.sizes ?? PLATE_SIZES;
  // Effort is adaptive: a fast search (beam 8 × 4) for every circuit, and a
  // wider one (12 × 6) only for a circuit that still needed a jumper, keeping
  // the cheaper layout. Easy circuits stay fast; the time goes where it buys
  // fewer jumpers.
  if (opts.beam == null && opts.candidates == null) {
    const fast = layoutStudGrid(netlist, { ...opts, beam: 8, candidates: 4 });
    if (!fast.ok || !fast.pieces.some(pc => pc.type === 'jumper')) return fast;
    const wide = layoutStudGrid(netlist, { ...opts, beam: 12, candidates: 6 });
    return wide.ok && wide.cost < fast.cost ? wide : fast;
  }
  const beam = opts.beam;
  const tries = opts.candidates;
  const levels = opts.levels ?? LEVELS;
  const order = placementOrder(netlist.modules);
  let lastReason = 'no plate size fits';
  let best = null;
  for (const [w, h] of sizes) {
    const r = searchOnPlate(netlist, order, w, h, levels, beam, tries);
    if (!r.ok) { lastReason = r.reason; if (best) return best; continue; }
    if (best) return r.cost < best.cost ? r : best;
    // A clean plate is kept. One with jumpers or a four-high tower was
    // squeezed: give it ONE try on the next size and keep the cheaper.
    const squeezed = r.pieces.some(pc => pc.type === 'jumper' || (pc.level ?? 1) >= 4);
    if (!squeezed || opts.noRetry) return r;
    best = r;
  }
  return best ?? { ok: false, reason: lastReason };
}

const WINDOW_MARGIN = 3;

/** The bounding box of the occupied points, grown by `margin`; the plate centre when empty. */
function searchWindow(board, margin) {
  const { w, h } = board;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let p = 0; p < w * h; p++) {
    if (board.top[p] === 0 && board.minBody[p] > board.levels) continue;
    const x = p % w, y = (p - x) / w;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) {
    const cx = Math.floor((w - 1) / 2), cy = Math.floor((h - 1) / 2);
    x0 = x1 = cx; y0 = y1 = cy;
  }
  return {
    x0: Math.max(0, x0 - margin), x1: Math.min(w - 1, x1 + margin),
    y0: Math.max(0, y0 - margin), y1: Math.min(h - 1, y1 + margin),
  };
}

function searchOnPlate(netlist, order, w, h, levels, beamWidth, tries) {
  // nets → how many module terminals are still unplaced
  const remaining = new Map();
  const clipNets = new Set((netlist.externals ?? []).map(e => e.net));
  const board0 = new Board(w, h, levels);
  board0.needsAccess = (n) => clipNets.has(n) || (remaining.get(n) ?? 0) > 0;
  let beam = [{ board: board0, pieces: [], cost: 0 }];
  for (const m of order) for (const n of Object.values(m.terminals)) remaining.set(n, (remaining.get(n) ?? 0) + 1);

  for (const [k, m] of order.entries()) {
    const pending = order.slice(k + 1);
    for (const n of Object.values(m.terminals)) remaining.set(n, remaining.get(n) - 1);
    const next = [];
    const seen = new Set();
    for (const state of beam) {
      const cands = [];
      // Candidates near what is placed: a part far from every existing point
      // only adds wire, and scanning the whole of a 20×14 plate for each of
      // the beam's states was most of the run time.
      const win = searchWindow(state.board, WINDOW_MARGIN);
      for (let rot = 0; rot < 4; rot++) {
        for (let y = win.y0; y <= win.y1; y++) {
          for (let x = win.x0; x <= win.x1; x++) {
            const geom = placedGeometry(m.mod, x, y, rot);
            // The top level is kept for jumper ends and clips (see BUILD_LEVELS).
            for (let level = 1; level <= buildLevels(levels); level++) {
              if (!fits(state.board, geom, level, (t) => m.terminals[t], state.pieces, true)) continue;
              cands.push({ x, y, rot, level, s: quickScore(state.board, state.pieces, geom, level, m.terminals, remaining) });
            }
          }
        }
      }
      cands.sort((a, b) => a.s - b.s || a.level - b.level || a.rot - b.rot || a.y - b.y || a.x - b.x);
      // Take the best `tries` placements that actually route. A crowded plate
      // can make the top-scored ones unroutable, so keep going down the list,
      // up to a bound, rather than give up on the layout.
      let made = 0;
      for (let ci = 0; ci < cands.length && made < tries && ci < tries * 8; ci++) {
        const c = cands[ci];
        const st = cloneState(state);
        if (!placePart(st, m, c.x, c.y, c.rot, c.level)) continue;
        made++;
        st.cost = stateCost(st, pending);
        const sig = signature(st);
        if (seen.has(sig)) continue;
        seen.add(sig);
        next.push(st);
      }
    }
    if (next.length === 0) {
      return { ok: false, reason: `no room for ${m.part} on a ${w}×${h} plate` };
    }
    next.sort((a, b) => a.cost - b.cost);
    beam = next.slice(0, beamWidth);
  }

  // Clips for instruments and breadboard bridges, cheapest layout first.
  for (const state of beam) {
    if (placeClips(state, netlist.externals)) return finish(state, w, h, levels);
  }
  return { ok: false, reason: `no free stud for an instrument clip on a ${w}×${h} plate` };
}

function placeClips(state, externals) {
  const { board } = state;
  const clipLevel = (p, net) => {
    const L = board.top[p] + 1;
    return L <= board.levels && board.canSnap(p, L, net) ? L : 0;
  };
  for (const e of externals) {
    const pts = board.pointsOf(e.net);
    if (pts.length === 0) continue; // its net never reaches the plate
    let best = null;
    for (const p of pts) {
      const L = clipLevel(p, e.net);
      if (L && (!best || L < best.L)) best = { p, L };
    }
    if (!best) {
      // Every stud of the net is covered or full: run a wire out to an open
      // point of the plate and clip on there.
      const open = new Set();
      for (let p = 0; p < board.w * board.h; p++) {
        if (board.net[p] === 0 && board.top[p] === 0 && board.minBody[p] > 2) open.add(p);
      }
      if (!join(state, e.net, new Set(pts), open)) return false;
      for (const p of board.pointsOf(e.net)) {
        const L = clipLevel(p, e.net);
        if (L && (!best || L < best.L)) best = { p, L };
      }
      if (!best) return false;
    }
    board.putSnap(best.p, best.L, e.net, state.pieces.length + 1);
    state.pieces.push({
      type: 'clip', part: e.part, kind: e.kind, terminal: e.terminal, role: e.role, net: e.net,
      ...(e.taps ? { taps: e.taps } : {}),
      x: best.p % board.w, y: Math.floor(best.p / board.w), level: best.L,
    });
  }
  return true;
}

function signature(state) {
  return state.pieces.map(p => p.type === 'jumper'
    ? `j${p.ends[0].x},${p.ends[0].y},${p.ends[1].x},${p.ends[1].y}`
    : `${p.module ?? p.type}@${p.x},${p.y},${p.rot},${p.level}`).sort().join('|');
}

function finish(state, w, h, levels) {
  const pieces = state.pieces.map(({ geom, cover, ...rest }) => rest);
  const spacers = state.board.spacers();
  // Where on the plate a layout sits is arbitrary; the search grows from the
  // first part and tends to drift into a corner. Centre the finished layout.
  const pts = [...spacers];
  for (const pc of state.pieces) {
    if (pc.type === 'jumper') pts.push(...pc.ends);
    else if (pc.type === 'clip') pts.push(pc);
    else pts.push(...pc.geom.snaps, ...pc.geom.body);
  }
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const dx = Math.floor((w - 1 - Math.max(...xs) - Math.min(...xs)) / 2);
  const dy = Math.floor((h - 1 - Math.max(...ys) - Math.min(...ys)) / 2);
  const move = (o) => ({ ...o, x: o.x + dx, y: o.y + dy });
  return {
    ok: true, w, h, levels,
    pieces: pieces.map(pc => pc.type === 'jumper' ? { ...pc, ends: pc.ends.map(move) } : move(pc)),
    spacers: spacers.map(move),
    cost: state.cost,
  };
}
