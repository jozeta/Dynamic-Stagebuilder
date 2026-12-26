// Boot: wire the editor (stage data + undo) to the 3D view and the Låda Glass panels.
import * as THREE from "three";
import { createEngine } from "./render/engine.js";
import { createStageView } from "./render/stage-view.js";
import { createLabel } from "./render/labels.js";
import { createCameraRig } from "./render/camera.js";
import { attachPicking } from "./render/picking.js";
import { createEditor } from "./editor.js";
import { getProp } from "./model/props.js";
import { demoStage } from "./demo.js";
import { createToolbar } from "./ui/toolbar.js";
import { createCameraPad } from "./ui/camera-pad.js";
import { askName } from "./ui/name-prompt.js";
import { selectionCentre } from "./model/camera-move.js";
import { createLibrary } from "./ui/library.js";
import { createBayDrawer } from "./ui/bay-draw.js";
import { onEarthLoaded } from "./render/environments/ground.js";
import { MAX_SHAPES } from "./model/bay.js";
import { createInspector } from "./ui/inspector.js";
import { createStats } from "./ui/stats.js";
import { createRuleChecks } from "./ui/rule-checks.js";
import { attachShortcuts } from "./ui/shortcuts.js";
import { createAbout } from "./ui/about.js";
import { createBriefing } from "./ui/briefing.js";
import { createSettings } from "./ui/settings.js";
import { renderPrint, renderMatchPrint, imagesReady, createPrintHold } from "./ui/print.js";
import { h, icon } from "./ui/dom.js";
import { createStage, newStage } from "./model/stage.js";
import { validateStage } from "./model/schema.js";
import { openStore, memoryStore } from "./storage/db.js";
import { decodeShare, linkFor } from "./storage/share.js";
import { cleanMatch, briefingFor, dropStageEverywhere } from "./model/match.js";
import { projectRecord, sortProjects, nextProjectAfterDelete, upgradeRecord } from "./storage/projects.js";
import { exportFileName, stageToJson, matchToJson, matchFileName } from "./storage/files.js";
import { backupToJson, backupFileName, parseBackup, bytesToDataUrl, writeBackup } from "./storage/backup.js";
import { cleanFolder } from "./model/folders.js";

// Save text as a file download (a same-origin blob link, removed straight after).
function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
import { createProjects } from "./ui/projects.js";
import { createHelp } from "./ui/help.js";
import { createAnimator } from "./render/animate.js";
import { fadeFigures } from "./render/figure-fade.js";
import { createSeeThrough } from "./render/see-through.js";
import { createDistanceOverlay } from "./render/distance-overlay.js";
import { screenDistances } from "./model/distances.js";
import { looksStraightDown } from "./model/camera-view.js";
import { outdoorRange } from "./model/look.js";
import { createSurroundings } from "./ui/surroundings.js";
import { createMineApi } from "./ui/mine-api.js";
import { createBlankStage } from "./ui/blank-stage.js";
import { trackPresets } from "./ui/camera-presets.js";
import { libraryStage, STAGE_LIBRARY } from "./model/stage-library.js";
import { loadHidden, saveHidden, loadView, saveView, loadWalkSpeed, saveWalkSpeed, loadRunLook, saveRunLook, loadShapes, saveShapes, loadClub, saveClub, loadTopMeasures, saveTopMeasures, loadContactShadows, saveContactShadows } from "./ui/prefs.js";
import { withRunPart } from "./model/run-look.js";
import { setRunLook } from "./render/materials.js";
import { walkSpeed } from "./model/route.js";
import { revealOnSelect } from "./model/layout.js";
import { activationLinks } from "./model/activation.js";
import { isHidden } from "./model/layers.js";
import { measureText } from "./model/measure.js";
import { sightFrom, safetyRings } from "./model/safety.js";
import { eyeHeight } from "./model/positions.js";
import { createContextMenu } from "./ui/context-menu.js";
import { createLayers } from "./ui/layers.js";
import { createAutosave, saveStatusText } from "./storage/autosave.js";
import { newId } from "./model/id.js";

const canvas = document.getElementById("viewport");
let engine;
try {
  engine = createEngine(canvas);
  engine.setContactShadows(loadContactShadows());
} catch (err) {
  showViewportError(err);
  throw err;
}

// DES-STATES-1: if WebGL can't start, say so in the viewport instead of leaving it blank.
function showViewportError(err) {
  console.error(err);
  document.getElementById("boot-state")?.remove();
  canvas.hidden = true;
  canvas.parentElement.append(h("div", { class: "lg-state lg-state-error viewport-state", role: "alert" }, [
    h("p", { class: "lg-state-title", text: "The 3D view could not start" }),
    h("p", { class: "lg-state-text", text: "Your browser may have WebGL turned off. Try the latest Safari, Chrome or Edge, or restart the browser." }),
  ]));
}
const view = createStageView(engine.groups.stage, { labelFactory: createLabel });
const rig = createCameraRig(engine, canvas);
const presets = trackPresets(rig);               // which camera preset button shows as pressed
let speed = loadWalkSpeed();                     // Shooter's eye walking speed (per browser)
let viewLink = null;               // a view link's stage on screen, read-only (openView)
let runLook = loadRunLook();                     // how the shooter's run is drawn (per browser)
setRunLook(runLook);
rig.setPace(walkSpeed(speed).pace);
const about = createAbout();

let envKey = "";
let lookShown = null;
const highlight = new THREE.Group();
const preview = new THREE.Group();
const measuring = new THREE.Group();
const rings = new THREE.Group();                 // safety distances round the targets that ask for them
engine.groups.helper.add(highlight, preview, measuring, rings);
const RING_COLOR = { bad: 0xd9483b, warn: 0xf0b93a };
let ringsFor = null;

// Rebuilt when the stage changes: a flat ring and a distance label (on the shooter's side) for each
// rulebook distance of every target with Show safety distances on (and not hidden).
function drawRings(stage) {
  if (stage === ringsFor) return;
  ringsFor = stage;
  for (const c of [...rings.children]) { rings.remove(c); c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); }
  for (const o of stage.objects) {
    if (!o.safetyRings || isHidden(stage, o)) continue;
    for (const r of safetyRings(o)) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r.radius - 0.05, r.radius + 0.05, 128),
        new THREE.MeshBasicMaterial({ color: RING_COLOR[r.level], transparent: true, opacity: 0.9, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(o.position[0], 0.025, o.position[1]);
      ring.renderOrder = 4;
      const label = createLabel(r.label);
      label.scale.multiplyScalar(2);
      label.position.set(o.position[0], 0.35, o.position[1] - r.radius);
      rings.add(ring, label);
    }
  }
}
const ACCENT = 0x5a93c4;

