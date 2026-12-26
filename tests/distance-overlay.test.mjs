import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createDistanceOverlay } from "../js/render/distance-overlay.js";

const fakeLabel = (text) => { const o = new THREE.Object3D(); o.userData.label = text; o.userData.disposed = 0; o.userData.dispose = () => o.userData.disposed++; return o; };
const legs = [{ from: [0, 5], to: [0, 9], text: "4.0 m" }, { from: [0, 9], to: [3, 9], text: "3.0 m" }];

test("draws a line and a label for each leg and for the pair", () => {
  const parent = new THREE.Group();
  const ov = createDistanceOverlay(parent, { makeLabel: fakeLabel });
  ov.show({ legs, pair: { from: [0, 5], to: [3, 9], text: "5.0 m" } });
  const lines = [], labels = [];
  parent.traverse((o) => { if (o.isLine) lines.push(o); if (o.userData.label) labels.push(o.userData.label); });
  assert.equal(lines.length, 3);
  assert.deepEqual(labels.sort(), ["3.0 m", "4.0 m", "5.0 m"]);
  const pairLine = lines.find((l) => l.userData.pair);
  assert.ok(pairLine.material.transparent && pairLine.material.opacity < 1, "the pair's line is dimmed");
  assert.ok(lines.every((l) => l.raycast.length === 0 || l.raycast() === undefined), "not clickable");
});

test("the same distances again rebuild nothing; nothing shown clears and frees it", () => {
  const parent = new THREE.Group();
  const ov = createDistanceOverlay(parent, { makeLabel: fakeLabel });
  ov.show({ legs, pair: null });
  const first = parent.children[0];
  ov.show({ legs: legs.map((l) => ({ ...l })), pair: null });
  assert.equal(parent.children[0], first, "unchanged: kept");
  let geo = null; first.traverse((o) => { if (o.isLine) geo = o.geometry; });
  let freed = false; geo.addEventListener("dispose", () => { freed = true; });
  ov.show({ legs: [], pair: null });
  assert.equal(parent.children.length, 0);
  assert.ok(freed, "geometry disposed");
});

test("labels keep their size on screen when zooming: Top view's and the pair's", () => {
  const parent = new THREE.Group();
  const sprite = (text) => { const s = new THREE.Sprite(new THREE.SpriteMaterial()); s.userData.label = text; return s; };
  const ov = createDistanceOverlay(parent, { makeLabel: sprite });
  ov.show({ legs, pair: { from: [0, 5], to: [3, 9], text: "5.0 m" } });
  const labels = [];
  parent.traverse((o) => { if (o.isSprite) labels.push(o); });
  assert.equal(labels.length, 3);
  for (const s of labels) {
    assert.equal(s.material.sizeAttenuation, false, `${s.userData.label} scales with the zoom`);
    assert.ok(s.scale.y > 0 && s.scale.y < 0.1, "a fixed screen height");
  }
});
