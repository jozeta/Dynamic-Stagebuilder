// Tyre wall surroundings: the Outdoor range with the bay ringed by stacked car tyres along its sides and
// back (the up-range side open), a concrete retaining wall behind them, after a club range photo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tyreStacks, tyreWallSegments, TYRE } from "../js/model/tyre-wall.js";
import { outsideDistance, drawnBay } from "../js/model/bay.js";
import { createEnvironment, ENVIRONMENT_NAMES, ENVIRONMENT_LABELS } from "../js/render/environments/index.js";
import { ENVIRONMENTS } from "../js/model/schema.js";
import { lookDefaults, LOOK_DEFAULTS } from "../js/model/look.js";

const bay = { width: 20, depth: 30 };

test("Tyre wall is one of the surroundings, with the Outdoor light", () => {
  assert.ok(ENVIRONMENT_NAMES.includes("tyres"));
  assert.equal(ENVIRONMENT_LABELS.tyres, "Tyre wall");
  assert.ok(ENVIRONMENTS.includes("tyres"), "stage files may use it");
  assert.equal(lookDefaults("tyres"), LOOK_DEFAULTS);
});

test("stacks run along both sides and the back, just outside the floor; none up range", () => {
  const s = tyreStacks(bay);
  assert.ok(s.length > 100);
  for (const t of s) {
    const d = outsideDistance([t.x, t.z], bay);
    assert.ok(d > TYRE.radius * 0.8 && d < TYRE.radius * 2.5, `stack at ${t.x},${t.z} is ${d} m out`);
    assert.ok(t.z > -0.5, "nothing up range of the bay");
    assert.ok(t.count >= 5 && t.count <= 6);
  }
  assert.ok(s.some((t) => t.x < -10) && s.some((t) => t.x > 10) && s.some((t) => t.z > 30));
});

test("stacks stand side by side without overlapping, and the same every time", () => {
  const s = tyreStacks(bay);
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
    assert.ok(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z) >= TYRE.radius * 2 - 1e-9, `${i} and ${j} overlap`);
  }
  assert.deepEqual(tyreStacks(bay), s);
});

test("a tapered bay: the stacks follow its outline", () => {
  const tb = { width: 20, depth: 30, shape: "taper", narrowEnd: "back", narrowWidth: 10 };
  for (const t of tyreStacks(tb)) {
    const d = outsideDistance([t.x, t.z], tb);
    assert.ok(d > TYRE.radius * 0.8 && d < TYRE.radius * 2.5);
  }
});

test("the concrete wall stands behind the tyres, sides and back", () => {
  const w = tyreWallSegments(bay);
  assert.equal(w.length, 3);
  for (const seg of w) {
    for (const p of [seg.from, seg.to]) assert.ok(outsideDistance(p, bay) > TYRE.radius * 2 - 1e-6);
  }
});

test("the 3D surroundings: tyres and wall, built from the bay", () => {
  const env = createEnvironment("tyres", bay);
  const tyres = env.group.getObjectByName("tyre-stacks");
  assert.ok(tyres?.isInstancedMesh);
  assert.equal(tyres.count, tyreStacks(bay).reduce((n, t) => n + t.count, 0));
  assert.ok(env.group.getObjectByName("tyre-wall-concrete"));
  env.dispose();
});

// Review findings.
const WD = 2 * TYRE.radius + TYRE.gap + TYRE.wallGap + TYRE.wallThick / 2;
const SHAPES = [
  { width: 20, depth: 30 },
  { width: 20, depth: 30, shape: "u", armWidth: 9.5, baseDepth: 15 },            // a 1 m slot
  { width: 20, depth: 30, shape: "u", armWidth: 5, baseDepth: 15 },
  { width: 20, depth: 30, shape: "notch", notchSide: "left", notchWidth: 1, notchDepth: 1 },   // 1 m edges
  { width: 20, depth: 30, shape: "t", stemWidth: 6, stemDepth: 10 },
  { width: 20, depth: 30, shape: "taper", narrowEnd: "front", narrowWidth: 8 },
];

