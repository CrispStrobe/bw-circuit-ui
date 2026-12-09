/**
 * Stud Grid verifier — the layout's only judge.
 *
 * Written from the physical rules (see board.js) and NOT from the searcher:
 * it reads nothing but the piece list and the module catalogue, rebuilds
 * every cell, and re-derives every net by union-find. A layout is correct
 * only if
 *
 *   - every piece is on the plate and no cell is claimed twice,
 *   - every stud is supported: a point's studs form one unbroken column that
 *     stands either on the plate (gaps filled by spacers) or on the plastic
 *     of a part below, with no stud under that plastic,
 *   - no piece lies ALONG a part: a piece over a part shares at most one
 *     point with it, so every part stays visible,
 *   - no point carries two different circuit nets (a short),
 *   - every circuit net's terminals end up in ONE conductor (no open), and
 *     no conductor joins terminals of two circuit nets (no short),
 *   - every clip sits on its own net.
 *
 * The searcher can be as clever as it likes; this check is why its answer
 * may be believed.
 *
 * @module
 */

import { moduleById, placedGeometry } from './catalogue.js';

/**
 * @param {{w: number, h: number, levels: number, pieces: Array}} layout
 * @param {{modules: Array, externals: Array}} netlist  from extractStudNetlist
 * @returns {{ok: boolean, errors: string[], spacers: number, spacerPoints: Array<{x:number,y:number,level:number}>}}
 */
