// Wear: a shader layer on every opaque prop and surroundings element that makes it look used:
// grime blotches, a band of dust rising from the ground, rougher patches and fine dents. It is
// computed from the world position, so it needs no texture files and suits any shape. One shared
// strength (Settings → Wear, look.wear) drives every worn material, so moving the slider never
// recompiles a shader. Also: which objects the contact shadow pass leaves out.
/** The wear strength, 0 (clean, as built) … 1 (well used): one uniform shared by every worn material. */
export const wearStrength = { value: 0.5 };

const NOISE = /* glsl */ `
  uniform float uWear;
  varying vec3 vWearPos;
  float wHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float wNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(wHash(i), wHash(i + vec3(1,0,0)), f.x), mix(wHash(i + vec3(0,1,0)), wHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(wHash(i + vec3(0,0,1)), wHash(i + vec3(1,0,1)), f.x), mix(wHash(i + vec3(0,1,1)), wHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float wFbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * wNoise(p); p *= 2.07; a *= 0.5; } return s; }
`;

// Each piece goes in after one of the standard shader's own chunks.
const VERTEX_POSITION = /* glsl */ `
  #ifdef USE_INSTANCING
    vWearPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
    vWearPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif`;
const COLOUR = /* glsl */ `
  float wGrime = wFbm(vWearPos * 2.3);
  float wSpeck = wNoise(vWearPos * 38.0);
  diffuseColor.rgb *= mix(1.0, 0.8, smoothstep(0.45, 0.8, wGrime) * uWear);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.55, 0.45), smoothstep(0.9, 0.99, wSpeck) * 0.2 * uWear);
  float wDirt = pow(smoothstep(0.28 + 0.18 * wGrime, 0.0, vWearPos.y), 1.6) * uWear;   // dust from the ground up
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.34, 0.25), wDirt * 0.75);`;
const ROUGHNESS = /* glsl */ `
  roughnessFactor = clamp(roughnessFactor + (wGrime - 0.5) * 0.25 * uWear + wDirt * 0.3, 0.04, 1.0);`;
// Fine dents: a height made of noise, turned into a tilt of the normal from its screen-space slope.
const DENTS = /* glsl */ `
  {
    float hh = wFbm(vWearPos * 55.0) * 0.6 + wNoise(vWearPos * 160.0) * 0.4;
    vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition);
    vec3 r1 = cross(dpdy, normal), r2 = cross(normal, dpdx);
    float det = dot(dpdx, r1);
    vec3 grad = sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2);
    normal = normalize(abs(det) * normal - grad * 0.0045 * uWear);
  }`;

const after = (src, chunk, code) => src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);

function wearShader(shader) {
  shader.uniforms.uWear = wearStrength;
  shader.vertexShader = after(after(shader.vertexShader, "common", "varying vec3 vWearPos;"), "project_vertex", VERTEX_POSITION);
  let f = after(shader.fragmentShader, "common", NOISE);
  f = after(f, "color_fragment", COLOUR);
  f = after(f, "roughnessmap_fragment", ROUGHNESS);
  f = after(f, "normal_fragment_maps", DENTS);
  shader.fragmentShader = f;
}

const worn = new WeakSet();
/**
 * Give a material the wear layer (once). Left as they are: unlit materials, cut-outs (leaves,
 * grass, mesh panels), see-through ones (figures, helpers) and those marked `userData.noWear`.
 * A hook the material already has (rain on the ground, swaying plants) runs first.
 */
export function wearMaterial(m) {
  if (!m?.isMeshStandardMaterial || worn.has(m) || m.transparent || m.alphaTest > 0 || m.alphaToCoverage || m.userData.noWear) return false;
  worn.add(m);
  const own = m.onBeforeCompile, ownKey = m.customProgramCacheKey;
  const hadHook = Object.hasOwn(m, "onBeforeCompile");
  m.onBeforeCompile = (shader, renderer) => { if (hadHook) own.call(m, shader, renderer); wearShader(shader); };
  // Three.js reuses a compiled program by this key: worn ones must not share with plain ones.
  m.customProgramCacheKey = () => `${ownKey.call(m)}|wear`;
  m.needsUpdate = true;
  return true;
}

/** Wear every material in a tree, except the ground's (its own photo surface) and a plan drawing's. */
export function wearTree(root) {
  root.traverse((o) => {
    if (!o.isMesh || o.userData.ground || o.userData.plan) return;
    if (Array.isArray(o.material)) o.material.forEach(wearMaterial);
    else wearMaterial(o.material);
  });
}

/**
 * Left out of the contact shadow pass, which draws depth and normals as if every face were solid:
 * cut-outs (leaves, mesh panels) would darken as whole cards, and lines, labels and see-through
 * meshes are not surfaces at all.
 */
export function hiddenFromContactShadows(o) {
  if (o.isLine || o.isPoints || o.isSprite) return true;
  if (!o.isMesh) return false;
  return [].concat(o.material).some((m) => m && (m.transparent || m.alphaTest > 0 || m.alphaToCoverage));
}

/** Run `fn` with these objects hidden, then give each back the visibility it had (even if `fn` throws). */
export function whileHidden(objects, fn) {
  const was = objects.map((o) => o.visible);
  for (const o of objects) o.visible = false;
  try { return fn(); } finally { objects.forEach((o, i) => { o.visible = was[i]; }); }
}
