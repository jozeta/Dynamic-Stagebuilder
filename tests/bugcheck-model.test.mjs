// Model and editor fixes from a bug check: rule checks, stats, briefing rounds, duplicate,
// axis-held drags, relabelling, schema, the printed map's grid and clamping to the bay.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEditor } from "../js/editor.js";
import { createStage, addObject, addLine, setStart, setBay, duplicateObjects } from "../js/model/stage.js";
import { insideBay } from "../js/model/bay.js";
import { stageChecks } from "../js/model/rule-checks.js";
import { stageStats } from "../js/model/stats.js";
import { validateStage } from "../js/model/schema.js";
import { mapModel } from "../js/model/map.js";
import { STAGE_LIBRARY, libraryStage } from "../js/model/stage-library.js";

const checkOf = (s, id) => stageChecks(s).find((c) => c.id === id);
const labels = (ed) => ed.stage().objects.map((o) => o.label);

test("(3) plates only: a paper prop that is all no-shoots doesn't count as scoring paper", () => {
  let s = createStage();
  s = addObject(s, "plate-round", [0, 15]).stage;
  s = addObject(s, "paper-ipsc", [2, 15], 0, { layout: "single", card1: "noshoot" }).stage;
  assert.equal(checkOf(s, "plates-only").level, "bad");
  s = addObject(s, "paper-ipsc", [-2, 15]).stage;
  assert.equal(checkOf(s, "plates-only").level, "ok");
});

test("(3) plates only: a mover or a popper still counts as scoring", () => {
  let s = addObject(createStage(), "plate-round", [0, 15]).stage;
  assert.equal(checkOf(addObject(s, "mover", [2, 15]).stage, "plates-only").level, "ok");
  assert.equal(checkOf(addObject(s, "popper", [2, 15]).stage, "plates-only").level, "ok");
});

test("(4) steel distance is measured to the nearest plate of a turned plate rack", () => {
  let s = setStart(createStage(), [0, 1], 0);
  // Turned 90°, the rack's 8 plates run down range; its centre is 7.2 m from the start, its end plate 6.15 m.
  s = addObject(s, "plate-rack", [0, 8.2], 90, { plates: 8 }).stage;
  const c = checkOf(s, "steel-distance");
  assert.equal(c.level, "bad", c.text);
  assert.match(c.text, /nearest 6\.1 m/);
  // Facing the start (not turned), every plate is about 7.2 m away or more.
  const t = addObject(setStart(createStage(), [0, 1], 0), "plate-rack", [0, 8.2], 0, { plates: 8 }).stage;
  assert.equal(checkOf(t, "steel-distance").level, "ok");
});

test("(4) a fault line near a dueling tree's outer paddle is too close to steel", () => {
  let s = createStage();
  // Tree turned 90°: its paddles 35 cm either side of the post run along z. Post 8.2 m from the line.
  s = addObject(s, "dueling-tree", [0, 10.2], 90).stage;
  s = addLine(s, "fault-line", [[-2, 2], [2, 2]], false).stage;
  assert.equal(checkOf(s, "fault-line-steel").level, "warn");
  const t = addLine(addObject(createStage(), "dueling-tree", [0, 10.2], 0).stage, "fault-line", [[-2, 2], [2, 2]], false).stage;
  assert.equal(checkOf(t, "fault-line-steel").level, "ok");
});

test("(5) a fixed drill's max points follow its rounds (El Presidente: 12 × 5 = 60)", () => {
  const s = libraryStage(STAGE_LIBRARY.find((x) => x.id === "el-presidente"));
  const st = stageStats(s);
  assert.equal(st.minRounds, 12);
  assert.equal(st.maxPoints, 60);
  // A Comstock stage without fixed rounds still counts 2 hits per paper target.
  const plain = addObject(createStage(), "paper-ipsc", [0, 10]).stage;
  assert.equal(stageStats(plain).maxPoints, 10);
});

