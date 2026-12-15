// While something is selected, props standing between the camera and it turn see-through, so
// panning round a selected target never loses it behind a wall or another target. Sight lines run
// from the camera to the selection's centre and toward its corners; the whole prop one of them hits
// on the way is drawn with see-through copies of its materials (the shared materials are never
// changed) and casts no shadow, until it is out of the way again. Figures (the start and shooting
// positions: they fade on their own), what `skip(id)` names (lines, the route) and hidden props are
// left alone. Runs before every render but only looks again when the camera or the selection has
// moved, or the `tick` passed in changed (while props animate); clear() puts everything back (the
// printed picture, Shooter's eye).
import * as THREE from "three";

export const SEE_THROUGH_OPACITY = 0.25;
const MAX_CHECKED = 8;              // selected props looked at (a big multi-selection checks the first few)

export function createSeeThrough(root, objectFor, { skip = () => false } = {}) {
  const ray = new THREE.Raycaster();
  const faded = new Map();          // mesh → { material, castShadow } it had
  const copies = new WeakMap();     // material → its see-through copy
  const box = new THREE.Box3(), part = new THREE.Box3(), centre = new THREE.Vector3(), corner = new THREE.Vector3(), eye = new THREE.Vector3(), dir = new THREE.Vector3();
  let lastKey = "";

  // A see-through copy, brought up to date with its material each time (looks can change it).
  const copyOf = (m) => {
    if (!copies.has(m)) copies.set(m, m.clone());
    const c = copies.get(m);
    if (c.color && m.color) c.color.copy(m.color);
    if ("map" in m) c.map = m.map;
    // Cut-out materials (mesh netting) scale their cut-off too, or the faded netting would vanish.
    Object.assign(c, { transparent: true, opacity: m.opacity * SEE_THROUGH_OPACITY, depthWrite: false,
      alphaTest: m.alphaTest * SEE_THROUGH_OPACITY, alphaToCoverage: false });
    return c;
  };
  const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const isFigure = (top) => { let f = false; top.traverse((c) => { if (c.userData.fade) f = true; }); return f; };
  // The props' meshes only: a label floating above a target doesn't count toward its size.
  function meshBox(node, out) {
    out.makeEmpty();
    node.traverse((c) => {
      if (!c.isMesh || c.userData.label) return;
      if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
      out.union(part.copy(c.geometry.boundingBox).applyMatrix4(c.matrixWorld));
    });
    return out;
  }

  function restore(mesh) { const was = faded.get(mesh); mesh.material = was.material; mesh.castShadow = was.castShadow; faded.delete(mesh); }
  function clear() { for (const mesh of [...faded.keys()]) restore(mesh); lastKey = ""; }

  /**
   * Fade what stands between `camera` and the props with these ids (none: nothing is faded).
   * `tick`: anything that changes while props move on their own (Play's clock), so moving parts
   * are looked at again even with the camera and selection still.
   */
  function update(camera, ids, tick = 0) {
    const selected = new Set(ids.map(objectFor).filter(Boolean));
    camera.updateMatrixWorld();
    const key = `${camera.matrixWorld.elements.map((v) => v.toFixed(4)).join()}|${[...selected].map((n) => n.uuid).join()}|${root.children.length}|${tick}`;
    if (key === lastKey) return;
    lastKey = key;
    const inWay = new Set();
    if (selected.size) {
      // The other props that can be in the way, each with its box (rays test the box first).
      const others = root.children.filter((c) => !selected.has(c) && c.visible && !skip(c.userData.id) && !isFigure(c))
        .map((node) => ({ node, box: meshBox(node, new THREE.Box3()) })).filter((o) => !o.box.isEmpty());
      camera.getWorldPosition(eye);
      for (const node of [...selected].slice(0, MAX_CHECKED)) {
        if (meshBox(node, box).isEmpty()) continue;
        box.getCenter(centre);
        const points = [centre.clone()];
        for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
          points.push(corner.set(x, y, z).lerp(centre, 0.3).clone());     // a little inside each corner
        }
        for (const p of points) {
          const far = dir.subVectors(p, eye).length();
          if (far < 1e-6) continue;
          ray.set(eye, dir.normalize());
          ray.far = far;
          for (const o of others) {
            if (inWay.has(o.node) || !ray.ray.intersectsBox(o.box)) continue;
            if (ray.intersectObject(o.node, true).some((h) => h.object.isMesh && shown(h.object))) inWay.add(o.node);
          }
        }
      }
    }
    const meshes = new Set();
    for (const top of inWay) top.traverse((c) => { if (c.isMesh) meshes.add(c); });
    for (const mesh of [...faded.keys()]) if (!meshes.has(mesh) || !mesh.parent) restore(mesh);
    for (const mesh of meshes) {
      if (faded.has(mesh)) continue;
      faded.set(mesh, { material: mesh.material, castShadow: mesh.castShadow });
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copyOf) : copyOf(mesh.material);
      mesh.castShadow = false;                      // a see-through wall doesn't keep shading what's behind it
    }
  }

  /** True while this part of a prop is drawn see-through (clicks go through it to what's behind). */
  const isFaded = (object3d) => faded.has(object3d);

  return { update, clear, isFaded };
}
