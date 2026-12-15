// Weather outdoors (look.weather): rain as falling streaks or snow as drifting flakes in a box over
// and round the bay, a wet (darker, glossier) or snowy ground, and wind (look.windStrength, from
// look.wind's direction) that slants the rain and snow and sways the plants. Positions are worked
// out from the Play time, so a paused view (and the printed 3D view) holds still. Never touches
// the stage group, so an earth berm (a prop) stays dry and bare.
import * as THREE from "three";

const MAX = { rain: 9000, snow: 6000 };     // drops and flakes at full amount (half on touch devices)
const MARGIN = 15, HEIGHT = 22;              // metres round the bay, and the box's height
const STREAK = 0.05;                         // seconds of fall each rain streak shows

/** How rain or snow falls: [x, y, z] metres a second, for a wind strength 0–1 blowing toward `deg` (0 = down range, 90 = +x). */
export function fallVelocity(kind, strength, deg) {
  const a = (deg * Math.PI) / 180;
  const [down, side] = kind === "snow" ? [1.1, 2.6] : [9, 6];
  const h = Math.max(0, Math.min(1, strength)) * side;
  const v = [Math.sin(a) * h, -down, Math.cos(a) * h];
  return v.map((c) => (Math.abs(c) < 1e-12 ? 0 : c));
}

// Shared uniforms for the ground and plant shaders (one surroundings is shown at a time).
const U = { uWet: { value: 0 }, uSnow: { value: 0 }, uTime: { value: 0 }, uSway: { value: 0 }, uWindDir: { value: new THREE.Vector2(0, 1) } };

function groundShader(material) {
  if (material.userData.weatherShader) return;
  material.userData.weatherShader = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uWet: U.uWet, uSnow: U.uSnow });
    shader.fragmentShader = `uniform float uWet; uniform float uSnow;\n${shader.fragmentShader}`
      .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb *= 1.0 - 0.38 * uWet;                                    // wet: darker (after the ground's own tints)
        float wxLum = dot(diffuseColor.rgb, vec3(0.333));
        float wxSnow = clamp(uSnow * 1.7 - (0.45 - wxLum) * 0.5, 0.0, 1.0);    // snow lies first on the lighter grains
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.98, 1.0), wxSnow);`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.2, uWet * 0.8);
        roughnessFactor = mix(roughnessFactor, 0.85, uSnow);`);
  };
  material.customProgramCacheKey = () => "weather-ground";
  material.needsUpdate = true;
}

