// The Tyre wall surroundings (pure: no DOM, no Three.js): where the stacks of car tyres stand round
// the bay's sides and back (the up-range side open), and the concrete retaining wall behind them.
// After a club range photo: one row of stacks, five or six tyres high, touching the wall.
import { bayOutline, isFrontEdge, outsideDistance } from "./bay.js";

/** A car tyre lying flat (m): outer and inner radius, its height; the gaps and the wall. */
export const TYRE = Object.freeze({ radius: 0.31, inner: 0.19, height: 0.21, gap: 0.03, wallGap: 0.05, wallHeight: 1.55, wallThick: 0.22 });

const lcg = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

// The sides and back of the bay as edges, each with its direction and its outward normal.
function wallEdges(bay) {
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
    const n = Math.max(1, Math.round((e.L + 2 * off) / step));
    const pitch = (e.L + 2 * off) / n;
    for (let k = 0; k <= n; k++) {
      const [x, z] = at(e, -off + k * pitch, off);
      const d = outsideDistance([x, z], bay);
      if (d < r * 0.8 || d > r * 2.5 || z < -0.5) continue;          // into the floor or round a corner too far
      if (out.some((q) => Math.hypot(q.x - x, q.z - z) < r * 1.7)) continue;   // a corner the next edge fills
      out.push({ x, z, count: rand() < 0.7 ? 6 : 5, turn: rand() * Math.PI * 2, tilt: (rand() - 0.5) * 0.05 });
    }
  }
  return out;
}

/**
 * The concrete wall behind the tyres: [{ from: [x, z], to: [x, z] }], one length per side or back
 * edge along its centre line, carried round the outside corners and stopped short of inside ones.
 */
export function tyreWallSegments(bay) {
  const wd = 2 * TYRE.radius + TYRE.gap + TYRE.wallGap + TYRE.wallThick / 2;
  return wallEdges(bay).map((e) => {
    const end = (s, ext) => {
      const long = at(e, s + ext, wd);
      if (long[1] < 0) return at(e, s, wd);                                            // the open up-range end
      if (outsideDistance(long, bay) >= wd - 1e-6) return long;                        // an outside corner: carry on
      const short = at(e, s - ext, wd);
      return outsideDistance(short, bay) >= wd - 1e-6 ? short : at(e, s, wd);         // an inside corner: stop short
    };
    return { from: end(0, -wd), to: end(e.L, wd) };
  });
}
