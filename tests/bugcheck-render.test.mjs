// Render-side bug fixes: GPU resources freed when the surroundings or a berm are rebuilt (shared
// materials kept), see-through re-checked while props animate, the weather's per-frame work and
// sway, and the 3D view's pointer handling (hidden routes, read-only, the rotate ring, long press,
// alignment guides, the move arrows' hover).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { disposeGroup } from "../js/render/environments/common.js";
import { createEnvironment } from "../js/render/environments/index.js";
import { setTemplate } from "../js/render/environments/custom.js";
import { createWeather } from "../js/render/environments/weather.js";
import { createStageView } from "../js/render/stage-view.js";
import { createSeeThrough } from "../js/render/see-through.js";
import { createMoveArrows } from "../js/render/move-arrows.js";
import { getMaterial, markShared } from "../js/render/materials.js";
import { buildProp } from "../js/render/builders/index.js";
import { attachPicking, alignTargets } from "../js/render/picking.js";
import { createEditor } from "../js/editor.js";

const disposed = (o) => { let d = false; o.addEventListener("dispose", () => { d = true; }); return () => d; };
const BAY = { width: 20, depth: 30 };
const BERM = { type: "berm", position: [0, 10], rotation: 0, params: { length: 6, depth: 3, height: 1.5, plants: "mixed" } };

// --- Bug 2a / 37: disposeGroup ---------------------------------------------------------------------

test("disposeGroup frees every texture of a material (ground normal/ao maps), material arrays too", () => {
  const g = new THREE.Group();
  const map = new THREE.Texture(), normalMap = new THREE.Texture(), aoMap = new THREE.Texture(), bump = new THREE.Texture();
  const dm = disposed(map), dn = disposed(normalMap), da = disposed(aoMap), db = disposed(bump);
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({ map, normalMap, aoMap, roughnessMap: aoMap })));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial({ bumpMap: bump })]));
  disposeGroup(g);
  assert.ok(dm());
  assert.ok(dn(), "normalMap not disposed");
  assert.ok(da(), "aoMap/roughnessMap not disposed");
  assert.ok(db(), "a texture in a material array not disposed");
});

test("disposeGroup leaves shared cached materials (getMaterial) and their textures alone", () => {
  const g = new THREE.Group();
  const shared = getMaterial("card-edge");
  const ds = disposed(shared);
  const tex = new THREE.Texture();
  const base = markShared(new THREE.MeshStandardMaterial({ map: tex }));
  const copy = base.clone();                       // a see-through copy shares the base's map
  delete copy.userData.shared;
  const dt = disposed(tex), dc = disposed(copy);
  g.add(new THREE.Mesh(new THREE.BoxGeometry(), shared), new THREE.Mesh(new THREE.BoxGeometry(), copy));
  disposeGroup(g);
  assert.equal(ds(), false, "a shared getMaterial() material was disposed");
  assert.equal(dt(), false, "a shared material's texture was disposed through a copy");
  assert.ok(dc(), "the copy itself is freed");
});

test("switching away from own surroundings keeps the shared materials its pieces used", () => {
  setTemplate({ id: "bug37", name: "T", pieces: [{ type: "barrel", position: [0, 5], rotation: 0, params: {} }] }, null);
  const env = createEnvironment("custom:bug37", BAY);
  const mats = new Set();
  env.group.traverse((c) => { if (c.isMesh && c.material?.userData?.shared) mats.add(c.material); });
  assert.ok(mats.size > 0, "the piece uses shared materials");
  const ds = [...mats].map(disposed);
  env.dispose();
  assert.ok(ds.every((d) => !d()), "a shared material was disposed with the surroundings");
});

// --- Bug 34: stage-view disposes InstancedMesh -------------------------------------------------------

test("stage-view frees a berm's instanced grass (InstancedMesh.dispose) on rebuild", () => {
  const root = new THREE.Group();
  const view = createStageView(root);
  const berm = { id: "b1", ...BERM };
  const stage = (o) => ({ settings: { environment: "outdoor", look: {} }, objects: [o], lines: [], start: null });
  view.sync(stage(berm));
  const inst = []; view.objectFor("b1").traverse((c) => { if (c.isInstancedMesh) inst.push(disposed(c)); });
  assert.ok(inst.length > 0, "berm has instanced plants");
  view.sync(stage({ ...berm, position: [1, 10] }));
  assert.ok(inst.every((d) => d()), "InstancedMesh.dispose() not called: instanceMatrix/instanceColor GPU buffers leak");
});