function swayShader(material) {
  if (material.userData.weatherShader || !material.isMeshStandardMaterial) return;
  material.userData.weatherShader = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: U.uTime, uSway: U.uSway, uWindDir: U.uWindDir });
    shader.vertexShader = `uniform float uTime; uniform float uSway; uniform vec2 uWindDir;\n${shader.vertexShader}`
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float wxSeed = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
        #else
          float wxSeed = 0.0;
        #endif
        float wxBend = uSway * max(position.y, 0.0) * (0.55 + 0.45 * sin(uTime * 1.9 + wxSeed + position.y * 0.6));
        transformed.xz += uWindDir * wxBend * 0.05;`);
  };
  material.customProgramCacheKey = () => "weather-sway";
  material.needsUpdate = true;
}

/** The weather for an outdoor surroundings: { group, rain, snow, box, ground, set(look), tick(seconds), count(), dispose() }. */
export function createWeather(bay, env) {
  const touch = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  const max = { rain: touch ? MAX.rain / 2 : MAX.rain, snow: touch ? MAX.snow / 2 : MAX.snow };
  const box = { minX: -bay.width / 2 - MARGIN, maxX: bay.width / 2 + MARGIN, minZ: -MARGIN, maxZ: bay.depth + MARGIN, minY: 0, maxY: HEIGHT };
  const W = box.maxX - box.minX, D = box.maxZ - box.minZ;
  let s = 97;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const seeds = (n) => { const a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([box.minX + rnd() * W, rnd() * HEIGHT, box.minZ + rnd() * D, rnd() * Math.PI * 2], i * 4); return a; };
  const rainSeed = seeds(max.rain), snowSeed = seeds(max.snow);

  const group = new THREE.Group();
  group.name = "weather";
  group.visible = false;
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max.rain * 6), 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xb9c6d2, transparent: true, opacity: 0.45, depthWrite: false }));
  rain.name = "weather-rain"; rain.frustumCulled = false;
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max.snow * 3), 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.95, depthWrite: false }));
  snow.name = "weather-snow"; snow.frustumCulled = false;
  group.add(rain, snow);

  const state = { kind: "none", n: 0, v: [0, -9, 0] };
  const ground = { wet: 0, snow: 0 };
  const wrap = (v, lo, span) => lo + ((((v - lo) % span) + span) % span);

  // The materials the weather changes: the surroundings' ground and its plants (marked
  // userData.sway where they are built: grass cards and bushes, not the stones), never the stage's
  // props (a berm's grass and bushes share module-level materials with the stage's berms).
  const shaded = () => {
    env.group.traverse((o) => {
      if (!o.isMesh || o.parent === group) return;
      for (const m of [].concat(o.material)) {
        if (!m) continue;
        if (o.userData.ground) groundShader(m);        // the surroundings' floor; stage props (a berm) stay as they are
        else if (o.isInstancedMesh && o.userData.sway) swayShader(m);
      }
    });
  };

  // The drops are worked out again only when the time or the settings changed (a paused view
  // draws every frame without redoing up to 9000 drops and re-uploading them).
  let drawnAt = null;                  // the time the drops were last placed for (null: settings changed)
  function tick(seconds) {
    U.uTime.value = seconds;                                   // the plants sway in any wind
    if (!group.visible || !state.n) return U.uSway.value > 0.01;
    if (seconds === drawnAt) return true;
    drawnAt = seconds;
    const [vx, vy, vz] = state.v;
    if (state.kind === "rain") {
      const p = rainGeo.attributes.position.array;
      const sx = vx * STREAK, sy = vy * STREAK, sz = vz * STREAK;
      for (let i = 0; i < state.n; i++) {
        const k = i * 4, j = i * 6;
        const x = wrap(rainSeed[k] + vx * seconds, box.minX, W), y = wrap(rainSeed[k + 1] + vy * seconds, 0, HEIGHT), z = wrap(rainSeed[k + 2] + vz * seconds, box.minZ, D);
        p[j] = x; p[j + 1] = y; p[j + 2] = z;
        p[j + 3] = x - sx; p[j + 4] = y - sy; p[j + 5] = z - sz;
      }
      rainGeo.attributes.position.needsUpdate = true;
    } else {
      const p = snowGeo.attributes.position.array;
      for (let i = 0; i < state.n; i++) {
        const k = i * 4, j = i * 3, ph = snowSeed[k + 3];
        const flutter = Math.sin(seconds * 0.9 + ph) * 0.35;
        p[j] = wrap(snowSeed[k] + vx * seconds + flutter, box.minX, W);
        p[j + 1] = wrap(snowSeed[k + 1] + vy * seconds, 0, HEIGHT);
        p[j + 2] = wrap(snowSeed[k + 2] + vz * seconds + Math.cos(seconds * 0.7 + ph) * 0.3, box.minZ, D);
      }
      snowGeo.attributes.position.needsUpdate = true;
    }
    return true;
  }

  let lastTime = 0;
  return {
    group, rain, snow, box, ground,
    /** Follow the look: kind, amount, wind; the ground's wetness or snow and the plants' sway. */
    set(look) {
      const kind = ["rain", "snow"].includes(look.weather) ? look.weather : "none";
      const amount = Math.max(0, Math.min(1, look.weatherAmount ?? 0.6));
      const strength = Math.max(0, Math.min(1, look.windStrength ?? 0.3));
      const deg = look.wind ?? 0;
      state.kind = kind;
      state.n = kind === "none" ? 0 : Math.round(max[kind] * (0.15 + 0.85 * amount));
      state.v = fallVelocity(kind === "none" ? "rain" : kind, strength, deg);
      group.visible = kind !== "none" && amount > 0;
      rain.visible = kind === "rain"; snow.visible = kind === "snow";
      rainGeo.setDrawRange(0, kind === "rain" ? state.n * 2 : 0);
      snowGeo.setDrawRange(0, kind === "snow" ? state.n : 0);
      ground.wet = kind === "rain" ? amount : 0;
      ground.snow = kind === "snow" ? amount : 0;
      U.uWet.value = ground.wet; U.uSnow.value = ground.snow;
      U.uSway.value = strength;
      const a = (deg * Math.PI) / 180;
      U.uWindDir.value.set(Math.sin(a), Math.cos(a));
      shaded();
      drawnAt = null;                  // new kind, amount or wind: place the drops again
      tick(lastTime);
    },
    /** Move to where `seconds` of Play has brought it; true while something is falling. */
    tick(seconds) { lastTime = seconds; return tick(seconds); },
    count: () => state.n,
    dispose() { U.uWet.value = 0; U.uSnow.value = 0; U.uSway.value = 0; },
  };
}
