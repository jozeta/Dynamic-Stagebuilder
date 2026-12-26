// Bug check fixes in the app's wiring: view links, the empty screen, backups, printing, the
// camera presets and the save alert. The DOM-free parts of main.js live in small modules so they
// run here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEditor } from "../js/editor.js";
import { createStage, addObject, addLine } from "../js/model/stage.js";
import { BUILDING_TYPES } from "../js/model/surroundings.js";
import { createMineApi } from "../js/ui/mine-api.js";
import { createBlankStage } from "../js/ui/blank-stage.js";
import { createAutosave, saveStatusText } from "../js/storage/autosave.js";
import { memoryStore } from "../js/storage/db.js";
import { backupToJson, parseBackup, writeBackup } from "../js/storage/backup.js";
import { linkFor, MAX_LINK } from "../js/storage/share.js";
import { imagesReady } from "../js/ui/print.js";
import { trackPresets, pressedPresets } from "../js/ui/camera-presets.js";

// --- 1: My surroundings in a read-only view link ---
function fakeMine() {
  const calls = [];
  const t = { id: "t1", name: "Hall", pieces: [{ type: BUILDING_TYPES[0], position: [0, 5], rotation: 0, params: {} }] };
  return { calls, t, mine: {
    list: () => [t], get: (id) => (id === t.id ? t : null), hasImage: () => true,
    newFromPlan: async () => { calls.push("newFromPlan"); return "t2"; },
    editPlan: async () => { calls.push("editPlan"); return true; },
    update: async (id, patch) => { calls.push(["update", id, patch]); },
    remove: async (id) => { calls.push(["remove", id]); },
  } };
}

test("(1) in a view link, My surroundings changes nothing in this browser", async () => {
  const { calls, mine } = fakeMine();
  const ed = createEditor({ stage: addObject(createStage(), BUILDING_TYPES[0], [0, 5]).stage });
  ed.setReadOnly(true);
  const api = createMineApi({ getMine: () => mine, editor: ed, viewing: () => ed.readOnly });
  await api.editPieces("t1");
  await api.savePieces("t1");
  await api.remove("t1");
  await api.update("t1", { name: "X" });
  assert.equal(await api.newFromPlan(), null);
  assert.equal(await api.editPlan("t1"), false);
  assert.deepEqual(calls, [], "no template was changed");
  assert.equal(api.list().length, 1, "reading still works");
});

test("(1) outside a view link, editing the pieces still moves them", async () => {
  const { calls, mine } = fakeMine();
  const ed = createEditor({ stage: createStage() });
  const api = createMineApi({ getMine: () => mine, editor: ed, viewing: () => ed.readOnly });
  await api.editPieces("t1");
  assert.deepEqual(calls, [["update", "t1", { pieces: [] }]]);
  assert.equal(ed.stage().objects.length, 1);
});

// --- 7 and 20: naming a stage from the empty screen ---
function blankRig({ answer = "Bay 1" } = {}) {
  let stage = createStage({ name: "" });
  const log = { asked: 0, closed: 0, kept: [] };
  let release;
  const named = new Promise((r) => { release = r; });
  const b = createBlankStage({
    getStage: () => stage,
    askName: () => { log.asked++; return named; },
    // A change goes through onChange → scheduleSave, which claims the blank while no stage is open.
    rename: (name) => { stage = { ...stage, name }; if (b.on) b.claim(); },
    close: async () => { log.closed++; },
    keep: async (st) => { log.kept.push(st.name); },
    markSaved: () => {},
  });
  b.start(stage);
  return { b, log, place: () => { stage = addObject(stage, "barrel", [0, 5]).stage; }, answer: () => release(answer), stage: () => stage };
}

test("(7) naming a stage from the empty screen asks once", async () => {
  const r = blankRig();
  r.place();
  const p = r.b.claim();
  r.answer();
  await p;
  await new Promise((res) => setTimeout(res, 0));
  assert.equal(r.log.asked, 1, "Name this stage asked again");
  assert.equal(r.log.closed, 0, "the stage was closed");
  assert.deepEqual(r.log.kept, ["Bay 1"]);
  assert.equal(r.b.on, false);
});

test("(20) nothing is autosaved while Name this stage is open", async () => {
  const r = blankRig();
  const store = memoryStore();
  const a = createAutosave({ store, getStage: r.stage, skip: () => r.b.holdsSaves });
  a.markSaved(r.stage());
  r.place();
  const p = r.b.claim();                     // the dialog is open
  await a.flush();                           // the tab is hidden meanwhile
  assert.equal((await store.list()).length, 0, "an untitled project was written");
  r.answer();
  await p;
  assert.equal(r.b.holdsSaves, false, "saving is back on once named");
});

// --- 26: view links have the same size limit as share links ---
test("(26) a view link too large to open is refused with the share link's message", async () => {
  let st = createStage({ name: "Big", width: 200, depth: 200 });
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 2000; i++) st = addObject(st, "popper", [rnd() * 180 - 90, rnd() * 190 + 5], Math.round(rnd() * 359)).stage;
  for (let i = 0; i < 60; i++) { const r = addLine(st, "fault-line", Array.from({ length: 40 }, () => [rnd() * 180 - 90, rnd() * 190 + 5]), false); st = r.stage ?? r; }
  const r = await linkFor(st, { view: true, base: "https://x.test/" });
  assert.equal(r.ok, false);
  assert.match(r.error, /too large for a link/);
  const small = await linkFor(createStage(), { view: true, base: "https://x.test/" });
  assert.equal(small.ok, true);
  assert.ok(small.url.startsWith("https://x.test/#view="));
  assert.ok(small.url.length - "https://x.test/#view=".length <= MAX_LINK);
  const share = await linkFor(createStage(), { base: "https://x.test/" });
  assert.ok(share.url.startsWith("https://x.test/#stage="));
});