// --- Bug 33: see-through while animating -------------------------------------------------------------

test("see-through: an animated prop moving into the sight line is re-checked when the tick changes", () => {
  const root = new THREE.Group();
  const mk = (id, x) => { const n = new THREE.Group(); n.userData.id = id; const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()); m.position.y = 0.5; n.add(m); n.position.set(x, 0, id === "t" ? 10 : 5); root.add(n); return n; };
  mk("t", 0); const mover = mk("m", 5);
  root.updateMatrixWorld(true);
  const st = createSeeThrough(root, (id) => root.children.find((c) => c.userData.id === id));
  const cam = new THREE.PerspectiveCamera(); cam.position.set(0, 0.5, 0); cam.lookAt(0, 0.5, 10); cam.updateMatrixWorld();
  st.update(cam, ["t"], 1);
  assert.equal(st.isFaded(mover.children[0]), false);
  mover.position.x = 0; root.updateMatrixWorld(true);       // Play moves it into the way
  st.update(cam, ["t"], 2);
  assert.equal(st.isFaded(mover.children[0]), true, "mover in the way not faded (key unchanged)");
});

// --- Bugs 35 / 36: weather ---------------------------------------------------------------------------

test("weather: tick does no work when the time hasn't changed, but a settings change still redraws", () => {
  const env = { group: new THREE.Group() };
  const w = createWeather(BAY, env);
  w.set({ weather: "rain", weatherAmount: 1, windStrength: 0.3, wind: 0 });
  const attr = w.rain.geometry.attributes.position;
  w.tick(1);
  const v = attr.version;
  w.tick(1);
  assert.equal(attr.version, v, "re-uploaded the rain with the time unchanged");
  const before = Array.from(attr.array.slice(0, 6));
  w.set({ weather: "rain", weatherAmount: 1, windStrength: 1, wind: 90 });     // new wind: same time, new slant
  assert.ok(attr.version > v, "a settings change must redraw at the same time");
  assert.notDeepEqual(Array.from(attr.array.slice(0, 6)), before);
  const v2 = attr.version;
  w.tick(2);
  assert.ok(attr.version > v2, "a new time redraws");
});

test("weather: wind sways only plants, never the stones, and never a stage berm's shared grass", () => {
  setTemplate({ id: "bug36", name: "T", pieces: [{ ...BERM }] }, null);
  for (const name of ["outdoor", "custom:bug36"]) {
    const env = createEnvironment(name, BAY);
    env.weather.set({ weather: "none", windStrength: 0.6, wind: 0 });
    let swayed = 0;
    env.group.traverse((o) => {
      if (!o.isInstancedMesh) return;
      const patched = [].concat(o.material).some((m) => m.userData.weatherShader);
      if (patched) swayed++;
      assert.equal(patched, Boolean(o.userData.sway), `${name}: ${o.name || o.geometry.type} sway shader on a non-plant`);
    });
    if (name === "outdoor") assert.ok(swayed > 0, "outdoor plants sway");
    env.dispose();
  }
  const stageBerm = buildProp({ id: "b", ...BERM });
  stageBerm.traverse((o) => {
    if (o.isInstancedMesh) for (const m of [].concat(o.material)) assert.ok(!m.userData.weatherShader, "a stage berm's plants got the sway shader");
  });
});

// --- Pointer handling (picking.js) -------------------------------------------------------------------

class FakeEl extends EventTarget {
  constructor() { super(); this.cursor = ""; const self = this; this.style = { touchAction: "", setProperty(k, v) { if (k === "cursor") self.cursor = v; } }; }
  get clientWidth() { return 800; } get clientHeight() { return 600; }
  get offsetLeft() { return 0; } get offsetTop() { return 0; }
  get parentElement() { return null; }
  get ownerDocument() { return { pointerLockElement: null }; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600 }; }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
}
globalThis.window ??= new EventTarget();
globalThis.document ??= { createElement: () => new FakeEl() };