const hint = document.getElementById("hint");
const updaters = [];
let playButton = null;
const folds = {};                  // the side panels' fold controls (panels.js)
let surroundingsVersion = 0;       // bumped when your own surroundings change, so the 3D view rebuilds them
// Animated props: the animator moves the ones switched on while Play is on; the view then draws
// every frame, and only then.
const animator = createAnimator(engine.groups.stage);
let animStart = performance.now();
function animationFrame() {
  if (!animator.active()) return;
  animator.update((performance.now() - animStart) / 1000);
  engine.requestRender();
}
engine.onRender(animationFrame);
// Clouds drift with the wind while Play is on (and hold still on Pause); they keep the view
// drawing while they move.
let cloudTime = 0, lastFrame = performance.now();
engine.onRender(() => {
  const now = performance.now();
  const playing = animator.playing();
  if (playing) cloudTime += Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  const drifting = engine.driftClouds(editor.stage().settings.look, cloudTime);
  const falling = engine.tickWeather(cloudTime);                // rain or snow, with the same Play clock
  if ((drifting || falling) && playing) engine.requestRender();
});
engine.onRender(() => fadeFigures(engine.groups.stage, engine.camera));   // figures fade as the camera comes close
// Props between the camera and the selection turn see-through, so panning round never hides it.
// Lines and the route are left alone; in Shooter's eye or on a walk nothing is (that view is for
// checking what the shooter can see).
const seeThrough = createSeeThrough(engine.groups.stage, (id) => view.objectFor(id), { skip: (id) => id === "route" || editor.stage().lines.some((l) => l.id === id) });
engine.onRender(() => { if (viewingList.length) seeThrough.clear(); else seeThrough.update(engine.camera, editor.state.selection, animator.active() ? Math.floor(performance.now() / 100) : 0); });

// Selecting something new brings its settings into view: the inspector unfolds.
let shownSelection = [];
function revealInspector(selection) {
  const reveal = revealOnSelect(shownSelection, selection);
  shownSelection = [...selection];
  if (!reveal) return;
  if (settings?.isOpen && dock.side("settings") === dock.side("inspector")) settings.close();    // they share the right-hand panel
  dock.activate("inspector");                // its tab comes forward, unfolded
}

function render(state) {
  const stage = state.history.present;
  revealInspector(state.selection);
  seeThrough.clear();                       // looked at afresh: props may have moved or been rebuilt
  view.sync(stage);
  animator.sync(stage);
  playButton?.update();
  if (animator.active()) engine.requestRender();
  if (editor) applyVisibility();            // rebuilt nodes: keep the viewed markers (and a hidden run) hidden
  const key = `${stage.settings.environment}|${JSON.stringify(stage.bay)}|${surroundingsVersion}`;      // size and shape
  if (key !== envKey) { envKey = key; lookShown = stage.settings.look; engine.setEnvironment(stage.settings.environment, stage.bay, stage.settings.look); }
  else if (stage.settings.look !== lookShown) { lookShown = stage.settings.look; engine.setLook(stage.settings.look, stage.bay); }

  // Selection outline.
  for (const c of [...highlight.children]) { highlight.remove(c); c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); }
  for (const id of state.selection) {
    const node = view.objectFor(id);
    if (node) highlight.add(new THREE.BoxHelper(node, ACCENT));
  }
  // Activation links of the selection: an orange dashed line on the ground, activator → target.
  for (const { target, activator } of activationLinks(stage)) {
    if (!state.selection.includes(target.id) && !state.selection.includes(activator.id)) continue;
    const pts = [activator.position, target.position].map(([x, z]) => new THREE.Vector3(x, 0.03, z));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0xff9a2e, dashSize: 0.3, gapSize: 0.18, depthTest: false }));
    line.computeLineDistances();
    line.renderOrder = 5;
    highlight.add(line);
  }

  drawRings(stage);

  // Sight lines from a selected shooting position: thin green lines from its eye to each target seen.
  const pos = state.selection.length === 1 && !state.drag ? stage.objects.find((o) => o.id === state.selection[0] && o.type === "shooting-position") : null;
  if (pos) {
    const eye = eyeHeight(pos.params.stance);
    for (const { aim } of sightFrom(stage, pos.position, eye).seen) {
      const pts = [new THREE.Vector3(pos.position[0], eye, pos.position[1]), new THREE.Vector3(aim[0], aim[2], aim[1])];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x4fd18b, transparent: true, opacity: 0.85, depthTest: false }));
      line.renderOrder = 6;
      highlight.add(line);
    }
  }

  // Measurements: a dashed line on the ground with its length over the middle, and the first point
  // of the one being taken.
  for (const c of [...measuring.children]) { measuring.remove(c); c.geometry?.dispose(); c.material?.map?.dispose(); c.material?.dispose(); }
  for (const { a, b } of state.measures) {
    const pts = [a, b].map(([x, z]) => new THREE.Vector3(x, 0.05, z));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0xffd23f, dashSize: 0.25, gapSize: 0.12, depthTest: false }));
    line.computeLineDistances();
    line.renderOrder = 9;
    const label = createLabel(measureText(a, b));
    label.scale.multiplyScalar(3);             // readable from an overview, not only up close
    label.position.set((a[0] + b[0]) / 2, 0.45, (a[1] + b[1]) / 2);
    measuring.add(line, label);
  }
  if (state.mode?.measure && state.mode.from) {
    const [x, z] = state.mode.from;
    const dot = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.14, 20), new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false }));
    dot.rotation.x = -Math.PI / 2; dot.position.set(x, 0.06, z); dot.renderOrder = 9;
    measuring.add(dot);
  }

  // The line being drawn.
  for (const c of [...preview.children]) { preview.remove(c); c.geometry.dispose(); c.material.dispose(); }
  if (state.mode?.draw && state.mode.points.length) {
    const pts = state.mode.points.map(([x, z]) => new THREE.Vector3(x, 0.06, z));
    preview.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xff5a4f })));
    preview.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ color: 0xff5a4f, size: 8, sizeAttenuation: false })));
  }

  picking?.updateGizmo();
  for (const u of updaters) u(state);
  updateHint(state);
  engine.requestRender();
}

