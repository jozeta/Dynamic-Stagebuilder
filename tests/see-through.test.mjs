// While something is selected, props standing between the camera and it turn see-through.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createSeeThrough, SEE_THROUGH_OPACITY } from "../js/render/see-through.js";

const shared = new THREE.MeshStandardMaterial({ color: 0x886644 });
function prop(id, x, z) {
  const g = new THREE.Group();
  g.userData.id = id;
  g.position.set(x, 0.5, z);
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared));
  return g;
}
function scene() {
  const root = new THREE.Group();
  const target = prop("target", 0, 10), wall = prop("wall", 0, 5), aside = prop("aside", 4, 5);
  root.add(target, wall, aside);
  root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 0.5, 0);
  camera.lookAt(0, 0.5, 10);
  camera.updateMatrixWorld(true);
  const nodes = { target, wall, aside };
  return { root, camera, nodes, objectFor: (id) => nodes[id] };
}
const mat = (g) => g.children[0].material;

test("a prop in front of the selected one turns see-through; others stay as they are", () => {
  const { root, camera, nodes, objectFor } = scene();
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target"]);
  assert.ok(mat(nodes.wall).transparent && Math.abs(mat(nodes.wall).opacity - SEE_THROUGH_OPACITY) < 1e-9, "the wall in the way");
  assert.equal(mat(nodes.target), shared, "the selected prop itself");
  assert.equal(mat(nodes.aside), shared, "a prop off to the side");
  assert.equal(shared.transparent, false, "the shared material is never changed");
});

test("moving the camera so nothing is in the way, or clearing the selection, makes it solid again", () => {
  const { root, camera, nodes, objectFor } = scene();
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target"]);
  camera.position.set(-6, 0.5, 10);
  camera.lookAt(0, 0.5, 10);
  camera.updateMatrixWorld(true);
  st.update(camera, ["target"]);
  assert.equal(mat(nodes.wall), shared, "panned round");
  camera.position.set(0, 0.5, 0);
  camera.updateMatrixWorld(true);
  st.update(camera, ["target"]);
  assert.notEqual(mat(nodes.wall), shared);
  st.update(camera, []);
  assert.equal(mat(nodes.wall), shared, "nothing selected");
});

test("a selected prop is never faded, even when it stands in front of another selected one", () => {
  const { root, camera, nodes, objectFor } = scene();
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target", "wall"]);
  assert.equal(mat(nodes.wall), shared);
});

test("hidden props, lines and figures that fade on their own are left alone", () => {
  const { root, camera, nodes, objectFor } = scene();
  nodes.wall.visible = false;
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target"]);
  assert.equal(mat(nodes.wall), shared, "hidden");
  nodes.wall.visible = true;
  nodes.wall.children[0].userData.fade = { height: 1.8 };
  st.update(camera, ["target"]);
  assert.equal(mat(nodes.wall), shared, "a figure");
});

test("clear() puts every faded prop back (for the printed picture)", () => {
  const { root, camera, nodes, objectFor } = scene();
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target"]);
  st.clear();
  assert.equal(mat(nodes.wall), shared);
});

test("cards with several materials fade every one of them", () => {
  const { root, camera, nodes, objectFor } = scene();
  const edge = new THREE.MeshStandardMaterial();
  const card = nodes.wall.children[0];
  card.geometry.clearGroups();
  card.geometry.addGroup(0, Infinity, 0);          // the face material, as on an extruded card
  card.material = [shared, edge];
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target"]);
  const m = nodes.wall.children[0].material;
  assert.ok(Array.isArray(m) && m.every((x) => x.transparent && x !== shared && x !== edge));
  st.clear();
  assert.deepEqual(nodes.wall.children[0].material, [shared, edge]);
});

test("a whole figure (its depth mesh too) is never faded", () => {
  const { root, camera, nodes, objectFor } = scene();
  const skin = nodes.wall.children[0];
  const depth = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared);
  skin.userData.fade = { height: 1.8, depth };
  nodes.wall.add(depth);
  root.updateMatrixWorld(true);
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target"]);
  assert.equal(depth.material, shared);
});

test("props named by skip (lines, the route) are left alone", () => {
  const { root, camera, nodes, objectFor } = scene();
  const st = createSeeThrough(root, objectFor, { skip: (id) => id === "wall" });
  st.update(camera, ["target"]);
  assert.equal(mat(nodes.wall), shared);
});

test("a see-through prop casts no shadow until it is solid again", () => {
  const { root, camera, nodes, objectFor } = scene();
  const m = nodes.wall.children[0];
  m.castShadow = true;
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target"]);
  assert.equal(m.castShadow, false);
  assert.ok(st.isFaded(m), "picking can tell it is see-through");
  st.clear();
  assert.equal(m.castShadow, true);
  assert.ok(!st.isFaded(m));
});

test("a copy follows later changes to its material (a new route colour)", () => {
  const { root, camera, nodes, objectFor } = scene();
  const own = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  nodes.wall.children[0].material = own;
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target"]);
  st.clear();
  own.color.set(0x00ff00);
  st.update(camera, ["target"]);
  assert.equal(nodes.wall.children[0].material.color.getHex(), 0x00ff00);
});

test("a label above the selected target doesn't count toward where it is", () => {
  const { root, camera, nodes, objectFor } = scene();
  // A tall prop right behind the camera's line over the target's top only: hit by a label-raised ray.
  const label = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), shared);
  label.userData.label = true;
  label.position.y = 3;
  nodes.target.add(label);
  const high = prop("high", 0, 5);
  high.position.y = 2.4;
  root.add(high);
  nodes.high = high;
  root.updateMatrixWorld(true);
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target"]);
  assert.equal(mat(high), shared, "only in front of the label, not the target");
});

test("cut-out netting fades instead of vanishing: its cut-off is scaled with its opacity", () => {
  const { root, camera, nodes, objectFor } = scene();
  nodes.wall.children[0].material = new THREE.MeshStandardMaterial({ alphaTest: 0.3, alphaToCoverage: true });
  const st = createSeeThrough(root, objectFor);
  st.update(camera, ["target"]);
  const m = mat(nodes.wall);
  assert.ok(m.alphaTest < m.opacity, `cut-off ${m.alphaTest} below opacity ${m.opacity}`);
  assert.equal(m.alphaToCoverage, false);
});
