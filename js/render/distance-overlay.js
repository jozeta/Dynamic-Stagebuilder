// Distances on screen: lines just above the ground with their lengths (model/distances.js
// screenDistances). Top view's legs are drawn like the printed distance sheet; the line between two
// selected things is fainter and dashed. Rebuilt only when the distances change; never clickable.
import * as THREE from "three";
import { createLabel } from "./labels.js";

const Y = 0.03;                 // just above the ground, under the props
const LABEL_Y = 0.35;
// Labels keep one size on screen however far the view zooms, whatever the camera's field of view
// and the view's height: LABEL_PX tall (the text about 13 px), set by fit() before each frame.
const LABEL_PX = 19;
const LABEL_SCREEN_H = 0.013;          // until the first fit()
const noPick = () => {};

export function createDistanceOverlay(parent, { makeLabel = createLabel } = {}) {
  let group = null, key = "", screenH = LABEL_SCREEN_H;

  function free(g) {
    g.traverse((o) => {
      if (o.isLine) { o.geometry.dispose(); o.material.dispose(); }
      else if (o.userData.dispose) o.userData.dispose();
      else if (o.isSprite) { o.material.map?.dispose(); o.material.dispose(); }
    });
  }

  function line(from, to, { pair = false } = {}) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(from[0], Y, from[1]), new THREE.Vector3(to[0], Y, to[1])]);
    const mat = pair
      ? new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.3, gapSize: 0.2, transparent: true, opacity: 0.45, depthTest: false })
      : new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.8, depthTest: false });
    const l = new THREE.Line(geo, mat);
    if (pair) l.computeLineDistances();
    l.renderOrder = 9;
    l.raycast = noPick;
    l.userData.pair = pair;
    return l;
  }

  function label(from, to, text) {
    const s = makeLabel(text);
    s.position.set((from[0] + to[0]) / 2, LABEL_Y, (from[1] + to[1]) / 2);
    if (s.material) s.material.sizeAttenuation = false;
    s.userData.aspect = s.scale.y ? s.scale.x / s.scale.y : 1;
    s.scale.set(s.userData.aspect * screenH, screenH, 1);
    s.raycast = noPick;
    return s;
  }

  /** Draw these distances ({ legs, pair } from screenDistances); nothing to draw clears the overlay. */
  function show({ legs = [], pair = null } = {}) {
    const next = JSON.stringify([legs.map((l) => [l.from, l.to, l.text]), pair && [pair.from, pair.to, pair.text]]);
    if (next === key) return;
    key = next;
    clear(false);
    if (!legs.length && !pair) return;
    group = new THREE.Group();
    group.name = "distances";
    for (const l of legs) group.add(line(l.from, l.to), label(l.from, l.to, l.text));
    if (pair) group.add(line(pair.from, pair.to, { pair: true }), label(pair.from, pair.to, pair.text));
    parent.add(group);
  }

  function clear(resetKey = true) {
    if (group) { parent.remove(group); free(group); group = null; }
    if (resetKey) key = "";
  }

  /**
   * Size the labels for this camera and view height (px). Without size attenuation a sprite's height
   * on screen is scale.y × projection[1][1] in clip space, i.e. scale.y × P11 × H / 2 pixels.
   */
  function fit(camera, heightPx) {
    const p11 = camera.projectionMatrix.elements[5];
    if (!(p11 > 0) || !(heightPx > 0)) return false;
    const next = (2 * LABEL_PX) / (heightPx * p11);
    if (Math.abs(next - screenH) < 1e-9) return false;
    screenH = next;
    group?.traverse((o) => { if (o.userData.aspect) o.scale.set(o.userData.aspect * screenH, screenH, 1); });
    return Boolean(group);
  }

  return { show, clear, fit };
}