function updateHint(state) {
  const m = state.mode;
  const stage = state.history.present;
  const cancel = h("button", { type: "button", class: "lg-btn", onclick: () => editor.dispatch({ type: "cancel" }), text: "Cancel" });
  let nodes = null;
  if (m?.place === "shooting-position") {
    const n = stage.objects.filter((o) => o.type === "shooting-position").length;
    nodes = [h("span", { text: `Tap the ground for shooting position ${n + 1}. Keep tapping for the next; Enter or Esc when done.` }),
      h("button", { type: "button", class: "lg-btn lg-btn-primary", onclick: () => editor.dispatch({ type: "cancel" }), text: "Done" })];
  } else if (m?.place) nodes = [h("span", { text: `Tap the ground to place: ${getProp(m.place).name}.` }), cancel];
  else if (m?.draw) {
    const need = m.draw === "fault-line" ? 2 : 3;
    nodes = [h("span", { text: `Tap to add points (${m.points.length}). Double-click, Enter or Finish to end.` }),
      h("button", { type: "button", class: "lg-btn lg-btn-primary", disabled: m.points.length < need, onclick: () => editor.dispatch({ type: "finishDraw" }), text: "Finish" }), cancel];
  } else if (m === "start") nodes = [h("span", { text: "Tap the ground to set the start position." }), cancel];
  else if (m?.measure) {
    const last = state.measures.at(-1);
    const text = m.from ? "Tap the second point." : last ? `Last: ${measureText(last.a, last.b)}. Tap two more points for another.` : "Tap two points to measure. Near a prop they snap to it (Shift: don't).";
    nodes = [h("span", { text }),
      h("button", { type: "button", class: "lg-btn", disabled: !state.measures.length, onclick: () => editor.dispatch({ type: "clearMeasures" }), text: "Clear" }),
      h("button", { type: "button", class: "lg-btn lg-btn-primary", onclick: () => editor.dispatch({ type: "cancel" }), text: "Done" })];
  }
  else if (blankStage.on) nodes = null;                    // the grey cover with its button says it
  else if (!stage.objects.length && !stage.lines.length) nodes = [h("span", { text: "Empty stage. Pick a prop on the left, then tap the ground to place it." })];
  hint.hidden = !nodes;
  if (nodes) hint.replaceChildren(...nodes);
}

// Print: an isometric snapshot of the stage (without selection helpers), then the browser's print
// dialog, where "Save as PDF" makes the PDF.
function snapshot() {
  if (!canvas.clientWidth || !canvas.clientHeight) return null;   // hidden (already in print layout): no picture
  const view = rig.getView();                 // position, target and lens (Shooter's eye has its own)
  const presetWas = presets.active;
  const helperWas = engine.groups.helper.visible;
  // From Shooter's eye the marker it stands on (the start figure, a shooting position) is hidden;
  // the printed overview shows it.
  const viewingWas = viewingList;
  viewingList = [];
  applyVisibility();
  engine.groups.helper.visible = false;
  seeThrough.clear();                          // the printed picture shows every prop solid
  rig.preset("iso", editor.stage());
  rig.frameAll(editor.stage());
  // Render about 2000 px wide whatever the screen, so the printed view is sharp on A4.
  const ratio = engine.renderer.getPixelRatio();
  engine.renderer.setPixelRatio(Math.min(4, 2000 / canvas.clientWidth));
  engine.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  engine.renderNow();                         // with the look's wear and contact shadows
  const url = canvas.toDataURL("image/jpeg", 0.92);    // much smaller than PNG, so it loads in time
  engine.renderer.setPixelRatio(ratio);
  engine.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  viewingList = viewingWas;
  applyVisibility();
  engine.groups.helper.visible = helperWas;
  rig.setView(view, { keepWalk: true });     // a Play run walking on keeps walking
  presets.set(presetWas);                    // the camera is back where it was: so is its pressed button
  engine.requestRender();
  return url;
}
// A share link (#stage=…) or read-only view link (#view=…) for the open stage; too large: an error.
const appUrl = () => `${location.origin}${location.pathname}`;
// The brief is built, and its 3D image fully decoded, before the print dialog opens: a large image
// that is still loading prints as a blank page 2. ⌘P / Ctrl+P (beforeprint) builds it too.
const printHold = createPrintHold();         // Print (or Print the match) built the print root for its dialog
async function buildPrint() {
  const root = document.getElementById("print");
  renderPrint(root, editor.stage(), snapshot(), { club: loadClub() });
  await imagesReady(root);                   // the 3D view and the club logo (one that fails prints without it)
}
async function printBrief() {
  await buildPrint();
  printHold.hold();               // Safari's print() returns before beforeprint fires
  window.print();
}
// Built afresh every time: the club's name and logo, the run's look and hidden props are not part
// of the stage, so an unchanged stage may still print differently.
window.addEventListener("beforeprint", () => {
  if (printHold.held) return;                                     // Print (or Print the match) built it
  renderPrint(document.getElementById("print"), editor.stage(), snapshot(), { club: loadClub() });
});

// While Shooter's eye looks from the start ("start") or a shooting position, that marker (with its
// man) and the selection helpers are hidden, as they would sit right round the camera; walking from
// one to the next, both are hidden until it arrives. Settings → View can hide the figures, the
// position marks or the route (the start box stays).
let viewing = "";
let viewingList = [];
function applyVisibility() {
  const stage = editor.stage();
  const byId = new Map(stage.objects.map((o) => [o.id, o]));
  for (const node of engine.groups.stage.children) {
    const id = node.userData.id;
    const o = byId.get(id);
    node.visible = !viewingList.includes(id) && (id !== "route" || runLook.route.show) && !(o && isHidden(stage, o));
    node.traverse((c) => { const part = c.userData.runPart; if (part) c.visible = runLook[part].show; });
  }
  engine.groups.helper.visible = !viewingList.length;
  engine.requestRender();
}
function viewingFrom(ids) {
  const list = [].concat(ids ?? []).filter(Boolean);
  const key = list.join(" ");
  if (viewing === key) return;
  viewing = key;
  viewingList = list;
  applyVisibility();
}

let picking = null;
let briefing = null;
let settings = null;
const editor = createEditor({ stage: demoStage(), onChange: (state) => { render(state); scheduleSave(); } });
picking = attachPicking({ engine, stageView: view, editor, cameraRig: rig, canvas, seeThrough: (o) => seeThrough.isFaded(o) });

// --- Saved projects: autosave 600 ms after the last change, and when the page is hidden. ---
const LAST = "dsb:last";
// The save alert (a Låda Glass alert under the toolbar): "Saved" fades in and out again after a few
// seconds; a problem stays until closed or the next good save.
// Every alert of the app shows here: in the 3D view, centred near its top (above the grey cover).
const status = h("div", { class: "lg-alert lg-alert-ok save-alert", role: "status", "aria-live": "polite", hidden: true });
document.querySelector(".viewport-wrap").append(status);
let statusTimer = null;
let store = null;
let autosave = null;

