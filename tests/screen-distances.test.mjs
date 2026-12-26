// Distances on screen: Top view shows the print's distance lines on the ground; two selected things
// are joined by a faint line with their distance.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createStage, addObject, setStart, START_ID } from "../js/model/stage.js";
import { screenDistances, distancePairs } from "../js/model/distances.js";

function stage3() {
  let s = createStage();
  const a = addObject(s, "popper", [0, 5]); s = a.stage;
  const b = addObject(s, "popper", [3, 9]); s = b.stage;
  const c = addObject(s, "popper", [-2, 12]); s = c.stage;
  return { s, a: a.id, b: b.id, c: c.id };
}

test("Top view: the same legs as the printed distance sheet", () => {
  const { s } = stage3();
  const { legs } = screenDistances(s, { top: true });
  const printed = distancePairs(s).flatMap((p) => p.legs);
  assert.deepEqual(legs.map((l) => [l.from, l.to, l.text]), printed.map((l) => [l.from, l.to, l.text]));
  assert.ok(legs.length >= 2);
});

test("not in Top view: no legs", () => {
  assert.deepEqual(screenDistances(stage3().s, { top: false }).legs, []);
});

test("Top view leaves hidden props out", () => {
  const { s, c } = stage3();
  const hidden = { ...s, objects: s.objects.map((o) => (o.id === c ? { ...o, hidden: true } : o)) };
  const legs = screenDistances(hidden, { top: true }).legs;
  assert.ok(legs.every((l) => l.from[1] !== 12 && l.to[1] !== 12), "no leg reaches the hidden popper at z 12");
});

test("two selected: a straight line centre to centre with its distance", () => {
  const { s, a, b } = stage3();
  const { pair } = screenDistances(s, { selection: [a, b] });
  assert.deepEqual(pair.from, [0, 5]);
  assert.deepEqual(pair.to, [3, 9]);
  assert.equal(pair.text, "5.0 m");
});

test("a prop and the start box count as two", () => {
  let { s, a } = stage3();
  s = setStart(s, [0, 1]);
  const { pair } = screenDistances(s, { selection: [START_ID, a] });
  assert.equal(pair.text, "4.0 m");
});

test("one, three or an unknown id: no pair", () => {
  const { s, a, b, c } = stage3();
  assert.equal(screenDistances(s, { selection: [a] }).pair, null);
  assert.equal(screenDistances(s, { selection: [a, b, c] }).pair, null);
  assert.equal(screenDistances(s, { selection: [a, "nope"] }).pair, null);
});

test("Top view is the camera looking almost straight down, however it got there (zoom and pan keep it)", async () => {
  const { looksStraightDown } = await import("../js/model/camera-view.js");
  assert.equal(looksStraightDown([0, -1, 0]), true);
  assert.equal(looksStraightDown([0.05, -0.998, 0.03]), true, "a zoom or pan in Top view");
  assert.equal(looksStraightDown([0, -0.7, -0.7]), false, "Isometric");
  assert.equal(looksStraightDown([0, 0, -1]), false, "Shooter's eye, looking ahead");
});