function harness({ stageView = null, seeThrough = () => false, editor = createEditor() } = {}) {
  const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.05, 1000);
  camera.position.set(0, 15, -5); camera.lookAt(0, 0, 6); camera.updateMatrixWorld();
  const engine = { camera, groups: { stage: new THREE.Group(), helper: new THREE.Group() }, requestRender() {}, onRender(fn) { this.hooks.push(fn); }, hooks: [] };
  const view = stageView ? stageView(engine.groups.stage) : createStageView(engine.groups.stage);
  const canvas = new FakeEl();
  const log = [];
  const dispatch = editor.dispatch;
  editor.dispatch = (a) => { log.push(a); return dispatch(a); };
  const rig = { controls: { enabled: true } };
  const picking = attachPicking({ engine, stageView: view, editor, cameraRig: rig, canvas, seeThrough });
  const screen = (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return [(v.x + 1) / 2 * 800, (1 - v.y) / 2 * 600]; };
  const fire = (type, [cx, cy], extra = {}) => { const e = new Event(type); Object.assign(e, { clientX: cx, clientY: cy, pointerId: 1, button: 0, shiftKey: false, pointerType: "mouse", ...extra }); canvas.dispatchEvent(e); };
  const tap = (pt, extra) => { fire("pointerdown", pt, extra); fire("pointerup", pt, extra); };
  const sync = () => { view.sync?.(editor.stage()); engine.groups.stage.updateMatrixWorld(true); picking.updateGizmo(); };
  const arrowsGroup = () => engine.groups.helper.getObjectByName("move-arrows");
  return { engine, view, canvas, log, editor, picking, screen, fire, tap, sync, arrowsGroup };
}

// A small stage group of hand-made nodes (id → node), like stage-view's, for the route tests.
function fakeView(build) {
  return (group) => {
    const items = new Map();
    build((id, node) => { node.userData.id = id; group.add(node); items.set(id, node); });
    group.updateMatrixWorld(true);
    return { objectFor: (id) => items.get(id), idFor: (o) => { for (; o; o = o.parent) if (o.parent === group) return o.userData.id; return undefined; } };
  };
}
const box = (w, h, d, at) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial()); m.position.set(...at); return m; };
function routeStage({ routeShown = true, blocker = null } = {}) {
  let blockMesh = null;
  const view = fakeView((add) => {
    const route = new THREE.Group();
    const leg = box(1, 0.1, 1, [0, 0.05, 6]);
    leg.userData.routeLeg = { to: "p1", points: [[0, 0], [0, 10]] };
    route.add(leg);
    route.visible = routeShown;
    add("route", route);
    if (blocker) {
      const n = new THREE.Group();
      blockMesh = box(1, 1, 1, [0, 7.5, 0.5]);           // on the sight line from the camera to the leg
      n.add(blockMesh);
      if (blocker === "hidden") n.visible = false;
      add("wall", n);
    }
  });
  return { view, blockMesh: () => blockMesh };
}

test("picking (bug 9): a hidden route can't be tapped (no invisible via point added)", () => {
  const { view } = routeStage({ routeShown: false });
  const h = harness({ stageView: view });
  h.tap(h.screen(0, 0.1, 6));
  assert.ok(!h.log.some((a) => a.type === "addVia"), "tapped a hidden route");
});

test("picking (bug 9): a hidden or see-through prop in front doesn't block the route", () => {
  for (const blocker of ["hidden", "faded"]) {
    const r = routeStage({ blocker });
    const h = harness({ stageView: r.view, seeThrough: (o) => blocker === "faded" && o === r.blockMesh() });
    h.tap(h.screen(0, 0.1, 6));
    assert.ok(h.log.some((a) => a.type === "addVia"), `${blocker} prop in front blocked the route`);
  }
});

test("picking (bug 10): no rotate ring or move arrows while the stage is read-only", () => {
  const ed = createEditor();
  ed.dispatch({ type: "place", propType: "barrel", position: [0, 6] });
  const id = ed.stage().objects[0].id;
  ed.setReadOnly(true);
  ed.dispatch({ type: "select", ids: [id] });
  const h = harness({ editor: ed });
  h.sync();
  assert.ok(!h.picking.gizmo.object, "rotate ring shown read-only");
  assert.equal(h.arrowsGroup().visible, false, "move arrows shown read-only");
  ed.setReadOnly(false);
  h.sync();
  assert.ok(h.picking.gizmo.object, "the ring comes back when editing");
});

