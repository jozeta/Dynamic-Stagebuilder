// Distances on screen: lines just above the ground with their lengths (model/distances.js
// screenDistances). Top view's legs are drawn like the printed distance sheet; the line between two
// selected things is fainter and dashed. Rebuilt only when the distances change; never clickable.
import * as THREE from "three";
import { createLabel } from "./labels.js";

const Y = 0.03;                 // just above the ground, under the props
const LABEL_Y = 0.35;
// Labels keep one size on screen however far the view zooms: a height in screen terms (with a
// share of the view's height: text about 13 px on an 800 px tall view), not in metres.
const LABEL_SCREEN_H = 0.013;
const noPick = () => {};

export function createDistanceOverlay(parent, { makeLabel = createLabel } = {}) {
  let group = null, key = "";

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
    s.scale.multiplyScalar(LABEL_SCREEN_H / (s.scale.y || 1));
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

  return { show, clear };
}
