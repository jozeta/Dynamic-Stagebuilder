// Tyre wall surroundings: the Outdoor range with the bay ringed by stacked car tyres along its sides and
// back (the up-range side open), a concrete retaining wall behind them, after a club range photo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tyreStacks, tyreWallSegments, TYRE } from "../js/model/tyre-wall.js";
import { outsideDistance } from "../js/model/bay.js";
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
    assert.ok(Math.hypot(s[i].x - s[j].x, s[i].z - s[j].z) > TYRE.radius * 1.7, `${i} and ${j} overlap`);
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
