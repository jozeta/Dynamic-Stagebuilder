// Card heights: each card of a paper target moves up or down on its own (rise1…rise3, metres), to
// set the gap or overlap between cards; a single card moves on its sticks, the stand height kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { arrayCards, arrayExtent, arrayIssues, layoutDefaults, mirrorPaper, RISE_PARAMS } from "../js/model/arrays.js";
import { defaultParams } from "../js/model/props.js";
import { validateStage } from "../js/model/schema.js";
import { createStage, addObject } from "../js/model/stage.js";
import { createEditor } from "../js/editor.js";

const H = 0.57;
const obj = (params, type = "paper-ipsc") => ({ id: "a", type, position: [0, 5], rotation: 0, params: { ...defaultParams(type), ...params } });
const near = (a, b) => Math.abs(a - b) < 1e-9;

test("three height params, 0 by default, for IPSC and mini targets", () => {
  assert.deepEqual(RISE_PARAMS, ["rise1", "rise2", "rise3"]);
  for (const t of ["paper-ipsc", "paper-mini"]) for (const k of RISE_PARAMS) assert.equal(defaultParams(t)[k], 0, `${t} ${k}`);
});

test("0 changes nothing", () => {
  const before = arrayCards(obj({ layout: "stacked" }));
  assert.deepEqual(arrayCards(obj({ layout: "stacked", rise1: 0, rise2: 0 })), before);
});

test("raising the upper of two stacked cards opens the gap; the lower stays", () => {
  const [lo0, up0] = arrayCards(obj({ layout: "stacked" }));
  const [lo, up] = arrayCards(obj({ layout: "stacked", rise2: 0.1 }));
  assert.ok(near(lo.y, lo0.y));
  assert.ok(near(up.y, up0.y + 0.1));
});

test("a single card moves on its sticks: not cancelled out, and the top follows", () => {
  const [c] = arrayCards(obj({ layout: "single", rise1: 0.12 }));
  assert.ok(near(c.y, 0.12));
  assert.ok(near(arrayExtent(obj({ layout: "single", rise1: 0.12 })).top, H + 0.12));
  const [d] = arrayCards(obj({ layout: "single", rise1: -0.05 }));
  assert.ok(near(d.y, -0.05));
});

test("a new layout starts every card at its usual height", () => {
  const d = layoutDefaults("three-side");
  for (const k of RISE_PARAMS) assert.equal(d[k], 0);
});

test("mirroring keeps each card's height with that card", () => {
  const p = mirrorPaper({ ...defaultParams("paper-ipsc"), layout: "side-by-side", rise1: 0.1, rise2: 0 });
  assert.equal(p.rise1, 0);
  assert.equal(p.rise2, 0.1);
});

test("a card stapled in front that no longer reaches the card behind is flagged", () => {
  // lower-front: the front card (2) covers the lower half of the one behind; lowered 40 cm it hangs free.
  const issues = arrayIssues(obj({ layout: "lower-front", rise2: -0.4 }));
  assert.ok(issues.some((s) => /stapled/i.test(s)), issues.join(" | "));
  assert.deepEqual(arrayIssues(obj({ layout: "lower-front" })), []);
});

test("a front card raised over the top of the card behind is flagged, citing the Handbook", () => {
  const issues = arrayIssues(obj({ layout: "lower-front", rise2: 0.3 }));
  assert.ok(issues.some((s) => /top/i.test(s) && /2\.1/.test(s)), issues.join(" | "));
});

test("the editor keeps a height within ±50 cm, in whole centimetres", () => {
  const { stage, id } = addObject(createStage(), "paper-ipsc", [0, 8], 0, { layout: "stacked" });
  const ed = createEditor({ stage });
  ed.dispatch({ type: "setParams", id, params: { rise2: 0.123 } });
  assert.equal(ed.stage().objects[0].params.rise2, 0.12);
  ed.dispatch({ type: "setParams", id, params: { rise2: 3 } });
  assert.equal(ed.stage().objects[0].params.rise2, 0.5);
});

test("a stage file keeps the heights, and an older file without them opens at 0", () => {
  const { stage, id } = addObject(createStage(), "paper-ipsc", [0, 8], 0, { layout: "stacked", rise2: 0.07 });
  const back = validateStage(JSON.parse(JSON.stringify(stage)));
  assert.equal(back.ok, true, back.errors?.join("; "));
  assert.equal(back.stage.objects.find((o) => o.id === id).params.rise2, 0.07);
  const old = JSON.parse(JSON.stringify(stage));
  for (const o of old.objects) for (const k of RISE_PARAMS) delete o.params[k];
  const v = validateStage(old);
  assert.equal(v.ok, true, v.errors?.join("; "));
  assert.equal(v.stage.objects[0].params.rise1, 0);
});

// Review findings.
test("a stock layout with no card moved shows no warning (mini, Classic)", () => {
  for (const type of ["paper-ipsc", "paper-mini"]) for (const style of ["classic", "head"]) for (const id of ["lower-front-ns-between", "lower-front", "three-stacked", "lower-front-23", "pyramid", "three-middle-front", "three-middle-behind", "side-left"]) {
    const o = { id: "a", type, position: [0, 5], rotation: 0, params: { ...defaultParams(type), ...layoutDefaults(id), style, mountHeight: 0.3 } };
    assert.deepEqual(arrayIssues(o), [], `${type} ${style} ${id}`);
  }
});

test("a card can't go below the ground: it rests on it, and its sticks never get a negative height", () => {
  const [c] = arrayCards(obj({ layout: "single", mountHeight: 0.1, rise1: -0.5 }));
  assert.ok(near(c.y, -0.1), `bottom at ${0.1 + c.y} m`);
});

test("two cards on the same sticks moved into each other are flagged", () => {
  const issues = arrayIssues(obj({ layout: "stacked", rise1: 0.3 }));
  assert.ok(issues.some((s) => /overlap/i.test(s)), issues.join(" | "));
});

test("a card on its own stand in front raised over the tops of the cards behind is flagged", () => {
  const issues = arrayIssues(obj({ layout: "three-middle-front", rise2: 0.4 }));
  assert.ok(issues.some((s) => /top/i.test(s) && /2\.1/.test(s)), issues.join(" | "));
  const back = arrayIssues(obj({ layout: "pyramid", rise3: -0.45 }));
  assert.ok(back.some((s) => /top/i.test(s)), back.join(" | "));
});

test("a new layout starts its cards at 0 also when the same edit chooses the cards", () => {
  const { stage, id } = addObject(createStage(), "paper-ipsc", [0, 8], 0, { layout: "stacked", rise2: 0.4 });
  const ed = createEditor({ stage });
  ed.dispatch({ type: "setParams", id, params: { layout: "three-stacked", card1: "target", card2: "noshoot", card3: "target" } });
  const p = ed.stage().objects[0].params;
  for (const k of RISE_PARAMS) assert.equal(p[k], 0, k);
});