test("picking (bug 11): a long press (context menu) is not also a tap on finger-up", () => {
  const ed = createEditor();
  ed.dispatch({ type: "setMode", mode: { place: "barrel" } });
  const h = harness({ editor: ed });
  const pt = h.screen(0, 0, 6);
  h.fire("pointerdown", pt, { pointerType: "touch" });
  h.canvas.dispatchEvent(Object.assign(new Event("longpress"), { pointerId: 1 }));
  h.fire("pointerup", pt, { pointerType: "touch" });
  assert.ok(!h.log.some((a) => a.type === "place"), "the long press also placed a prop");
  h.tap(pt);
  assert.ok(h.log.some((a) => a.type === "place"), "a plain tap still places");
});

function ringStage(rotation) {
  const ed = createEditor();
  ed.dispatch({ type: "place", propType: "barrel", position: [0, 6] });
  const id = ed.stage().objects[0].id;
  ed.dispatch({ type: "setRotation", id, value: rotation, fine: true });
  ed.dispatch({ type: "select", ids: [id] });
  const h = harness({ editor: ed });
  h.sync();
  return { h, ed, id };
}
const drag = (gizmo, fn = () => {}) => { gizmo.dispatchEvent({ type: "dragging-changed", value: true }); fn(gizmo.object); gizmo.dispatchEvent({ type: "dragging-changed", value: false }); };

test("picking (bug 15): clicking the rotate ring without turning it changes nothing", () => {
  const { h, ed } = ringStage(7);
  h.log.length = 0;
  drag(h.picking.gizmo);
  assert.equal(ed.stage().objects[0].rotation, 7, "a click snapped the prop's turn");
  assert.ok(!h.log.some((a) => a.type === "setRotation"), "a click added an undo step");
});

test("picking (bug 15): the ring's snap is relative to where the turn started", () => {
  const { h, ed } = ringStage(7);
  drag(h.picking.gizmo, (node) => { node.rotation.y -= (15 * Math.PI) / 180; });    // the ring turned one 15° step
  assert.equal(ed.stage().objects[0].rotation, 22);
});

test("picking (bug 22): alignment guides skip props in a hidden group", () => {
  const stage = { start: null, groups: [{ id: "g1", name: "G", hidden: true }], objects: [
    { id: "a", position: [0, 5] }, { id: "b", position: [3, 5], group: "g1" }, { id: "c", position: [4, 8], hidden: true }, { id: "d", position: [5, 9] }] };
  assert.deepEqual(alignTargets(stage, ["a"]), [[5, 9]]);
});

test("move arrows (bug 23): hiding them drops the hover tint", () => {
  const a = createMoveArrows();
  const x = a.group.children[1].userData.parts[0];
  const colour = x.material.color.getHex();
  a.show({ position: [0, 0], scale: 1 });
  a.hover("x");
  assert.notEqual(x.material.color.getHex(), colour);
  a.hide();
  assert.equal(x.material.color.getHex(), colour, "the yellow hover tint stuck");
  assert.equal(a.hover("x"), true, "the hovered handle was remembered across hide");
});

test("picking (bug 23): deselecting puts the cursor back", () => {
  const ed = createEditor();
  ed.dispatch({ type: "place", propType: "barrel", position: [0, 6] });
  ed.dispatch({ type: "select", ids: [ed.stage().objects[0].id] });
  const h = harness({ editor: ed });
  h.sync();
  for (const fn of h.engine.hooks) fn();
  h.arrowsGroup().updateMatrixWorld(true);
  h.fire("pointermove", h.screen(0, 0.02, 6));
  assert.equal(h.canvas.cursor, "move", "hovering the cube shows the move cursor");
  ed.dispatch({ type: "select", ids: [] });            // Esc
  h.sync();
  assert.equal(h.canvas.cursor, "", "the move cursor stuck after deselecting");
});
