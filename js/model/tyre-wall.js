// The Tyre wall surroundings (pure: no DOM, no Three.js): where the stacks of car tyres stand round
// the bay's sides and back (the up-range side open), and the concrete retaining wall behind them.
// After a club range photo: one row of stacks, five or six tyres high, touching the wall.
import { bayOutline, isFrontEdge, outsideDistance, isDrawn } from "./bay.js";

/** A car tyre lying flat (m): outer and inner radius, its height; the gaps and the wall. */
export const TYRE = Object.freeze({ radius: 0.31, inner: 0.19, height: 0.21, gap: 0.03, wallGap: 0.05, wallHeight: 1.55, wallThick: 0.22 });

const lcg = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

// The sides and back of the bay as edges, each with its direction and its outward normal. A drawn
// bay has none: its outer rectangle isn't its floor, and Outdoor's banks already follow its cells.
function wallEdges(bay) {
  if (isDrawn(bay)) return [];
  const o = bayOutline(bay), out = [];
  for (let i = 0; i < o.length; i++) {
    const a = o[i], b = o[(i + 1) % o.length];
    if (isFrontEdge(a, b)) continue;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    let n = [t[1], -t[0]];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (outsideDistance([mid[0] + n[0] * 0.1, mid[1] + n[1] * 0.1], bay) < 0) n = [-n[0], -n[1]];
    out.push({ a, b, t, n, L });
  }
  return out;
}

const at = (e, s, off) => [e.a[0] + e.t[0] * s + e.n[0] * off, e.a[1] + e.t[1] * s + e.n[1] * off];

/**
 * The tyre stacks: [{ x, z, count, turn, tilt }] — centre on the ground, how many tyres, a turn
 * (radians) and a slight lean for each, seeded so they look the same every time.
 */
export function tyreStacks(bay, seed = 7) {
  const r = TYRE.radius, off = r + TYRE.gap, step = 2 * r + TYRE.gap;
  const rand = lcg(seed), out = [];
  for (const e of wallEdges(bay)) {
    // From just past one end to just past the other, so a corner gets a stack too.
    const n = Math.max(1, Math.floor((e.L + 2 * off) / step));            // never closer than a tyre's width
    const pitch = (e.L + 2 * off) / n;
    for (let k = 0; k <= n; k++) {
      const [x, z] = at(e, -off + k * pitch, off);
      const d = outsideDistance([x, z], bay);
      if (d < r * 0.8 || d > r * 2.5 || z < -0.5) continue;          // into the floor or round a corner too far
      if (out.some((q) => Math.hypot(q.x - x, q.z - z) < 2 * r - 1e-9)) continue;   // a corner (or a narrow slot) the next edge fills
      out.push({ x, z, count: rand() < 0.7 ? 6 : 5, turn: rand() * Math.PI * 2, tilt: (rand() - 0.5) * 0.05 });
    }
  }
  return out;
}

/**
 * The concrete wall behind the tyres: [{ from: [x, z], to: [x, z] }], one length per side or back
 * edge along its centre line. At a corner, each wall's end meets the next wall's centre line, then
 * reaches half a thickness on, so corners close without a gap or an overlap: the wall before a
 * corner covers it, the one after starts at its face. Where there's no room behind the tyres (a
 * slot narrower than two rows and two walls) that length is left out.
 */
export function tyreWallSegments(bay) {
  const T2 = TYRE.wallThick / 2, wd = 2 * TYRE.radius + TYRE.gap + TYRE.wallGap + T2;
  const out = [];
  for (const e of wallEdges(bay)) {
    // The parameter along the edge where this end stops; dir −1 at the start, +1 at the end.
    const end = (s, dir) => {
      if (at(e, s + dir * wd, wd)[1] < 0 || at(e, s - dir * wd, wd)[1] < 0) return s;            // the open up-range end
      const outside = outsideDistance(at(e, s + dir * wd, wd), bay) >= wd - 1e-6;              // a corner turning away
      return (outside ? s + dir * wd : s - dir * wd) + T2;
    };
    const s0 = end(0, -1), s1 = end(e.L, 1);
    if (s1 - s0 < TYRE.wallThick) continue;
    let room = true;
    for (let k = 0; k <= 24 && room; k++) {
      const p = at(e, s0 + ((s1 - s0) * k) / 24, wd);
      if (p[1] >= 0) room = outsideDistance(p, bay) >= wd - T2 - 1e-6;      // up range of the bay is open: nothing to run into
    }
    if (room) out.push({ from: at(e, s0, wd), to: at(e, s1, wd) });
  }
  return out;
}
