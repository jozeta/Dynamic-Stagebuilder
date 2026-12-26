// Tyre wall: the Outdoor range (ground, banks, plants, sky and light) with the bay ringed by stacked
// car tyres along its sides and back, a concrete retaining wall behind them, after a club range
// photo. Where the stacks and the wall go is in model/tyre-wall.js; this builds them.
import * as THREE from "three";
import { outdoor } from "./outdoor.js";
import { canvasTexture } from "./common.js";
import { heightAt } from "./terrain.js";
import { tyreStacks, tyreWallSegments, TYRE } from "../../model/tyre-wall.js";

// One tyre lying flat: its cross-section (tread, shoulders, side walls, bead) turned round y. The
// profile goes outward along the bottom, up the tread, inward along the top and down the hole, so
// every face points out.
function tyreGeometry() {
  const { inner: r0, radius: r1, height: h } = TYRE;
  // Few points and 16 sides: hundreds of tyres stay light on an iPad (about 290 triangles each).
  const pts = [
    [r0, h * 0.2], [r0 + 0.05, 0], [r1 - 0.05, 0.004], [r1 - 0.01, h * 0.18], [r1, h * 0.5],
    [r1 - 0.01, h * 0.82], [r1 - 0.05, h - 0.004], [r0 + 0.05, h], [r0, h * 0.8], [r0, h * 0.2],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 16);
  g.computeVertexNormals();
  return g;
}

// Rubber: near black with fine tread lines and dust, generated.
function rubberMaterial() {
  const map = canvasTexture(128, (g, s, rand) => {
    g.fillStyle = "#2b2b2c"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 64; i++) { g.fillStyle = `rgba(0,0,0,${0.25 + rand() * 0.2})`; g.fillRect((i / 64) * s, 0, 1, s); }
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(120,104,84,${rand() * 0.12})`; g.fillRect(rand() * s, rand() * s, 2, 2); }
  }, [8, 1], { seed: 71 });
  return new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.92, metalness: 0 });
}

// Cast concrete: grey with formwork panel joints, tie holes and rain streaks, generated.
function concreteMaterial() {
  const map = canvasTexture(256, (g, s, rand) => {
    g.fillStyle = "#a7a49d"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) { const v = 140 + rand() * 50; g.fillStyle = `rgba(${v},${v - 2},${v - 6},0.25)`; g.fillRect(rand() * s, rand() * s, 2, 2); }
    for (let i = 0; i < 26; i++) { const x = rand() * s; const grd = g.createLinearGradient(0, 0, 0, s); grd.addColorStop(0, "rgba(60,58,52,0.22)"); grd.addColorStop(1, "rgba(60,58,52,0)"); g.fillStyle = grd; g.fillRect(x, 0, 2 + rand() * 6, s * (0.3 + rand() * 0.6)); }
    g.fillStyle = "rgba(70,68,62,0.55)"; g.fillRect(0, 0, 2, s); g.fillRect(s / 2, 0, 1, s);             // panel joints
    g.fillStyle = "rgba(40,40,38,0.7)";
    for (const [u, v] of [[0.25, 0.3], [0.75, 0.3], [0.25, 0.75], [0.75, 0.75]]) { g.beginPath(); g.arc(u * s, v * s, 3, 0, Math.PI * 2); g.fill(); }   // tie holes
  }, [1, 1], { seed: 72 });
  return new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.95, metalness: 0 });
}

function buildTyres(bay) {
  const stacks = tyreStacks(bay);
  const total = stacks.reduce((n, s) => n + s.count, 0);
  const mesh = new THREE.InstancedMesh(tyreGeometry(), rubberMaterial(), Math.max(1, total));
  mesh.name = "tyre-stacks";
  mesh.castShadow = mesh.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const c = new THREE.Color();
  let i = 0;
  for (const s of stacks) {
    const ground = heightAt(s.x, s.z, bay);
    for (let k = 0; k < s.count; k++) {
      // Each tyre a little off the one below, turned its own way; the stack leans slightly.
      const wob = ((k * 7 + i) % 5) / 5 - 0.4;
      p.set(s.x + wob * 0.025 + s.tilt * k * TYRE.height, ground + k * TYRE.height, s.z + wob * 0.02);
      e.set(s.tilt * 0.5, s.turn + k * 1.3, s.tilt * 0.3);
      mesh.setMatrixAt(i, m.compose(p, q.setFromEuler(e), one));
      const shade = 0.85 + (((i * 37) % 11) / 11) * 0.3;            // some tyres dustier, some newer
      mesh.setColorAt(i, c.setRGB(shade, shade, shade * 0.97));
      i++;
    }
  }
  mesh.count = total;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function buildWall(bay) {
  const g = new THREE.Group();
  g.name = "tyre-wall-concrete";
  const mat = concreteMaterial();
  const H = TYRE.wallHeight, T = TYRE.wallThick, SINK = 0.4;         // sunk into the ground, so uneven ground leaves no gap
  for (const { from, to } of tyreWallSegments(bay)) {
    const L = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (L < 0.05) continue;
    const geo = new THREE.BoxGeometry(L, H + SINK, T);
    // The formwork panels (2.4 m wide, 1.2 m high in the texture) at real size on every face.
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (L / 2.4), uv.getY(k) * ((H + SINK) / 1.2));
    const mid = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const wall = new THREE.Mesh(geo, mat);
    wall.position.set(mid[0], heightAt(mid[0], mid[1], bay) + (H + SINK) / 2 - SINK, mid[1]);
    wall.rotation.y = Math.atan2(-(to[1] - from[1]), to[0] - from[0]);
    wall.castShadow = wall.receiveShadow = true;
    g.add(wall);
  }
  if (mat.map) { mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping; }
  return g;
}

export function tyres(bay, options = {}) {
  const env = outdoor(bay, options);
  env.group.add(buildTyres(bay), buildWall(bay));
  return env;
}