test("(6) setBriefing sets and clears a drill's fixed rounds", () => {
  const ed = createEditor({ stage: libraryStage(STAGE_LIBRARY.find((x) => x.id === "el-presidente")) });
  ed.dispatch({ type: "setBriefing", patch: { rounds: 14 } });
  assert.equal(ed.stage().briefing.rounds, 14);
  assert.equal(stageStats(ed.stage()).minRounds, 14);
  ed.dispatch({ type: "setBriefing", patch: { rounds: "abc" } });
  assert.equal(ed.stage().briefing.rounds, 14, "nonsense is ignored");
  ed.dispatch({ type: "setBriefing", patch: { rounds: 2.5 } });
  assert.equal(ed.stage().briefing.rounds, 14, "not a whole number: ignored");
  ed.dispatch({ type: "setBriefing", patch: { rounds: "" } });
  assert.equal(Object.hasOwn(ed.stage().briefing, "rounds"), false);
  assert.equal(validateStage(JSON.parse(JSON.stringify(ed.stage()))).ok, true);
  ed.dispatch({ type: "setBriefing", patch: { rounds: 12 } });
  ed.dispatch({ type: "delete", ids: ed.stage().objects.map((o) => o.id) });
  ed.dispatch({ type: "setBriefing", patch: { rounds: null } });
  assert.equal(stageStats(ed.stage()).minRounds, 0, "an empty stage needs no rounds once the drill's count is cleared");
  ed.dispatch({ type: "undo" });
  assert.equal(ed.stage().briefing.rounds, 12, "an undo step");
});

test("(12) duplicate offsets route points and keeps links inside the copy, like paste", () => {
  let s = createStage();
  let r = addObject(s, "popper", [0, 10]); s = r.stage; const pop = r.id;
  r = addObject(s, "swinger", [2, 10]); s = r.stage; const sw = r.id;
  s = { ...s, objects: s.objects.map((o) => (o.id === sw ? { ...o, activatedBy: pop } : o)) };
  r = addObject(s, "shooting-position", [0, 3]); s = r.stage; const sp = r.id;
  s = { ...s, objects: s.objects.map((o) => (o.id === sp ? { ...o, via: [[1, 2]] } : o)) };
  const ed = createEditor({ stage: s });
  ed.dispatch({ type: "duplicate", ids: [pop, sw, sp] });
  const copies = ed.state.selection.map((id) => ed.stage().objects.find((o) => o.id === id));
  const swc = copies.find((o) => o.type === "swinger"), popc = copies.find((o) => o.type === "popper"), spc = copies.find((o) => o.type === "shooting-position");
  assert.equal(swc.activatedBy, popc.id, "the copy is started by the copied popper");
  assert.deepEqual(spc.via, [[1.5, 2.5]], "the route point moves with the copy");
  // The model function behaves the same.
  const d = duplicateObjects(s, [pop, sw, sp]);
  const dc = d.ids.map((id) => d.stage.objects.find((o) => o.id === id));
  assert.equal(dc.find((o) => o.type === "swinger").activatedBy, dc.find((o) => o.type === "popper").id);
  assert.deepEqual(dc.find((o) => o.type === "shooting-position").via, [[1.5, 2.5]]);
});

test("(13) an x-only drag doesn't move a selected line in z (and z-only not in x)", () => {
  let s = createStage();
  s = addLine(s, "fault-line", [[0.1, 5.1], [2.1, 5.1]], false).stage;
  const id = s.lines[0].id;
  const ed = createEditor({ stage: s });
  ed.dispatch({ type: "dragStart", ids: [id] });
  ed.dispatch({ type: "dragMove", delta: [1, 0], axis: "x" });
  ed.dispatch({ type: "dragEnd" });
  assert.deepEqual(ed.stage().lines[0].points.map((p) => p[1]), [5.1, 5.1]);
  const xs = ed.stage().lines[0].points.map((p) => p[0]);
  ed.dispatch({ type: "dragStart", ids: [id] });
  ed.dispatch({ type: "dragMove", delta: [0, 1], axis: "z" });
  ed.dispatch({ type: "dragEnd" });
  assert.deepEqual(ed.stage().lines[0].points.map((p) => p[0]), xs);
});