export function verifyLayout(layout, netlist) {
  const errors = [];
  const { w, h, levels } = layout;
  const cells = new Map(); // "x,y,l" → {kind: 'snap'|'body'|'square', owner}
  const studs = [];        // {x, y, level, node}
  const parent = new Map();
  const find = (a) => {
    if (!parent.has(a)) parent.set(a, a);
    while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); }
    return a;
  };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent.set(a, b); };

  const claim = (k, what, owner) => {
    if (cells.has(k)) errors.push(`cell ${k} claimed by ${cells.get(k).owner} and ${owner}`);
    else cells.set(k, { kind: what, owner });
  };
  const inPlate = (x, y, l, owner) => {
    if (x < 0 || y < 0 || x >= w || y >= h || l < 1 || l > levels) {
      errors.push(`${owner} leaves the plate at (${x},${y}) level ${l}`);
      return false;
    }
    return true;
  };

  layout.pieces.forEach((pc, i) => {
    const owner = pc.part ? `${pc.type}:${pc.part}` : `${pc.type}#${i}`;
    if (pc.type === 'jumper') {
      // Both ends carry the same node name: a lead is one conductor.
      for (const e of pc.ends) {
        if (inPlate(e.x, e.y, e.level, owner)) claim(`${e.x},${e.y},${e.level}`, 'snap', owner);
        studs.push({ ...e, node: `${owner}/lead` });
      }
      return;
    }
    if (pc.type === 'clip') {
      if (inPlate(pc.x, pc.y, pc.level, owner)) claim(`${pc.x},${pc.y},${pc.level}`, 'snap', owner);
      studs.push({ x: pc.x, y: pc.y, level: pc.level, node: `${pc.part}.${String(pc.terminal).toLowerCase()}` });
      return;
    }
    const mod = moduleById(pc.module);
    if (!mod) { errors.push(`${owner}: unknown module ${pc.module}`); return; }
    const g = placedGeometry(mod, pc.x, pc.y, pc.rot);
    for (const s of g.snaps) {
      if (inPlate(s.x, s.y, pc.level, owner)) claim(`${s.x},${s.y},${pc.level}`, 'snap', owner);
      // A wire's studs are one conductor; a part's terminal is its own node.
      const node = pc.type === 'wire' ? `${owner}/w` : `${pc.part}.${String(s.terminal).toLowerCase()}`;
      studs.push({ x: s.x, y: s.y, level: pc.level, node });
    }
    for (const b of g.body) if (inPlate(b.x, b.y, pc.level, owner)) claim(`${b.x},${b.y},${pc.level}`, 'body', owner);
    for (const q of g.squares) {
      if (inPlate(q.x, q.y, pc.level, owner) && inPlate(q.x + 1, q.y + 1, pc.level, owner)) {
        claim(`sq${q.x},${q.y},${pc.level}`, 'square', owner);
      }
    }
  });

  // Support. The studs of a point are one column from `floor` to `top`, with
  // no plastic inside it. It stands on the plate (from level 1, gaps are
  // spacers), or rests on a body directly below its floor.
  let spacers = 0;
  const spacerPoints = []; // where single snaps fill a column, for redrawing a moved plate
  const byPoint = new Map();
  for (const s of studs) {
    const k = `${s.x},${s.y}`;
    if (!byPoint.has(k)) byPoint.set(k, []);
    byPoint.get(k).push(s);
  }
  for (const [k, list] of byPoint) {
    const top = Math.max(...list.map(s => s.level));
    const lowest = Math.min(...list.map(s => s.level));
    const under = cells.get(`${k},${lowest - 1}`);
    const floor = under && under.kind === 'body' ? lowest : 1;
    for (let l = floor; l <= top; l++) {
      const c = cells.get(`${k},${l}`);
      if (c && c.kind === 'body') errors.push(`stud at (${k}) level ${top} stands on the body of ${c.owner}`);
      if (!c) { spacers++; const [x, y] = k.split(',').map(Number); spacerPoints.push({ x, y, level: l }); }
    }
    // Everything stacked on one point is one node.
    for (let i = 1; i < list.length; i++) union(list[0].node, list[i].node);
  }

  // Visibility: a piece above a part shares at most one point with it.
  const pieceAt = new Map(); // owner → {level, points: Set}
  for (const [k, c] of cells) {
    if (c.kind === 'square' || c.owner.startsWith('jumper') || c.owner.startsWith('clip')) continue;
    const [x, y, l] = k.split(',').map(Number);
    if (!pieceAt.has(c.owner)) pieceAt.set(c.owner, { level: l, points: new Set() });
    pieceAt.get(c.owner).points.add(`${x},${y}`);
  }
  const all = [...pieceAt];
  for (const [lo, a] of all) {
    if (!lo.startsWith('part:')) continue;
    for (const [hi, b] of all) {
      if (b.level <= a.level) continue;
      let n = 0;
      for (const p of b.points) if (a.points.has(p)) n++;
      if (n >= 2) errors.push(`${hi} lies along ${lo} (${n} points) and hides it`);
    }
  }

  // ── electrical comparison ────────────────────────────────────────────────
  const want = new Map(); // node → circuit net
  for (const m of netlist.modules) {
    for (const [t, net] of Object.entries(m.terminals)) want.set(`${m.part}.${t.toLowerCase()}`, net);
  }
  for (const e of netlist.externals) {
    const node = `${e.part}.${String(e.terminal).toLowerCase()}`;
    if (studs.some(s => s.node === node)) want.set(node, e.net);
  }
  // Every module terminal must be on the plate.
  const placedNodes = new Set(studs.map(s => s.node));
  for (const node of want.keys()) {
    if (!placedNodes.has(node)) errors.push(`${node} is not on the plate`);
  }
  // Shorts: one conductor, two circuit nets.
  const rootNet = new Map();
  for (const [node, net] of want) {
    if (!placedNodes.has(node)) continue;
    const r = find(node);
    if (rootNet.has(r) && rootNet.get(r).net !== net) {
      errors.push(`short: ${rootNet.get(r).node} (net ${rootNet.get(r).net}) and ${node} (net ${net}) are one conductor`);
    } else if (!rootNet.has(r)) rootNet.set(r, { net, node });
  }
  // Opens: one circuit net, two conductors.
  const netRoot = new Map();
  for (const [node, net] of want) {
    if (!placedNodes.has(node)) continue;
    const r = find(node);
    if (netRoot.has(net) && netRoot.get(net).root !== r) {
      errors.push(`open: ${netRoot.get(net).node} and ${node} should both be net ${net}`);
    } else if (!netRoot.has(net)) netRoot.set(net, { root: r, node });
  }

  return { ok: errors.length === 0, errors, spacers, spacerPoints };
}
