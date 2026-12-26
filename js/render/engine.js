// The Three.js renderer, scene and render loop. Renders on demand: call requestRender() after a change.
// Scene layout: environment (ground, sky, surroundings), stage (props, built from stage data) and
// helper (selection, gizmos) groups. Environments never touch the stage group.
import * as THREE from "three";
import { createEnvironment, applyLook } from "./environments/index.js";
import { cloudDrift } from "../model/look.js";
import { wearTree, wearStrength, hiddenFromContactShadows, whileHidden } from "./wear.js";

export function createEngine(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;   // warm, filmic highlights like a photo
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 1000);
  const pmrem = new THREE.PMREMGenerator(renderer);
  camera.position.set(-14, 16, -10);
  camera.lookAt(0, 0, 15);

  const groups = { environment: new THREE.Group(), stage: new THREE.Group(), helper: new THREE.Group() };
  groups.environment.name = "environment";
  groups.stage.name = "stage";
  groups.helper.name = "helper";
  scene.add(groups.environment, groups.stage, groups.helper);

  // Contact shadows (a per-browser choice, setContactShadows): a screen-space ambient occlusion pass, loaded the first
  // time it is switched on. It leaves out the helpers and whatever is not a solid surface.
  let contact = null, contactWanted = false, contactLoading = null;
  function loadContact() {
    contactLoading ??= Promise.all([
      import("three/addons/postprocessing/EffectComposer.js"), import("three/addons/postprocessing/RenderPass.js"),
      import("three/addons/postprocessing/GTAOPass.js"), import("three/addons/postprocessing/OutputPass.js"),
    ]).then(([{ EffectComposer }, { RenderPass }, { GTAOPass }, { OutputPass }]) => {
      const size = renderer.getSize(new THREE.Vector2());
      // Anti-aliased like the canvas: without it every edge turns jagged and the mesh panels'
      // cut-outs (alphaToCoverage) fringe white.
      const pr = renderer.getPixelRatio();
      const target = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType, samples: 4 });
      const composer = new EffectComposer(renderer, target);
      composer.addPass(new RenderPass(scene, camera));
      const ao = new GTAOPass(scene, camera, size.x, size.y);
      ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      ao.blendIntensity = 0.55;
      const drawDepthAndNormals = ao._renderOverride.bind(ao);
      ao._renderOverride = (...args) => {
        const hidden = [groups.helper];
        scene.traverseVisible((o) => { if (o !== groups.helper && hiddenFromContactShadows(o)) hidden.push(o); });
        whileHidden(hidden, () => drawDepthAndNormals(...args));     // each keeps its own visibility after
      };
      composer.addPass(ao);
      composer.addPass(new OutputPass());
      contact = composer;
      requestRender();
    }).catch((err) => { console.warn("Contact shadows are not available:", err); });
    return contactLoading;
  }

  const renderHooks = [];
  let pending = false;
  function frame() {
    pending = false;
    for (const fn of renderHooks) fn();
    env?.beforeRender?.(camera);              // surroundings that change with the view (a roof seen from above)
    renderNow();
  }
  // The contact shadow buffers follow the canvas (and the large one print renders at).
  const drawSize = new THREE.Vector2();
  let contactSize = "";
  /** Draw the scene now, as the screen shows it (print uses this for its 3D picture). */
  function renderNow() {
    wearTree(groups.stage);                   // new props and surroundings take the wear layer (once per material)
    wearTree(groups.environment);
    if (!contactWanted || !contact) { renderer.render(scene, camera); return; }
    renderer.getSize(drawSize);
    const key = `${renderer.getPixelRatio()}:${drawSize.x}x${drawSize.y}`;
    if (key !== contactSize) { contactSize = key; contact.setPixelRatio(renderer.getPixelRatio()); contact.setSize(drawSize.x, drawSize.y); }
    contact.render();
  }
  function requestRender() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(frame);
  }
  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    requestRender();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  // Swap the surroundings: ground, lights, background and fog. The stage group is never touched.
  let env = null;
  let reflection = null;              // the WebGLRenderTarget behind scene.environment
  function setLook(look, bay) {
    if (!env) return;
    applyLook(env, look, bay);
    scene.fog = env.fog;
    renderer.toneMappingExposure = env.exposure ?? 1.05;
    wearStrength.value = look.wear ?? 0.5;
    requestRender();
  }

  function setEnvironment(name, bay, look = null) {
    if (env) {
      groups.environment.remove(env.group);
      for (const l of env.lights) { groups.environment.remove(l); if (l.target) groups.environment.remove(l.target); }
      env.dispose();
    }
    env = createEnvironment(name, bay, { onUpdate: requestRender });
    groups.environment.add(env.group);
    for (const l of env.lights) { groups.environment.add(l); if (l.target) groups.environment.add(l.target); }
    scene.background = env.background;
    scene.fog = env.fog;
    // Image-based light from the environment's own sky (reflections and soft fill only; the sky
    // texture is never shown as the backdrop).
    // The previous one's PMREM render target is freed whole (its texture alone would leave the target).
    reflection?.dispose();
    reflection = env.reflectionSky ? pmrem.fromEquirectangular(env.reflectionSky) : null;
    scene.environment = reflection?.texture ?? null;
    scene.environmentIntensity = env.reflectionStrength ?? 0;
    renderer.toneMappingExposure = env.exposure ?? 1.05;
    if (look) setLook(look, bay);
    requestRender();
  }

  return {
    scene, camera, renderer, groups, requestRender, renderNow, resize, setEnvironment, setLook,
    /** Contact shadows on or off (Settings → Environment, kept per browser). */
    setContactShadows(on) { contactWanted = on === true; if (contactWanted) loadContact(); requestRender(); },
    onRender(fn) { renderHooks.push(fn); },
    /** Move the rain or snow to where `seconds` of Play have brought it; true while something falls. */
    tickWeather(seconds) { return env?.weather ? env.weather.tick(seconds) : false; },
    /** Move the clouds to where `seconds` of Play have drifted them; true if they are there and moving. */
    driftClouds(look, seconds) {
      const c = env?.clouds;
      if (!c || !c.mesh.visible) return false;
      c.setDrift(cloudDrift(look, seconds));
      return (look.cloudSpeed ?? 0) > 0;
    },
    dispose() { observer.disconnect(); renderer.dispose(); },
  };
}
