// Switching surroundings never changes the stage: not the data, not the stage's 3D objects.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Group } from "three";
import { createStageView } from "../js/render/stage-view.js";
import { createEnvironment, ENVIRONMENT_NAMES } from "../js/render/environments/index.js";
import { everyPropStage } from "./fixtures.mjs";

const snapshot = (group) => group.children.map((c) => ({ id: c.userData.id, p: c.position.toArray(), r: c.rotation.toArray(), n: c.children.length }));

test("five surroundings exist", () => {
  assert.deepEqual(ENVIRONMENT_NAMES, ["technical", "outdoor", "tyres", "blueprint", "industrial"]);
});

test("Blueprint: an endless blue drafting ground with no bay floor or walls, fading into the distance", async () => {
  const { Box3, Vector3 } = await import("three");
  const env = createEnvironment("blueprint", { width: 20, depth: 30 });
  const ground = env.group.children.find((c) => c.userData.ground);
  assert.ok(ground, "a ground to place props on");
  const size = new Box3().setFromObject(ground).getSize(new Vector3());
  assert.ok(size.x >= 2000 && size.z >= 2000, `ground ${size.x} × ${size.z} m`);
  let tallest = 0;
  env.group.traverse((c) => { if (c.isMesh && !c.userData.ground) tallest = Math.max(tallest, new Box3().setFromObject(c).getSize(new Vector3()).y); });
  assert.ok(tallest < 0.05, `nothing stands up out of the drawing (tallest ${tallest} m)`);
  let notes = 0;
  env.group.traverse((c) => { if (c.userData.blueprint) notes++; });
  assert.ok(notes >= 6, `drafting details: ${notes}`);
  assert.ok(env.fog && env.fog.color.getHex() === env.background.getHex(), "the ground fades into the background colour");
  env.dispose();
});

test("creating and disposing environments leaves the stage and its view untouched", () => {
  const stage = everyPropStage();
  const before = structuredClone(stage);
  const stageGroup = new Group();
  const view = createStageView(stageGroup);
  view.sync(stage);
  const viewBefore = snapshot(stageGroup);
  for (let i = 0; i < 2; i++) {
    for (const name of ENVIRONMENT_NAMES) {
      const env = createEnvironment(name, stage.bay);
      assert.ok(env.group.children.length > 0, name);
      assert.ok(env.lights.length > 0, name);
      assert.equal(env.group.getObjectById(stageGroup.id), undefined);
      env.dispose();
    }
  }
  assert.deepEqual(stage, before);
  assert.deepEqual(snapshot(stageGroup), viewBefore);
});

test("unknown environment names are refused", () => {
  assert.throws(() => createEnvironment("moon", { width: 20, depth: 30 }), /Unknown environment/);
});

test("instanced vegetation is disposed with the environment", () => {
  const env = createEnvironment("outdoor", { width: 20, depth: 30 });
  let disposed = 0;
  env.group.traverse((c) => { if (c.isInstancedMesh) c.addEventListener("dispose", () => disposed++); });
  env.dispose();
  assert.ok(disposed >= 2, `instanced meshes disposed: ${disposed}`);
});

import { applyLook } from "../js/render/environments/common.js";
import { LOOK_DEFAULTS } from "../js/model/look.js";

test("the look moves the sun with the hour and switches shadows, never touching the stage", () => {
  const stage = everyPropStage();
  const before = structuredClone(stage);
  for (const name of ENVIRONMENT_NAMES) {
    const env = createEnvironment(name, stage.bay);
    applyLook(env, { ...LOOK_DEFAULTS, sunAuto: true, hour: 13 }, stage.bay);
    const noonY = env.sunLight.position.y;
    applyLook(env, { ...LOOK_DEFAULTS, sunAuto: true, hour: 19, shadows: false, haze: 0 }, stage.bay);
    if (name === "industrial") assert.ok(Math.abs(env.sunLight.position.y - noonY) < 1e-6, "indoors: the lamps don't move");
    else assert.ok(env.sunLight.position.y < noonY, name);
    assert.equal(env.sunLight.castShadow, false);
    assert.equal(env.fog, ["outdoor", "tyres"].includes(name) ? null : env.baseFog, "no haze: Blueprint and Technical keep their distance fade");
    env.dispose();
  }
  assert.deepEqual(stage, before);
});

test("haze thickens the air at stage distances and shadow strength lightens shadows", () => {
  const env = createEnvironment("outdoor", { width: 20, depth: 30 });
  const fogAt = (haze, d) => { applyLook(env, { ...LOOK_DEFAULTS, haze }, { width: 20, depth: 30 }); return env.fog ? 1 - Math.exp(-((env.fog.density * d) ** 2)) : 0; };
  assert.equal(fogAt(0, 60), 0);
  assert.ok(fogAt(0.2, 60) > 0.05 && fogAt(0.2, 60) < 0.3, `light haze ${fogAt(0.2, 60)}`);
  assert.ok(fogAt(1, 60) > 0.4, `thick haze ${fogAt(1, 60)}`);
  applyLook(env, { ...LOOK_DEFAULTS, shadowStrength: 0.4 }, { width: 20, depth: 30 });
  assert.equal(env.sunLight.shadow.intensity, 0.4);
  env.dispose();
});

