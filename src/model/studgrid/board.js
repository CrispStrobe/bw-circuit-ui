/**
 * Stud Grid occupancy — the physical rules of a stacked press-stud plate.
 *
 * The plate is W × H stud points and `levels` stacking levels. Every
 * (point, level) cell is empty, a SNAP (some module's stud, which carries a
 * net) or a BODY (the plastic of some module between its studs). The rules:
 *
 *  1. A cell holds at most one thing.
 *  2. A point carries at most ONE net. Everything stacked on a point touches
 *     everything else stacked there, so two nets on one point is a short.
 *  3. A snap at level L needs support: levels 1..L-1 at its point are snaps.
 *     Where no module provides one, a SPACER (an inert single stud) fills in.
 *     So a snap may never sit above a body at the same point.
 *  4. A body at level L may bridge over anything lower, but nothing may snap
 *     above it at that point: `top(point) < L`.
 *  5. A diagonal edge (the transistor chevrons) claims the unit square it
 *     crosses at its level, so two diagonals cannot cross each other.
 *
 * Points are indexed y * W + x. Everything is in typed arrays so a search
 * can clone a board cheaply.
 *
 * @module
 */

export class Board {
  /**
   * @param {number} w
   * @param {number} h
   * @param {number} levels
   */
  constructor(w, h, levels, src = null) {
    this.w = w;
    this.h = h;
    this.levels = levels;
    const n = w * h;
    if (src) {
      this.net = src.net.slice();
      this.top = src.top.slice();
      this.minBody = src.minBody.slice();
      this.snap = src.snap.slice();
      this.body = src.body.slice();
      this.square = src.square.slice();
      this.netPoints = new Map([...src.netPoints].map(([k, v]) => [k, v.slice()]));
    } else {
      this.net = new Int32Array(n);              // 0 = no net
      this.top = new Int8Array(n);               // highest snap level, 0 = none
      this.minBody = new Int8Array(n).fill(levels + 1);
      this.snap = new Int32Array(n * levels);    // piece index + 1
      this.body = new Int32Array(n * levels);
      this.square = new Int32Array(n * levels);
      this.netPoints = new Map();                // net → point indices
    }
  }

  clone() { return new Board(this.w, this.h, this.levels, this); }

  idx(x, y) { return y * this.w + x; }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  cell(p, level) { return p * this.levels + (level - 1); }

  /** Can a snap of `net` go at point p, level L? */
  canSnap(p, level, net) {
    if (level < 1 || level > this.levels) return false;
    if (this.snap[this.cell(p, level)] !== 0) return false;
    if (this.minBody[p] <= level) return false;           // rules 1 and 3
    const have = this.net[p];
    return have === 0 || have === net;                      // rule 2
  }

  /** Can a body go at point p, level L? */
  canBody(p, level) {
    if (level < 1 || level > this.levels) return false;
    const c = this.cell(p, level);
    if (this.body[c] !== 0 || this.snap[c] !== 0) return false;
    return this.top[p] < level;                             // rule 4
  }

  /** Can a diagonal claim the square with lower-left point p at level L? */
  canSquare(p, level) {
    return this.square[this.cell(p, level)] === 0;
  }

  /** Spacers a snap at (p, L) would need under it. */
  spacersFor(p, level) {
    return Math.max(0, level - 1 - this.top[p]);
  }

  putSnap(p, level, net, owner) {
    this.snap[this.cell(p, level)] = owner;
    if (level > this.top[p]) this.top[p] = level;
    if (this.net[p] === 0) {
      this.net[p] = net;
      let pts = this.netPoints.get(net);
      if (!pts) this.netPoints.set(net, (pts = []));
      pts.push(p);
    }
  }

  putBody(p, level, owner) {
    this.body[this.cell(p, level)] = owner;
    if (level < this.minBody[p]) this.minBody[p] = level;
  }

  putSquare(p, level, owner) {
    this.square[this.cell(p, level)] = owner;
  }

  /** Points that carry `net`. */
  pointsOf(net) { return this.netPoints.get(net) ?? []; }

  /** Total spacers the board needs: unfilled levels under each stack top. */
  spacerCount() {
    let n = 0;
    for (let p = 0; p < this.w * this.h; p++) {
      for (let l = 1; l < this.top[p]; l++) if (this.snap[this.cell(p, l)] === 0) n++;
    }
    return n;
  }

  /** Spacer positions, for drawing and the parts list. */
  spacers() {
    const out = [];
    for (let p = 0; p < this.w * this.h; p++) {
      for (let l = 1; l < this.top[p]; l++) {
        if (this.snap[this.cell(p, l)] === 0) out.push({ x: p % this.w, y: Math.floor(p / this.w), level: l });
      }
    }
    return out;
  }
}
