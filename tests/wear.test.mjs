// Wear and contact shadows: the worn look on every prop and surroundings element (a shader layer
// of grime, dust at the base and fine dents, at a strength set in Settings) and the soft shadows
// where things meet the ground (a screen-space pass that leaves cut-out and see-through meshes out).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { cleanLook, LOOK_DEFAULTS, TECHNICAL_LOOK, BLUEPRINT_LOOK, INDUSTRIAL_LOOK, lookDefaults } from "../js/model/look.js";
import { wearMaterial, wearTree, wearStrength, hiddenFromContactShadows, whileHidden } from "../js/render/wear.js";
import { getMaterial } from "../js/render/materials.js";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { loadContactShadows, saveContactShadows } = await import("../js/ui/prefs.js");
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";

test("every surroundings' look starts at half wear", () => {
  for (const look of [LOOK_DEFAULTS, TECHNICAL_LOOK, BLUEPRINT_LOOK, INDUSTRIAL_LOOK, lookDefaults("tyres")]) assert.equal(look.wear, 0.5);
});

test("contact shadows are this browser's choice, not the stage's: on until turned off, and remembered", () => {
  assert.equal("contactShadows" in LOOK_DEFAULTS, false, "a stage's look never switches them back on");
  assert.equal("contactShadows" in cleanLook({ contactShadows: true }), false);
  assert.equal(loadContactShadows(), true);
  saveContactShadows(false);
  assert.equal(loadContactShadows(), false);
  saveContactShadows(true);
  assert.equal(loadContactShadows(), true);
  store.set("dsb:contact-shadows", "maybe");
  assert.equal(loadContactShadows(), true);
});

test("a saved look's wear is kept within 0–1, and older stages get the defaults", () => {
  assert.equal(cleanLook({ wear: 1.7 }).wear, 1);
  assert.equal(cleanLook({ wear: -2 }).wear, 0);
  assert.equal(cleanLook({ wear: 0.2 }).wear, 0.2);
  assert.equal(cleanLook({ wear: "lots" }).wear, 0.5);
  assert.equal(cleanLook({}).wear, 0.5);
});

// Runs a material's shader hook on the real standard shader, as the renderer would.
function compiled(material) {
  const lib = THREE.ShaderLib.physical;
  const shader = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  material.onBeforeCompile(shader, null);
  return shader;
}

test("an opaque standard material gets the wear layer once", () => {
  const m = new THREE.MeshStandardMaterial({ color: 0x3355aa });
  assert.equal(wearMaterial(m), true);
  assert.equal(wearMaterial(m), false, "already worn");
  const s = compiled(m);
  assert.equal(s.uniforms.uWear, wearStrength, "every worn material follows the one strength setting");
  assert.match(s.vertexShader, /vWearPos = /);
  for (const part of ["wGrime", "wDirt", "uWear", "dFdx(hh)"]) assert.ok(s.fragmentShader.includes(part), part);
  assert.match(m.customProgramCacheKey(), /wear/);
});

test("physical materials (painted drums, car bodies) are worn too", () => {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x224488 });
  assert.equal(wearMaterial(m), true);
  assert.ok(compiled(m).fragmentShader.includes("wDirt"));
});

test("cut-outs, see-through and unlit materials are left as they are", () => {
  assert.equal(wearMaterial(new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.4 })), false);
  assert.equal(wearMaterial(new THREE.MeshStandardMaterial({ alphaTest: 0.5 })), false);
  assert.equal(wearMaterial(new THREE.MeshStandardMaterial({ alphaToCoverage: true })), false);
  assert.equal(wearMaterial(new THREE.MeshBasicMaterial()), false);
  const own = new THREE.MeshStandardMaterial();
  own.userData.noWear = true;
  assert.equal(wearMaterial(own), false);
});

test("a material's own shader hook still runs, and its program key is kept apart", () => {
  const m = new THREE.MeshStandardMaterial();
  let ran = 0;
  m.onBeforeCompile = (sh) => { ran++; sh.fragmentShader = `// own\n${sh.fragmentShader}`; };
  m.customProgramCacheKey = () => "own-key";
  wearMaterial(m);
  const s = compiled(m);
  assert.equal(ran, 1);
  assert.match(s.fragmentShader, /^\/\/ own/);
  assert.ok(s.fragmentShader.includes("wDirt"));
  assert.match(m.customProgramCacheKey(), /own-key/);
  assert.match(m.customProgramCacheKey(), /wear/);
});

test("a scene tree is worn throughout, except the ground, which has its own photo surface", () => {
  const root = new THREE.Group();
  const prop = new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()]);
  const groundMat = new THREE.MeshStandardMaterial();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(), groundMat);
  ground.userData.ground = true;
  const tyres = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 4);
  root.add(prop, ground, tyres);
  wearTree(root);
  assert.ok(prop.material.every((m) => m.customProgramCacheKey().includes("wear")));
  assert.ok(tyres.material.customProgramCacheKey().includes("wear"));
  assert.ok(!groundMat.customProgramCacheKey().includes("wear"));
});

test("instanced meshes (the tyre stacks) take each instance's own position for the wear", () => {
  const m = new THREE.MeshStandardMaterial();
  wearMaterial(m);
  assert.match(compiled(m).vertexShader, /instanceMatrix \* vec4\(transformed/);
});

test("contact shadows leave out cut-outs, see-through meshes, lines and labels", () => {
  const opaque = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const leaves = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({ alphaTest: 0.5 }));
  const ghost = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ transparent: true }));
  const mixed = new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial({ transparent: true })]);
  const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
  const label = new THREE.Sprite(new THREE.SpriteMaterial());
  assert.equal(hiddenFromContactShadows(opaque), false);
  for (const o of [leaves, ghost, mixed, line, label]) assert.equal(hiddenFromContactShadows(o), true, o.type);
});

test("the contact shadow pass still offers the hook used to leave meshes out (Three.js 0.187)", () => {
  assert.equal(typeof GTAOPass.prototype._renderOverride, "function");
});

test("markings stay clean: fault lines, painted lines, the start marker and route handles", () => {
  for (const name of ["fault-red", "line-white", "start-marker", "route-handle"]) {
    assert.equal(getMaterial(name).userData.noWear, true, name);
    assert.equal(wearMaterial(getMaterial(name)), false, name);
  }
});

test("a custom surroundings' plan drawing is never worn", () => {
  const root = new THREE.Group();
  const planMat = new THREE.MeshStandardMaterial();
  const plan = new THREE.Mesh(new THREE.PlaneGeometry(), planMat);
  plan.userData.plan = true;
  root.add(plan);
  wearTree(root);
  assert.ok(!planMat.customProgramCacheKey().includes("wear"));
});

test("hiding things for one pass puts back what each was, so a hidden helper group stays hidden", () => {
  const shown = new THREE.Group(), helper = new THREE.Group();
  helper.visible = false;                                  // Shooter's eye hides the helpers
  let during = null;
  whileHidden([shown, helper], () => { during = [shown.visible, helper.visible]; });
  assert.deepEqual(during, [false, false]);
  assert.equal(shown.visible, true);
  assert.equal(helper.visible, false);
  assert.throws(() => whileHidden([shown], () => { throw new Error("pass failed"); }));
  assert.equal(shown.visible, true, "put back even when the pass throws");
});