const remember = (id) => { try { localStorage.setItem(LAST, id); } catch { /* private mode */ } };
const recall = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
function hideStatus() { status.classList.remove("is-shown"); clearTimeout(statusTimer); statusTimer = setTimeout(() => { status.hidden = true; }, 300); }
/** An alert in the view: tone "ok" (green, goes by itself), "info", "warn" or "bad" (stay until closed). */
const notify = (text, tone = "ok") => setStatus(text, `lg-${tone}`);
function setStatus(text, tone = "lg-ok") {
  const ok = tone === "lg-ok";
  status.className = `lg-alert ${tone.replace("lg-", "lg-alert-")} save-alert`;
  status.replaceChildren(icon(ok ? "check" : "info"), h("span", { text }),
    ...(ok ? [] : [h("button", { type: "button", class: "lg-btn lg-btn-ghost lg-btn-icon save-alert-close", "aria-label": "Close", onclick: hideStatus }, [icon("x")])]));
  clearTimeout(statusTimer);
  status.hidden = false;
  requestAnimationFrame(() => status.classList.add("is-shown"));
  if (ok) statusTimer = setTimeout(hideStatus, 2500);             // "Saved" goes away by itself
}
let storageBlocked = false;        // another tab of the app holds the database (openStore's BlockedError)
function onSaveStatus(kind, err) {
  if (kind === "saving") return;                                  // only the outcome is worth showing
  if (kind !== "saved") console.error(err);
  const { text, tone } = saveStatusText(kind, { memory: Boolean(store.memory), blocked: storageBlocked });
  setStatus(text, tone);
}
function scheduleSave() { if (viewLink) return; if (blankStage.on) { blankStage.claim(); return; } autosave?.schedule(); }