test("the Outdoor ground can be switched without touching the stage", async () => {
  const { LOOK_DEFAULTS } = await import("../js/model/look.js");
  const stage = everyPropStage();
  const before = structuredClone(stage);
  const env = createEnvironment("outdoor", stage.bay);
  assert.equal(typeof env.setGround, "function");
  for (const ground of ["dark-sand", "gravel", "sand"]) {
    applyLook(env, { ...LOOK_DEFAULTS, ground }, stage.bay);
    assert.equal(env.ground, ground);
  }
  env.dispose();
  assert.deepEqual(stage, before);
});

test("Blueprint: a worn drafting sheet with comments, arrows and marks round the stage, keeping the bay clear", async () => {
  const { Box3, Vector3 } = await import("three");
  const { sheetMarks } = await import("../js/render/environments/blueprint.js");
  const bay = { width: 20, depth: 30 };
  const env = createEnvironment("blueprint", bay);
  const sheet = env.group.children.find((c) => c.userData.sheet);
  assert.ok(sheet, "a drawing sheet lies on the paper");
  const s = new Box3().setFromObject(sheet).getSize(new Vector3());
  assert.ok(s.x >= 80 && s.z >= 80, `sheet ${s.x} × ${s.z} m`);
  env.dispose();
  const marks = sheetMarks(bay, 7);
  assert.ok(marks.length >= 30, `${marks.length} marks`);
  const kinds = new Set(marks.map((m) => m.kind));
  for (const k of ["note", "arrow", "cloud", "callout", "stamp", "scribble", "stain", "dimension"]) assert.ok(kinds.has(k), k);
  assert.equal(kinds.has("plan"), false, "no house plans");
  for (const m of marks) {
    const out = m.x < -bay.width / 2 - 3 || m.x > bay.width / 2 + 3 || m.z < -3 || m.z > bay.depth + 3;
    assert.ok(out, `${m.kind} at ${m.x.toFixed(1)}, ${m.z.toFixed(1)} stays out of the bay`);
  }
});

test("Outdoor foliage comes in kinds: trees, bushes and grass for each, bare banks for none", async () => {
  const { buildFoliage, FOLIAGE_KINDS } = await import("../js/render/environments/foliage.js");
  const { FOLIAGE, cleanLook } = await import("../js/model/look.js");
  assert.deepEqual(FOLIAGE.map((f) => f.id), FOLIAGE_KINDS, "the menu and the builder know the same kinds");
  const bay = { width: 20, depth: 30 };
  const shape = {};
  for (const kind of FOLIAGE_KINDS) {
    const g = buildFoliage(bay, kind);
    let meshes = 0;
    g.traverse((o) => { if (o.isMesh) meshes++; });
    shape[kind] = meshes;
    if (kind === "none") assert.equal(meshes, 0, "bare banks");
    else assert.ok(meshes > 20, `${kind}: ${meshes} meshes`);
  }
  assert.notEqual(shape.nordic, shape.desert, "the kinds differ");
  assert.equal(cleanLook({ foliage: "jungle" }).foliage, "nordic", "unknown: the Outdoor default");
  assert.equal(cleanLook({ foliage: "nordic" }).foliage, "nordic");
});

test("changing the foliage swaps the plants and never touches the stage", () => {
  const stage = everyPropStage();
  const before = structuredClone(stage);
  const env = createEnvironment("outdoor", stage.bay);
  const names = () => env.group.children.map((c) => c.name).filter((n) => n.startsWith("foliage-"));
  assert.deepEqual(names(), ["foliage-nordic"], "the default kind, built once");
  applyLook(env, { ...LOOK_DEFAULTS, foliage: "desert" }, stage.bay);
  assert.deepEqual(names(), ["foliage-desert"], "one set of plants at a time");
  applyLook(env, { ...LOOK_DEFAULTS, foliage: "none" }, stage.bay);
  assert.deepEqual(names(), ["foliage-none"]);
  env.dispose();
  assert.deepEqual(stage, before);
});

test("changing the Outdoor ground recolours the stones and the earth banks to match", async () => {
  const { GROUND_PALETTE } = await import("../js/render/environments/ground.js");
  const { GROUNDS } = await import("../js/model/look.js");
  assert.deepEqual(Object.keys(GROUND_PALETTE).sort(), GROUNDS.map((g) => g.id).sort(), "a palette for every ground");
  const stage = everyPropStage();
  const env = createEnvironment("outdoor", stage.bay);
  const groundMesh = env.group.children[0].children.find((c) => c.userData.ground);
  const stones = env.group.children[0].children.find((c) => c.isInstancedMesh);
  // A point high on the back bank.
  const pos = groundMesh.geometry.attributes.position, col = groundMesh.geometry.attributes.color;
  let i = 0, best = -1;
  for (let k = 0; k < pos.count; k++) if (pos.getY(k) > best) { best = pos.getY(k); i = k; }
  const bank = () => [col.getX(i), col.getY(i), col.getZ(i)].map((v) => +v.toFixed(3));
  applyLook(env, { ...LOOK_DEFAULTS, ground: "sand" }, stage.bay);
  const sandBank = bank(), sandStone = stones.material.color.getHexString();
  applyLook(env, { ...LOOK_DEFAULTS, ground: "red-dirt" }, stage.bay);
  const red = bank();
  assert.notDeepEqual(red, sandBank, "the bank changed colour");
  assert.ok(red[0] - red[2] > sandBank[0] - sandBank[2], "redder on red dirt");
  assert.notEqual(stones.material.color.getHexString(), sandStone, "the stones changed colour");
  applyLook(env, { ...LOOK_DEFAULTS, ground: "gravel" }, stage.bay);
  const g = stones.material.color;
  assert.ok(Math.abs(g.r - g.b) < 0.08, "grey stones on gravel");
  env.dispose();
});
