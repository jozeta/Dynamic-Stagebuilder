// Paper targets: three more layouts from real stage photos (two overlapping with the lower one in
// front, the same with a no-shoot between them, and three stacked each in front of the one above),
// a card can be mounted upside down, and the printed letters read the right way round.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LAYOUTS, layoutOf, layoutDefaults, arrayCards, arrayStands, arrayCounts, mirrorPaper, FLIP_PARAMS } from "../js/model/arrays.js";
import { defaultParams } from "../js/model/props.js";
import { validateStage } from "../js/model/schema.js";
import { createStage, addObject } from "../js/model/stage.js";
import { buildProp } from "../js/render/builders/index.js";
import { cardFaceMapping } from "../js/render/builders/target-shape.js";

const obj = (params) => ({ id: "a", type: "paper-ipsc", position: [0, 5], rotation: 0, params: { ...defaultParams("paper-ipsc"), ...params } });
const H = 0.57;          // the classic card's height (m)

test("three new layouts: deep overlap, overlap with a no-shoot between, three stacked", () => {
  const deep = layoutOf({ layout: "lower-front-deep" });
  assert.equal(deep.id, "lower-front-deep");
  assert.deepEqual(deep.defaults, ["target", "target"]);
  const between = layoutOf({ layout: "lower-front-ns-between" });
  assert.equal(between.id, "lower-front-ns-between");
  assert.deepEqual(between.defaults, ["target", "noshoot", "target"]);
  const three = layoutOf({ layout: "three-stacked" });
  assert.equal(three.id, "three-stacked");
  assert.deepEqual(three.defaults, ["target", "noshoot", "target"]);
  assert.equal(LAYOUTS.length, 13);
});

test("each lower card is in front of the one above, and every card's top stays in view (Target Array Book 2.1)", () => {
  for (const id of ["lower-front-deep", "lower-front-ns-between", "three-stacked"]) {
    const cards = arrayCards(obj({ layout: id }));
    const byHeight = [...cards].sort((a, b) => b.y - a.y);           // the top card first
    for (let i = 1; i < byHeight.length; i++) {
      const above = byHeight[i - 1], below = byHeight[i];
      assert.ok(above.y + H > below.y + H, `${id}: card ${i} is lower`);
      const visible = above.y + H - (below.y + H);
      assert.ok(visible >= 0.02 && visible >= 0.03 * H, `${id}: the top of the card above shows (${visible.toFixed(3)} m)`);
    }
    // Only the top card stands on sticks; the ones in front are stapled to it.
    assert.equal(arrayStands(obj({ layout: id })).length, 1, id);
  }
  // Photo 3: the front card covers about two thirds of the one behind.
  const [back, front] = arrayCards(obj({ layout: "lower-front-deep" }));
  assert.ok(Math.abs((back.y - front.y) / H - 0.33) < 0.05);
  assert.deepEqual(arrayCounts(obj(layoutDefaults("three-stacked"))), { paper: 2, noshoot: 1 }, "picked in the app, a layout starts with its own cards");
});

test("a card can be upside down: a switch per card, off by default, kept by the stage file", () => {
  assert.deepEqual(FLIP_PARAMS, ["flip1", "flip2", "flip3"]);
  assert.equal(defaultParams("paper-ipsc").flip1, false);
  const cards = arrayCards(obj({ layout: "lower-front-deep", flip2: true }));
  assert.deepEqual(cards.map((c) => c.flip), [false, true]);
  const { stage, id } = addObject(createStage(), "paper-ipsc", [0, 8], 0, { layout: "lower-front-deep", flip2: true });
  const back = validateStage(JSON.parse(JSON.stringify(stage)));
  assert.equal(back.ok, true, back.errors?.join("; "));
  assert.equal(back.stage.objects.find((o) => o.id === id).params.flip2, true);
});

test("mirroring a stage keeps each card's flip with that card", () => {
  const p = mirrorPaper({ ...defaultParams("paper-ipsc"), layout: "side-by-side", flip1: true, flip2: false });
  assert.equal(p.flip1, false);
  assert.equal(p.flip2, true, "the flipped left card is now on the right");
});

test("an upside-down card is turned half round about its middle, on the same spot", () => {
  const plain = buildProp(obj({ layout: "single" }));
  const flipped = buildProp(obj({ layout: "single", flip1: true }));
  const card = (g) => { let c = null; g.traverse((o) => { if (o.userData.card && !c) c = o; }); return c; };
  const a = card(plain), b = card(flipped);
  assert.equal(a.rotation.z, 0);
  assert.ok(Math.abs(b.rotation.z - Math.PI) < 1e-9, "turned 180° in its own plane");
  assert.ok(Math.abs(b.position.y - (a.position.y + H)) < 1e-9, "its bottom edge is now its top: the card covers the same area");
  assert.equal(b.position.x, a.position.x);
});

test("the printed face is mapped so letters read the right way round from the shooter's side", () => {
  // The face points toward −z (toward the shooter); seen from there, +x (the shooter's left) is on
  // the left of the picture, so it must take the left of the printed canvas (u = 0).
  const m = cardFaceMapping({ w: 0.45, h: 0.57 });
  const u = (x) => x * m.repeat[0] + m.offset[0];
  assert.ok(Math.abs(u(0.225) - 0) < 1e-9, "the shooter's left edge: the canvas's left");
  assert.ok(Math.abs(u(-0.225) - 1) < 1e-9, "the shooter's right edge: the canvas's right");
  const v = (y) => y * m.repeat[1] + m.offset[1];
  assert.ok(Math.abs(v(0)) < 1e-9 && Math.abs(v(0.57) - 1) < 1e-9, "bottom to top");
});

test("picking another layout starts every card the right way up", async () => {
  const { createEditor } = await import("../js/editor.js");
  const { stage, id } = addObject(createStage(), "paper-ipsc", [0, 8], 0, { layout: "lower-front-deep", flip2: true });
  const ed = createEditor({ stage });
  ed.dispatch({ type: "setParams", id, params: { layout: "three-stacked" } });
  const p = ed.stage().objects.find((o) => o.id === id).params;
  assert.deepEqual([p.flip1, p.flip2, p.flip3], [false, false, false]);
});

test("an upside-down card's painted hard cover follows the flipped card's shape", () => {
  // The Classic octagon is the same both ways up, so the head target shows the turn.
  const g = buildProp(obj({ layout: "single", style: "head", flip1: true, card1: "target:lower-1/3" }));
  let paint = null;
  g.traverse((o) => { if (o.userData.part === "cover") paint = o; });
  assert.ok(paint, "painted");
  const p = paint.geometry.attributes.position;
  const bottom = [];
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 1e-6) bottom.push(p.getX(i));
  const span = Math.max(...bottom) - Math.min(...bottom);
  assert.ok(Math.abs(span - 0.15) < 0.005, `the flipped card's bottom edge is its 15 cm head (${span.toFixed(3)})`);
});