test("on every bay shape the stacks never overlap and the wall never runs into the tyres or the floor", () => {
  for (const b of SHAPES) {
    const s = tyreStacks(b);
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
      assert.ok(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z) >= TYRE.radius * 2 - 1e-9, `${b.shape} stacks ${i}, ${j}`);
    }
    const T2 = TYRE.wallThick / 2;
    for (const { from, to } of tyreWallSegments(b)) {
      for (let k = 0; k <= 40; k++) {
        const p = [from[0] + ((to[0] - from[0]) * k) / 40, from[1] + ((to[1] - from[1]) * k) / 40];
        assert.ok(outsideDistance(p, b) >= WD - T2 - 1e-6, `${b.shape}: the wall at ${p} is ${outsideDistance(p, b)} m out`);
      }
      // The wall as a box (its length by its thickness): clear of every tyre.
      const L = Math.hypot(to[0] - from[0], to[1] - from[1]), u = [(to[0] - from[0]) / L, (to[1] - from[1]) / L];
      for (const t of s) {
        const v = [t.x - from[0], t.z - from[1]], along = v[0] * u[0] + v[1] * u[1], across = Math.abs(v[0] * -u[1] + v[1] * u[0]);
        const dx = Math.max(0, -along, along - L), dz = Math.max(0, across - T2);
        assert.ok(Math.hypot(dx, dz) >= TYRE.radius - 1e-6, `${b.shape}: the wall runs through a stack at ${t.x},${t.z}`);
      }
    }
  }
});

test("the wall's outside corners meet without a gap or an overlap", () => {
  const T2 = TYRE.wallThick / 2, w = 10, d = 30;
  const boxes = tyreWallSegments({ width: 20, depth: 30 }).map(({ from, to }) => {
    const alongX = Math.abs(to[1] - from[1]) < 1e-9;
    return alongX ? { x0: Math.min(from[0], to[0]), x1: Math.max(from[0], to[0]), z0: from[1] - T2, z1: from[1] + T2 }
      : { x0: from[0] - T2, x1: from[0] + T2, z0: Math.min(from[1], to[1]), z1: Math.max(from[1], to[1]) };
  });
  const area = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(area(boxes[i], boxes[j]) < 1e-9, `walls ${i} and ${j} overlap`);
  for (const sx of [-1, 1]) {
    const corner = [sx * (w + WD + T2 - 0.001), d + WD + T2 - 0.001];
    assert.ok(boxes.some((b) => corner[0] > b.x0 && corner[0] < b.x1 && corner[1] > b.z0 && corner[1] < b.z1), `corner ${sx} filled`);
  }
});

test("a drawn bay keeps the Outdoor banks: no tyres or wall round its outer rectangle", () => {
  const b = drawnBay({ width: 10, depth: 10, rows: Array.from({ length: 10 }, () => "0".repeat(10)) });
  assert.deepEqual(tyreStacks(b), []);
  assert.deepEqual(tyreWallSegments(b), []);
});

test("a light tyre: few enough triangles for an iPad with hundreds of them", () => {
  const env = createEnvironment("tyres", bay);
  const geo = env.group.getObjectByName("tyre-stacks").geometry;
  const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  assert.ok(tris <= 320, `${tris} triangles a tyre`);
  env.dispose();
});

test("a bay tapered steeply toward the front keeps its side walls", async () => {
  const { cleanBay } = await import("../js/model/bay.js");
  for (const b of [{ width: 20, depth: 10, shape: "taper", narrowEnd: "front", narrowWidth: 4 }, { width: 20, depth: 15, shape: "taper", narrowEnd: "front", narrowWidth: 1 }]) {
    assert.equal(tyreWallSegments(cleanBay(b)).length, 3, JSON.stringify(b));
  }
});