test("(14) every library stage passes its own rule checks (no failures)", () => {
  const fails = [];
  for (const spec of STAGE_LIBRARY) {
    const bad = stageChecks(libraryStage(spec)).filter((c) => c.level !== "ok" && c.id !== "briefing");
    if (bad.length) fails.push(`${spec.id}: ${bad.map((b) => `${b.level} ${b.id} ${b.text}`).join(" | ")}`);
  }
  assert.deepEqual(fails, []);
});

test("(16) a mover's target count change relabels it", () => {
  const r = addObject(createStage(), "mover", [0, 10]);
  const ed = createEditor({ stage: r.stage });
  ed.dispatch({ type: "setParams", id: r.id, params: { targets: 3 } });
  ed.dispatch({ type: "place", propType: "paper-ipsc", position: [3, 10] });
  assert.deepEqual(labels(ed), ["T1–3", "T4"]);
});

test("(17) a card count change renumbers in place, with no gap", () => {
  let s = createStage();
  const a = addObject(s, "paper-ipsc", [0, 10]); s = a.stage;
  s = addObject(s, "paper-ipsc", [2, 10]).stage;
  s = addObject(s, "popper", [4, 10]).stage;
  const ed = createEditor({ stage: s });
  assert.deepEqual(labels(ed), ["T1", "T2", "P1"]);
  ed.dispatch({ type: "setParams", id: a.id, params: { layout: "side-by-side" } });
  assert.deepEqual(labels(ed), ["T1–2", "T3", "P1"]);
  ed.dispatch({ type: "setParams", id: a.id, params: { layout: "single" } });
  assert.deepEqual(labels(ed), ["T1", "T2", "P1"]);
  // All no-shoots: it leaves the T series (the next one moves down) and becomes NS1.
  ed.dispatch({ type: "setParams", id: a.id, params: { card1: "noshoot" } });
  assert.deepEqual(labels(ed), ["NS1", "T1", "P1"]);
});

test("(17) a label typed by hand is kept when the card count changes", () => {
  let s = createStage();
  const a = addObject(s, "paper-ipsc", [0, 10]); s = a.stage;
  s = addObject(s, "paper-ipsc", [2, 10]).stage;
  const ed = createEditor({ stage: s });
  ed.dispatch({ type: "setLabel", id: a.id, text: "A" });
  ed.dispatch({ type: "setParams", id: a.id, params: { layout: "side-by-side" } });
  assert.equal(ed.stage().objects[0].label, "A");
});

test("(17) a card count change never gives two props the same number when one is typed by hand", () => {
  let s = createStage();
  const a = addObject(s, "paper-ipsc", [0, 10]); s = a.stage;
  const b = addObject(s, "paper-ipsc", [2, 10]); s = b.stage;
  s = addObject(s, "paper-ipsc", [4, 10]).stage;
  const ed = createEditor({ stage: s });
  ed.dispatch({ type: "setLabel", id: b.id, text: "T2" });
  assert.deepEqual(labels(ed), ["T1", "T2", "T3"]);
  ed.dispatch({ type: "setParams", id: a.id, params: { layout: "side-by-side" } });
  const nums = [];
  for (const l of labels(ed)) { const m = l.match(/^T(\d+)(?:–(\d+))?$/); for (let n = +m[1]; n <= +(m[2] ?? m[1]); n++) nums.push(n); }
  assert.equal(new Set(nums).size, nums.length, `no number twice: ${labels(ed).join(", ")}`);
  assert.equal(ed.stage().objects[1].label, "T2", "the typed label is kept");
});