// --- 28: folders sharing an id in a backup ---
test("(28) two folders with the same id in a backup both come back", async () => {
  const st = createStage({ name: "A" });
  const f1 = { kind: "folder", id: "fold1", name: "One", parent: null, items: [`stage:${st.id}`], created: 1 };
  const f2 = { kind: "folder", id: "fold1", name: "Two", parent: null, items: [], created: 2 };
  const kid = { kind: "folder", id: "kid1", name: "Kid", parent: "fold1", items: [], created: 3 };
  const r = parseBackup(backupToJson({ projects: [{ id: st.id, name: "A", modified: 1, stage: st }], folders: [f1, f2, kid] }));
  assert.equal(r.ok, true);
  const store = memoryStore();
  await writeBackup(store, r);
  const stored = (await store.matches.list()).filter((x) => x.kind === "folder");
  assert.equal(stored.length, 3);
  assert.deepEqual(stored.map((f) => f.name).sort(), ["Kid", "One", "Two"]);
  const one = stored.find((f) => f.name === "One");
  assert.equal(stored.find((f) => f.name === "Kid").parent, one.id, "links follow the first folder with the id");
  assert.equal(one.items.length, 1);
});

// --- 29: a match print waits for its images ---
test("(29) imagesReady waits for every image in the print, even one that fails", async () => {
  const done = [];
  const img = (ok, ms) => ({ decode: () => new Promise((res, rej) => setTimeout(() => { done.push(ms); (ok ? res : rej)(new Error("x")); }, ms)) });
  const root = { querySelectorAll: (sel) => (assert.equal(sel, "img"), [img(true, 15), img(false, 5)]) };
  await imagesReady(root);
  assert.deepEqual(done.sort(), [15, 5].sort());
  await imagesReady({ querySelectorAll: () => [] });
});

// --- 30: the camera preset buttons say which one is on ---
function fakeRig() {
  const listeners = {};
  return {
    preset() {}, frameAll() {}, setView() {}, move() {}, focusOn() {},
    controls: { addEventListener: (k, f) => { (listeners[k] ||= []).push(f); } },
    fire: (k) => (listeners[k] || []).forEach((f) => f()),
  };
}

test("(30) the chosen preset is tracked until the camera moves another way", () => {
  const rig = fakeRig();
  const seen = [];
  const t = trackPresets(rig);
  t.onChange((a) => seen.push(a));
  rig.preset("top", {});
  assert.equal(t.active, "top");
  rig.fire("start");                         // the user turns the view
  assert.equal(t.active, null);
  rig.preset("front", {});
  rig.frameAll({});
  assert.equal(t.active, null);
  rig.preset("iso", {});
  rig.setView({});
  assert.equal(t.active, null);
  t.set("iso");                              // put back (after printing)
  assert.equal(t.active, "iso");
  assert.deepEqual(seen, ["top", null, "front", null, "iso", null, "iso"]);
});

test("(30) pressedPresets: Shooter's eye wins while its mode is on", () => {
  const P = ["iso", "top", "front", "shooter"];
  assert.deepEqual(pressedPresets(P, "top", false), [false, true, false, false]);
  assert.deepEqual(pressedPresets(P, "top", true), [false, false, false, true]);
  assert.deepEqual(pressedPresets(P, null, false), [false, false, false, false]);
});

// --- 32: storage blocked by another tab ---
test("(32) the save alert says why storage is off", () => {
  assert.deepEqual(saveStatusText("saved", { memory: false }), { text: "Saved", tone: "lg-ok" });
  assert.equal(saveStatusText("saved", { memory: true }).text, "Not saved: this browser blocks storage");
  const blocked = saveStatusText("saved", { memory: true, blocked: true });
  assert.match(blocked.text, /close the app's other tabs, then reload/i);
  assert.equal(blocked.tone, "lg-warn");
  assert.deepEqual(saveStatusText("error", { memory: false }), { text: "Not saved: storage error", tone: "lg-bad" });
});

test("(dec26-2) a brief built by Print is kept for its dialog however long it takes, and dropped at a later click or key", async () => {
  const { createPrintHold } = await import("../js/ui/print.js");
  const target = new EventTarget();
  let t = 0;
  const hold = createPrintHold(target, { now: () => t });
  assert.equal(hold.held, false, "nothing built");
  hold.hold();
  t = 300; target.dispatchEvent(new Event("keydown"));     // a key or tap landing just after Print
  assert.equal(hold.held, true, "not let go right after Print");
  t = 60000;
  assert.equal(hold.held, true, "Safari's prompt can take any time: still the built one");
  target.dispatchEvent(new Event("afterprint"));
  assert.equal(hold.held, false, "printed");
  hold.hold(); t += 5000;
  target.dispatchEvent(new Event("keydown"));                 // ⌘P later, after a print() that never fired afterprint
  assert.equal(hold.held, false, "a later key press builds afresh");
  hold.hold(); t += 5000;
  target.dispatchEvent(new Event("pointerdown"));
  assert.equal(hold.held, false, "so does a later click");
});