// No stage open (Close stage / Close match): an empty, unsaved stage on screen. Nothing on it is
// saved by itself; the first change asks for a name and makes it a project (Cancel clears it again).
const NONE = "none";
const blankStage = createBlankStage({
  getStage: () => editor.stage(),
  askName: () => askName({ title: "Name this stage", value: "" }),
  rename: (name) => editor.dispatch({ type: "rename", name }),
  close: () => closeStage(),
  keep: async (stage) => {
    await store.put(projectRecord(stage, { now: Date.now() }));
    autosave.markSaved(stage, null);         // a new project: never exported
    remember(stage.id);
    render(editor.state);
  },
  markSaved: (stage) => autosave.markSaved(stage, null),
});
async function closeStage(kind = null, matchName = "") {
  const name = blankStage.on ? "" : editor.stage().name || "The stage";
  await saveNow();
  blankStage.start();
  editor.dispatch({ type: "load", stage: createStage({ name: "" }) });
  const blank = editor.stage();
  blankStage.start(blank);
  autosave.markSaved(blank, null);           // the closed project's export date stays with it
  remember(NONE);
  rig.preset("iso", blank);
  document.getElementById("toolbar")?.eyeSteps?.hide();
  settings?.refresh();
  render(editor.state);
  await projects?.refresh();
  // Say what was closed (a green alert in the view).
  if (kind === "match") notify(`${matchName || "The match"} saved and closed`);
  else if (kind === "stage" && name) notify(`${name} saved and closed`);
}
// New stage (Projects, or the empty screen's button): asks for its name; Cancel makes none.
async function newStageFlow() {
  const name = await askName({ title: "New stage", value: "" });
  if (!name) return false;
  const st = freshStage(name);
  await addProject(st);
  await projects?.placeNew(`stage:${st.id}`);       // into the folder the panel shows, if any
  await projects?.refresh();
  dock?.activate("props");                  // a new stage starts with the props to place
  return true;
}
const saveNow = () => autosave?.flush();
addEventListener("pagehide", () => { saveNow(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveNow(); });

/** Open a stored project; false if it is missing or can't be read. */
async function openProject(id) {
  await saveNow();
  const rec = await store.get(id);
  const r = rec ? validateStage(rec.stage) : { ok: false };
  if (!r.ok) { setStatus("That project could not be read", "lg-bad"); return false; }
  await leaveView({ open: false });          // opened from a view link's screen (a match, a new stage): editable again
  blankStage.leave();                        // before loading, so the view and title draw the stage
  editor.dispatch({ type: "load", stage: r.stage });
  settings?.refresh();                       // an open Settings panel shows this stage's surroundings
  autosave.markSaved(editor.stage(), rec.exportedAt ?? null);
  remember(id);
  const view = loadView(id);                // where you left the camera, else the overview
  if (view) rig.setView(view); else rig.preset("iso", editor.stage());        // the high oblique overview of the whole bay
  // Shooter's eye, if it was on in this project (and where you stood).
  let eye = null;
  try { eye = JSON.parse(localStorage.getItem(`dsb:eye:${id}`) || "null"); } catch { /* private mode */ }
  const steps = document.getElementById("toolbar")?.eyeSteps;
  if (eye?.on && typeof eye.at === "string" && view) steps?.restore(eye.at); else steps?.hide();
  projects?.refresh();                       // the left panel shows this stage
  return true;
}
async function addProject(stage) {
  await saveNow();
  await store.put(projectRecord(stage, { now: Date.now() }));
  await openProject(stage.id);
}
// A new stage is clean: no props, no lines, and the default surroundings and light (it does not take
// over the open stage's surroundings, which may be a hall or your own buildings).
// The start position is already on the ground, up range in the middle.
const freshStage = (name = "New stage") => newStage({ name });

// A match writes its name and the stage's number into the stage's briefing. The open stage gets it
// through the editor (so autosave keeps it); others in their saved record. With onlyIf, only when
// the stage still carries that match name (taking it out of a match).
async function applyBriefing(id, patch, { onlyIf = null } = {}) {
  if (!patch) return;
  if (id === editor.stage().id) {
    const b = editor.stage().briefing;
    if (onlyIf !== null && b.matchName !== onlyIf) return;
    if (Object.entries(patch).every(([k, v]) => b[k] === v)) return;
    editor.dispatch({ type: "applyMatch", patch });          // not an undo step
    return;
  }
  const rec = await store.get(id);
  if (!rec) return;
  const b = rec.stage.briefing || {};
  if (onlyIf !== null && b.matchName !== onlyIf) return;
  if (Object.entries(patch).every(([k, v]) => b[k] === v)) return;
  await store.put({ ...rec, modified: Date.now(), stage: { ...rec.stage, briefing: { ...b, ...patch } } });
}

// My shapes: drawn bay shapes saved in this browser. Saving one puts it on the stage too (a stage
// keeps its own copy, so it travels in files and share links).
const myShapes = (() => {
  let list = loadShapes(), version = 0;
  const changed = () => { version++; render(editor.state); };
  const drawer = createBayDrawer({
    async onSave(bay, id) {
      const shapeId = id || newId();
      const next = [...list.filter((x) => x.id !== shapeId), { id: shapeId, ...bay }];
      if (next.length > MAX_SHAPES) { notify(`My shapes holds ${MAX_SHAPES}; delete one first.`, "bad"); return; }
      if (!saveShapes(next)) notify("The shape is on this stage, but this browser couldn't save it to My shapes (storage full or blocked).", "bad");
      else list = loadShapes();
      editor.dispatch({ type: "setBay", ...bay, shapeId });
      changed();
    },
    async onDelete(id) { list = list.filter((x) => x.id !== id); saveShapes(list); changed(); },
  });
  return { list: () => list, get version() { return version; }, draw: (opts) => drawer.open(opts) };
})();

// A berm's drawn outline: the same drawing window, up to 10 × 10 m, saved on that berm.
const bermDrawer = (() => {
  let target = null;
  const drawer = createBayDrawer({ kind: "berm", onSave: async (outline) => { if (target) editor.dispatch({ type: "setOutline", id: target, outline }); } });
  return { draw(o) { target = o.id; drawer.open(o.outline ? { shape: o.outline } : {}); } };
})();
onEarthLoaded(() => engine.requestRender());           // a berm's ground textures arrived

let dock = null;                   // the side panels' dock (Låda Glass), set up below
let savingCopy = false;            // Save a copy (of a view link's stage) is at work
// The open stage in the left panel (Projects tab): its settings, statistics and briefing button.
const stageSettings = h("div", { class: "lg-stack stage-settings" });
const stageBox = h("div", { class: "lg-stack stage-box" }, [
  stageSettings,
  h("div", { id: "stats", class: "stats" }),
  h("div", { id: "rule-checks", class: "stats" }),
  h("div", { id: "brief-slot", class: "brief-slot" }),
]);
const projects = createProjects({
  stageBox,
  // A library stage opens clean: its own layout on the default surroundings and light, nothing taken
  // over from the stage you had open (no hall, no drawn walls, no plan).
  onOpenLibrary: (spec) => addProject(libraryStage(spec)),
  // A match takes the example stage or a library stage: saved as a new project (not opened).
  onCreateFrom: async (key) => {
    const spec = key.startsWith("lib:") ? STAGE_LIBRARY.find((s) => s.id === key.slice(4)) : null;
    const st = key === "demo" ? demoStage() : spec ? libraryStage(spec) : null;
    if (!st) return null;
    const s = st;
    await store.put(projectRecord(s, { now: Date.now() }));
    return s.id;
  },
  panel: document.getElementById("projects"),
  docked: true,
  onToggle: (open) => {
    document.querySelector('[aria-label="Projects"].tool')?.setAttribute("aria-pressed", String(open));
    dock?.activate(open ? "projects" : "props");            // its tab comes forward (and unfolds); closing goes back to Props
  },
  store: {
    // Stages saved before props were merged hold older prop names: upgraded as they are read.
    list: async () => (await store.list()).map(upgradeRecord),
    matches: { list: () => store.matches.list(), put: (r) => store.matches.put(r), remove: (id) => store.matches.remove(id) },
  },
  // A new stage made from a match's page: saved and opened like New stage; its id goes in the match.
  // New stage (here or in a match): asks for its name first; Cancel makes none.
  onNewStage: async () => { const name = await askName({ title: "New stage in this match", value: "" }); if (!name) return null; const st = freshStage(name); await addProject(st); dock?.activate("props"); return st.id; },
  onApplyBriefing: applyBriefing,
  // Print a match: a cover page, then each stage's brief page (the open stage as it is now).
  onPrintMatch: async (match, stages) => {
    const now = stages.map((st) => (st.id === editor.stage().id ? editor.stage() : st));
    const root = document.getElementById("print");
    renderMatchPrint(root, match, now, { club: loadClub() });
    await imagesReady(root);                 // the club logo on every page, loaded before the dialog
    printHold.hold();                        // see printBrief
    window.print();
  },
  currentId: () => (blankStage.on ? null : editor.stage().id),
  onOpen: openProject,
  onCloseStage: closeStage,
  onModeChange: () => updateBlankCover(),
  onDuplicate: async (id) => {
    await saveNow();
    const rec = upgradeRecord(await store.get(id));
    if (!rec) return null;
    const copy = { ...rec.stage, id: newId(), name: `${rec.stage.name} (copy)`.slice(0, 120) };
    await store.put(projectRecord(copy, { now: Date.now() }));
    return copy.id;                          // the panel puts it in the folder it shows
  },
  onDelete: async (id) => {
    const open = id === editor.stage().id;
    if (open) { autosave.cancel(); autosave.markSaved(editor.stage()); }   // no pending save may bring it back
    const all = await store.list();
    await store.remove(id);
    // It leaves every match it was in; the stages after it move up a number.
    for (const m of dropStageEverywhere((await store.matches.list()).map(cleanMatch).filter(Boolean), id)) {
      await store.matches.put(m);
      for (const sid of m.stageIds) await applyBriefing(sid, briefingFor(m, sid));
    }
    if (!open) return;
    const next = nextProjectAfterDelete(all, id);
    if (!(next && await openProject(next))) await addProject(freshStage());
  },
  onImport: (stage) => addProject(stage),
  // A share link for the open stage: the stage itself is in the link (after the #).
  onShareLink: () => linkFor(editor.stage(), { base: appUrl() }),
  // A read-only view link for the open stage (the same size limit: a longer one could not be opened).
  onViewLink: async () => { try { return await linkFor(editor.stage(), { view: true, base: appUrl() }); } catch { return { ok: false, error: "This browser can't make a view link." }; } },
  // A view link's stage: saved as a new project to edit, or left (back to what was open). Once only,
  // however often the button is pressed while it works.
  onSaveCopy: async () => {
    if (!viewLink || savingCopy) return;
    savingCopy = true;
    try {
      const st = { ...editor.stage(), id: newId() };
      await leaveView({ open: false });
      await addProject(st);
      notify(`Saved "${st.name}" as a new project.`, "ok");
    } finally {
      savingCopy = false;
    }
  },
  onLeaveView: () => leaveView(),
  // Back up everything: every saved record (the open stage saved first), plan images as data URLs.
  onBackup: async () => {
    await saveNow();
    const projectsAll = await store.list();
    const kept = await store.matches.list();
    const surroundings = [];
    for (const r of await store.surroundings.list()) {
      const image = r.image instanceof Blob ? bytesToDataUrl(new Uint8Array(await r.image.arrayBuffer()), r.image.type || "image/jpeg") : null;
      surroundings.push({ id: r.id, name: r.name, plan: r.plan, pieces: r.pieces, drawing: r.drawing ?? null, image });
    }
    const club = loadClub();
    const data = { projects: projectsAll, matches: kept.map(cleanMatch).filter(Boolean), folders: kept.map(cleanFolder).filter(Boolean), surroundings, club: club.name || club.logo ? club : null };
    download(backupToJson(data), backupFileName());
    return { projects: data.projects.length, matches: data.matches.length, folders: data.folders.length, surroundings: surroundings.length };
  },
  // Restore a backup: everything comes in as new records next to what is there.
  onRestore: async (text) => {
    const r = parseBackup(text);
    if (!r.ok) return r;
    const w = await writeBackup(store, r);      // all or nothing
    if (!w.ok) return w;
    // The club details come back only if this browser has none.
    const club = loadClub();
    if (r.club && !club.name && !club.logo) saveClub(r.club);
    if (r.surroundings.length) { try { await mine.load(); surroundingsVersion++; render(editor.state); } catch (err) { console.warn(err); } }
    return r;
  },
  // A match file's stages: saved as new projects (not opened), in order; their ids go in the match.
  onImportMatch: async (stages) => {
    const now = Date.now();
    for (const [i, st] of stages.entries()) await store.put(projectRecord(st, { now: now - i }));
    return stages.map((st) => st.id);
  },
  onExportMatch: async (match, stages) => {
    await saveNow();
    const now = stages.map((st) => (st.id === editor.stage().id ? editor.stage() : st));
    download(matchToJson(match, now), matchFileName(match));
  },
  onExport: async () => {
    await saveNow();
    const stage = editor.stage();
    download(stageToJson(stage), exportFileName(stage));
    const at = Date.now();
    await store.put(projectRecord(stage, { now: at - 1, exportedAt: at }));
    autosave.markSaved(stage, at);
  },
});

const help = createHelp();
let hiddenProps = loadHidden();
const library = createLibrary(document.getElementById("library-body"), { editor, hidden: hiddenProps });
// The right-click menu (long press on an iPad) on the 3D view and the On stage list.
const menu = createContextMenu({ editor, rig, onShooterEye: () => document.getElementById("toolbar")?.eyeSteps?.reset() });
menu.attach(canvas, { target: (e) => picking.objectAt(e, { locked: true }), ground: (e) => picking.groundAt(e) });
// Picking a prop in the On stage list slides the camera over to it (no zoom).
const layers = createLayers(document.getElementById("layers"), { editor, menu, onFocus: (ids) => rig.focusOn(selectionCentre(editor.stage(), ids)) });
const selectedCentre = () => selectionCentre(editor.stage(), editor.state.selection);
createCameraPad(document.getElementById("camera-slot"), { rig, around: selectedCentre });
// The stage's name over the view, in the gap between the view buttons and the camera arrows (below
// the buttons when the view is too narrow for both). Text only, never in the way of the view.
const stageTitle = h("div", { class: "stage-title", "aria-hidden": "true" });
document.getElementById("camera-slot").append(stageTitle);
function placeStageTitle() {
  const slot = document.querySelector(".viewport-wrap").getBoundingClientRect();
  const bar = document.querySelector(".camera-bar")?.getBoundingClientRect(), pad = document.querySelector(".camera-pad")?.getBoundingClientRect();
  if (!bar || !pad || !slot.width) return;
  const left = bar.right - slot.left + 12, right = slot.right - pad.left + 12;
  const roomy = slot.width - left - right >= 120 && pad.top - slot.top < 60;
  stageTitle.classList.toggle("is-below", !roomy);
  stageTitle.style.setProperty("--title-left", `${roomy ? left : bar.left - slot.left}px`);
  stageTitle.style.setProperty("--title-right", `${roomy ? right : slot.right - bar.right}px`);
  stageTitle.style.setProperty("--title-top", `${roomy ? bar.top - slot.top : bar.bottom - slot.top + 6}px`);
  stageTitle.style.setProperty("--title-h", `${bar.height}px`);
}
// No stage open: the view greys out under one button, Create new stage (within the loaded match, if
// one is). It also keeps the empty screen from being edited by accident.
const blankCover = h("div", { class: "blank-cover", hidden: true }, [
  h("button", { type: "button", class: "lg-btn blank-cover-btn", onclick: async () => {
    if (projects?.matchContext()) await projects.newStageInMatch(); else await newStageFlow();
  } }, [icon("new"), h("span", { class: "blank-cover-label", text: "Create new stage" })]),
]);
document.querySelector(".viewport-wrap").append(blankCover);
function updateBlankCover() {
  blankCover.hidden = !blankStage.on;
  if (blankStage.on) blankCover.querySelector(".blank-cover-label").textContent = projects?.matchContext() ? "Create new stage within this match" : "Create new stage";
}
updaters.push(updateBlankCover);
// Distances on screen: Top view shows the printed distance sheet's lines; two selected things a
// faint line with their distance. In the helper group, so the printed picture leaves them out.
// "Top view" is the camera looking straight down, so a zoom or pan keeps the lines and Shooter's
// eye (looking ahead) drops them, whichever way the camera got there.
const distances = createDistanceOverlay(engine.groups.helper);
let topDown = false, topMeasures = loadTopMeasures();
const camDir = new THREE.Vector3();
function showDistances() {
  distances.show(blankStage.on ? {} : screenDistances(editor.stage(), { top: topDown && topMeasures, selection: editor.state.selection }));
  engine.requestRender();
}
updaters.push(showDistances);
engine.onRender(() => {
  const down = looksStraightDown(engine.camera.getWorldDirection(camDir).toArray());
  // The Measurements checkbox shows only in Top view; the bar changes size, so the title moves.
  const toggle = document.getElementById("toolbar").measureToggle;
  if (toggle && toggle.hidden === down) { toggle.hidden = !down; requestAnimationFrame(placeStageTitle); }
  if (down !== topDown) { topDown = down; showDistances(); }
  // The distance numbers: one pixel size for this camera and view (a change shows next frame).
  if (distances.fit(engine.camera, canvas.clientHeight)) engine.requestRender();
});
updaters.push((state) => { const name = blankStage.on ? "No stage open" : state.history.present.name || "Untitled stage"; if (stageTitle.textContent !== name) stageTitle.textContent = name; requestAnimationFrame(placeStageTitle); });
new ResizeObserver(() => placeStageTitle()).observe(document.querySelector(".viewport-wrap"));
// Turning the view (left drag on empty ground, one finger) with something selected turns it round
// the selection: the pivot glides onto it as the drag starts. Dragging a prop doesn't move the camera.
let viewButton = -1;
canvas.addEventListener("pointerdown", (e) => { viewButton = e.button; }, true);
rig.controls.addEventListener("start", () => setTimeout(() => {
  const c = viewButton === 0 && rig.controls.enabled ? selectedCentre() : null;
  if (c) rig.glideTarget(c);
}, 0));
updaters.push(
  createToolbar(document.getElementById("toolbar"), {
    editor, rig, presets, measures: { get: () => topMeasures, set: (on) => { topMeasures = on; saveTopMeasures(on); showDistances(); } }, onAbout: () => about.open(), onHelp: () => help.open(), onBriefing: () => briefing.open(), onPrint: () => printBrief(),
    onSettings: () => settings.open(), onViewing: viewingFrom, walking: () => animator.playing(),
    onEyeState: (st) => { try { localStorage.setItem(`dsb:eye:${editor.stage().id}`, JSON.stringify(st)); } catch { /* private mode */ } },
  }),
  library,
  layers.update,
  createInspector(document.getElementById("inspector-body"), { editor, stageRoot: stageSettings, shapes: myShapes, berms: bermDrawer }),
  createStats(document.getElementById("stats")),
  // A problem's Show selects the props or lines it is about.
  createRuleChecks(document.getElementById("rule-checks"), { onShow: (ids) => editor.dispatch({ type: "select", ids }) }),
);
attachShortcuts({ editor, rig });
// Play / pause for animated props, in the bar over the 3D view (shown when any prop is animated).
playButton = (() => {
  const b = h("button", { type: "button", class: "lg-btn lg-btn-ghost tool-text anim-play", "aria-pressed": "true", hidden: true,
    onclick: () => {
      animator.setPlaying(!animator.playing());
      if (animator.playing()) animStart = performance.now() - pausedAt * 1000;
      else pausedAt = (performance.now() - animStart) / 1000;
      try { localStorage.setItem("dsb:playing", String(animator.playing())); } catch { /* private mode */ }   // remembered
      b.update();
      engine.requestRender();
    } });
  let pausedAt = 0;
  try { if (localStorage.getItem("dsb:playing") === "false") animator.setPlaying(false); } catch { /* private mode */ }
  b.update = () => {
    // Shown when props are animated, or when there are shooting positions to walk between.
    const st = editor.stage();
    const positions = st.objects.some((o) => o.type === "shooting-position");
    const clouds = outdoorRange(st.settings.environment) && (st.settings.look?.clouds ?? 0) > 0.01 && (st.settings.look?.cloudSpeed ?? 0) > 0;
    // Rain, snow or wind in the plants: only where there is weather (not in a hall or on the blueprint).
    const outdoors = !["industrial", "blueprint"].includes(st.settings.environment);
    const lk = st.settings.look ?? {};
    const weather = outdoors && ((["rain", "snow"].includes(lk.weather) && (lk.weatherAmount ?? 0) > 0) || (lk.windStrength ?? 0) > 0.01);
    b.hidden = animator.count() === 0 && !positions && !clouds && !weather;
    b.setAttribute("aria-pressed", String(animator.playing()));
    b.replaceChildren(icon(animator.playing() ? "pause" : "play"), animator.playing() ? "Pause" : "Play");
    b.title = animator.playing() ? "Pause: animated props, clouds and weather stop, and Shooter's eye jumps between positions" : "Play: animated props, clouds, rain, snow and wind move, and Shooter's eye walks between positions";
  };
  document.querySelector(".camera-bar")?.append(b);
  b.update();
  return b;
})();
// Dockable side panels (Låda Glass dock): the Props panel and the Inspector move to the left, the
// right or under the view (drag the grip, or click it), fold to a rail and resize; remembered per
// browser. On a narrow screen (an iPad upright) the Inspector starts under the view.
const dockEl = document.getElementById("dock");
if (matchMedia("(max-width: 1099px)").matches) for (const id of ["inspector", "settings-panel"]) document.getElementById(id).setAttribute("data-lg-dock-side", "bottom");
// The left column starts a little wider than the dock's default (320 px). The key is new in 0.12, when
// the left tabs became Projects, Props, On stage and Settings came back as a tab: older arrangements
// saved under "dsb" don't carry over.
const DOCK_KEY = "dsb-0.12";
try { if (!localStorage.getItem(`lg-dock:${DOCK_KEY}`)) localStorage.setItem(`lg-dock:${DOCK_KEY}`, JSON.stringify({ sizes: { left: 320 } })); } catch { /* private mode: the dock's defaults */ }
dock = window.LadaGlass.dock.init(dockEl, { key: DOCK_KEY, onChange: () => { engine.resize?.(); syncDockTabs(); placeToolbar(); } });
// The toolbar sits at the top of the right-hand column (else the left), so the 3D view reaches the
// top of the window; with no side column wide enough, it is a bar across the top as before.
function placeToolbar() {
  const app = document.querySelector(".app"), bar = document.getElementById("toolbar");
  const cols = ["right", "left"].map((side) => dockEl.querySelector(`.lg-dock[data-side="${side}"]`)).filter(Boolean);
  for (const c of cols) c.classList.remove("has-toolbar");
  const appBox = app.getBoundingClientRect();
  const col = cols.find((c) => { const r = c.getBoundingClientRect(); return r.width >= 260 && r.height > 200 && c.querySelector(".lg-dock-frame"); });
  app.classList.toggle("toolbar-rail", Boolean(col));
  if (!col) return;
  const frame = col.querySelector(".lg-dock-frame").getBoundingClientRect();
  app.style.setProperty("--rail-left", `${frame.left - appBox.left}px`);
  app.style.setProperty("--rail-width", `${frame.width}px`);
  col.classList.add("has-toolbar");
  app.style.setProperty("--rail-toolbar-h", `${bar.getBoundingClientRect().height}px`);
}
addEventListener("resize", () => requestAnimationFrame(placeToolbar));
requestAnimationFrame(placeToolbar);
// A tab shown by the dock (clicked, or still shown after a reload) is filled in.
function syncDockTabs() {
  if (!dock) return;                         // still being set up
  if (dock.active("settings") && !dock.folded("settings") && settings && !settings.isOpen) settings.ensureOpen();
  // Projects needs the store, which opens a moment after start-up (that end of start-up calls this again).
  if (store && dock.active("projects") && !dock.folded("projects") && projects && !projects.isOpen) projects.ensureOpen();
}
const fold = (id) => ({ set: (f) => dock.fold(id, f), get collapsed() { return dock.folded(id); } });
folds.library = fold("props");
folds.inspector = fold("inspector");
briefing = createBriefing({ editor });
// Your own surroundings (templates in this browser); the store is ready once projects have opened.
let mine = null;
const mineApi = createMineApi({
  getMine: () => mine,
  editor,
  viewing: () => Boolean(viewLink),          // a view link changes none of your templates
  onPlanChanged: () => { surroundingsVersion++; render(editor.state); },
});
settings = createSettings({
  mine: mineApi,
  editor,
  panel: document.getElementById("settings-panel"),
  // A tab of the right-hand panel, beside the Inspector: Done goes back to the Inspector.
  docked: true,
  onToggle: (open) => {
    document.querySelector('[aria-label="Settings"].tool')?.setAttribute("aria-pressed", String(open));
    dock?.activate(open ? "settings" : "inspector");
  },
  getHidden: () => hiddenProps,
  onHidden: (next) => { hiddenProps = next; saveHidden(next); library.setHidden(next); },
  getContactShadows: loadContactShadows,
  onContactShadows: (on) => { saveContactShadows(on); engine.setContactShadows(on); },
  getSpeed: () => speed,
  onSpeed: (id) => { speed = walkSpeed(id).id; saveWalkSpeed(speed); rig.setPace(walkSpeed(speed).pace); },
  getRunLook: () => runLook,
  onRunLook: (part, patch) => {
    runLook = saveRunLook(withRunPart(runLook, part, patch));
    setRunLook(runLook);
    seeThrough.clear();                     // see-through copies pick up the new colours
    applyVisibility();
  },
});

render(editor.state);
document.getElementById("boot-state")?.remove();
// Remember the camera (per project, in this browser) a moment after it stops moving, and on leaving.
let viewTimer = 0, viewReady = false;
const keepView = () => { if (viewReady && !blankStage.on && !viewLink) saveView(editor.stage().id, rig.getView()); };
rig.controls.addEventListener("change", () => { clearTimeout(viewTimer); viewTimer = setTimeout(keepView, 400); });
addEventListener("pagehide", keepView);
rig.preset("iso", editor.stage());

// A view link (#view=…, Copy view link) opens its stage read-only: nothing is
// saved, edits are ignored (editor.setReadOnly), the Props and On stage tabs and the inspector's
// fields are hidden, and the left panel offers Save a copy and Leave.
async function openView(stage) {
  await saveNow();                           // the project that was open is saved first
  viewLink = stage;
  blankStage.leave();
  editor.setReadOnly(false);
  editor.dispatch({ type: "load", stage });
  editor.setReadOnly(true);
  autosave.markSaved(editor.stage());
  document.body.classList.add("is-viewing");
  rig.preset("iso", editor.stage());
  document.getElementById("toolbar")?.eyeSteps?.hide();
  settings?.refresh();
  if (dock && (dock.active("props") || dock.active("stage"))) dock.activate("projects");
  projects?.leaveMatches();                  // a match page left open would sit beside the view
  await projects?.setViewing({ name: stage.name });
}
// In the inspector while viewing: why there are no fields (CSS shows it only then).
document.getElementById("inspector")?.append(h("p", { class: "lg-muted hint-text view-only-note", text: "Read-only view: tap props to see them. Save a copy (in the left panel) to change anything." }));
async function leaveView({ open = true } = {}) {
  if (!viewLink) return;
  autosave.markSaved(editor.stage());        // the viewed stage (and any look change on it) is never saved
  viewLink = null;
  editor.setReadOnly(false);
  document.body.classList.remove("is-viewing");
  await projects?.setViewing(null);
  if (!open) return;
  const last = recall();
  if (!(last && last !== NONE && await openProject(last))) await closeStage();
}

// A share link (#stage=…) opens its stage as a new project, a view link (#view=…) read-only; the
// link leaves the address bar. true when it opened one.
async function openSharedLink() {
  const shared = await decodeShare(location.hash);
  if (!shared) return false;
  history.replaceState(null, "", location.pathname + location.search);
  if (!shared.ok) { notify(shared.error, "bad"); return false; }
  if (shared.view) { await openView(shared.stage); notify(`Viewing "${shared.stage.name}" read-only. Save a copy to change it.`, "ok"); return true; }
  await leaveView({ open: false });
  projects?.leaveMatches();                  // the panel shows the new stage, not a match page left open
  await addProject(shared.stage);
  notify(`Opened the shared stage "${shared.stage.name}" as a new project.`, "ok");
  return true;
}

// Open the last project, else the newest, else save the example stage as the first project.
(async () => {
  try { store = await openStore({ beforeClose: () => autosave?.flush() }); } catch (err) { console.warn(err); storageBlocked = err?.name === "BlockedError"; store = memoryStore(); }
  mine = createSurroundings({ store: store.surroundings, onChange: () => { surroundingsVersion++; render(editor.state); } });
  try { await mine.load(); surroundingsVersion++; } catch (err) { console.warn(err); }
  // Nothing is written for a view link, the empty screen, or a stage still being named.
  autosave = createAutosave({ store, getStage: () => editor.stage(), onStatus: onSaveStatus, skip: () => Boolean(viewLink) || blankStage.holdsSaves });
  autosave.markSaved(editor.stage());   // the example stage on screen is not a project until chosen below
  const all = sortProjects(await store.list());
  const last = recall();
  const pick = all.find((r) => r.id === last) ?? all[0];
  // A share link (#stage=…) opens its stage as a new project; the link leaves the address bar.
  // Closed last time (Close stage / Close match): an empty screen again.
  if (!(await openSharedLink())) {
    if (last === NONE && all.length) await closeStage();
    else if (!(pick && await openProject(pick.id))) await addProject(demoStage());
  }
  // A share link pasted into this tab while it is open changes only the hash: open it too.
  addEventListener("hashchange", () => { openSharedLink(); });
  viewReady = true;                        // from now on the camera belongs to an opened project
  syncDockTabs();                          // a Settings or Projects tab still shown after a reload is filled in
})();

// Offline support (PWA). Not on file:// pages or browsers without service workers.
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  // The page requires Trusted Types for script URLs; this policy allows only our own worker.
  const policy = globalThis.trustedTypes?.createPolicy("dsb-sw", {
    createScriptURL: (url) => { if (url !== "./sw.js") throw new TypeError(`Blocked script URL ${url}`); return url; },
  });
  navigator.serviceWorker.register(policy ? policy.createScriptURL("./sw.js") : "./sw.js")
    .catch((err) => console.warn("Offline support unavailable", err));
}