test("(18) imported briefing: an unknown stage type or a fractional number is cleaned, never a reason to refuse the stage", () => {
  // Stages saved before this check (imports, share links) must still open.
  const base = JSON.parse(JSON.stringify(createStage()));
  const withB = (patch) => validateStage({ ...base, briefing: { ...base.briefing, ...patch } });
  const odd = withB({ stageType: "constructor" });
  assert.equal(odd.ok, true);
  assert.equal(odd.stage.briefing.stageType, "");
  assert.equal(withB({ stageType: "Long" }).stage.briefing.stageType, "Long");
  assert.equal(withB({ stageNumber: 2.5 }).stage.briefing.stageNumber, 3);
  assert.equal(withB({ stageNumber: 3 }).stage.briefing.stageNumber, 3);
  assert.equal(withB({ rounds: 7.4 }).stage.briefing.rounds, 7);
  assert.equal(withB({ rounds: 12 }).stage.briefing.rounds, 12);
  assert.equal(withB({ stageNumber: "x" }).ok, false, "not a number at all is still an error");
  const cleared = withB({ rounds: null });
  assert.equal(cleared.ok, true);
  assert.equal(Object.hasOwn(cleared.stage.briefing, "rounds"), false);
});

test("(38) the printed map's grid starts at the bay edge, like the app's grid", () => {
  const s = createStage({ width: 15, depth: 20 });
  const m = mapModel(s, { width: 200, height: 280 });
  const bay = m.items.find((i) => i.kind === "bay");
  const scale = bay.w / 15;
  const xs = m.items.filter((i) => i.kind === "grid" && i.points[0][0] === i.points[1][0]).map((i) => i.points[0][0]);
  assert.ok(xs.length >= 10);
  for (const x of xs) {
    const k = (x - bay.x) / scale;
    assert.ok(Math.abs(k - Math.round(k)) < 1e-6, `a grid line ${k} m from the bay edge`);
  }
});

test("(39) mirror and a smaller bay keep line points and route points on the floor", () => {
  let s = createStage({ width: 20, depth: 30 });
  let r = addObject(s, "paper-ipsc", [9, 10]); s = r.stage;
  r = addObject(s, "shooting-position", [-9, 3]); s = r.stage; const sp = r.id;
  s = { ...s, objects: s.objects.map((o) => (o.id === sp ? { ...o, via: [[9.5, 20]] } : o)) };
  s = addLine(s, "fault-line", [[9.5, 25], [-9.5, 25]], false).stage;
  const ed = createEditor({ stage: s });
  ed.dispatch({ type: "setBay", width: 10, depth: 20 });
  const inBay = ([x, z]) => Math.abs(x) <= 5 + 1e-9 && z >= 0 && z <= 20 + 1e-9;
  const st = ed.stage();
  for (const p of st.lines[0].points) assert.ok(inBay(p), `line point ${p}`);
  for (const p of st.objects.find((o) => o.id === sp).via) assert.ok(inBay(p), `route point ${p}`);
  // Mirror a selection about its centre in a bay with its back-left corner cut away (x 4..10,
  // z 20..30): the mirrored line and route points would land in the cut.
  let n = setBay(createStage({ width: 20, depth: 30 }), 20, 30, { shape: "notch", notchSide: "left", notchWidth: 6, notchDepth: 10 });
  r = addObject(n, "paper-ipsc", [9, 10]); n = r.stage;
  r = addObject(n, "shooting-position", [3, 5]); n = r.stage; const sp2 = r.id;
  n = { ...n, objects: n.objects.map((o) => (o.id === sp2 ? { ...o, via: [[-3, 22]] } : o)) };
  n = addLine(n, "fault-line", [[-3, 25], [-2, 25]], false).stage;
  const ed2 = createEditor({ stage: n });
  ed2.dispatch({ type: "mirror", ids: [n.objects[0].id, sp2, n.lines[0].id] });
  const st2 = ed2.stage();
  for (const p of st2.lines[0].points) assert.ok(insideBay(p, st2.bay), `line point ${p}`);
  for (const p of st2.objects.find((o) => o.id === sp2).via) assert.ok(insideBay(p, st2.bay), `route point ${p}`);
});
