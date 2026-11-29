// The Classic IPSC target and Mini Target follow the official IPSC diagrams (ipsc.org, Rules →
// Diagrams: "The IPSC Target" and "IPSC Mini Target"), measured from the top-left corner there and
// written here from the bottom centre.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STYLES, shapeFor } from "../js/render/builders/target-shape.js";

test("IPSC Target: 45 × 57 cm octagon, 15 cm flats, 19 cm bevels top and bottom", () => {
  const s = shapeFor("classic", false);
  assert.deepEqual(s.grid, { w: 45, h: 57 });
  assert.deepEqual(s.outline, [[-7.5, 0], [7.5, 0], [22.5, 19], [22.5, 38], [7.5, 57], [-7.5, 57], [-22.5, 38], [-22.5, 19]]);
});

test("IPSC Target: A and C zones as in the diagram", () => {
  const [a, c] = shapeFor("classic", false).zones;
  assert.deepEqual(a, [[-2.5, 22], [2.5, 22], [7.5, 29.5], [7.5, 38], [2.5, 54.5], [-2.5, 54.5], [-7.5, 38], [-7.5, 29.5]]);
  assert.deepEqual(c, [[-5, 12], [5, 12], [15, 23.5], [15, 38], [7.5, 57], [-7.5, 57], [-15, 38], [-15, 23.5]]);
});

test("IPSC Mini Target: its own 30 × 37.5 cm drawing (not an exact 2/3 scale)", () => {
  const s = shapeFor("classic", true);
  assert.deepEqual(s.grid, { w: 30, h: 37.5 });
  assert.deepEqual(s.outline, [[-5, 0], [5, 0], [15, 12.5], [15, 25], [5, 37.5], [-5, 37.5], [-15, 25], [-15, 12.5]]);
  const [a, c] = s.zones;
  assert.deepEqual(a, [[-2, 14.5], [2, 14.5], [5, 19.5], [5, 25], [2, 36], [-2, 36], [-5, 25], [-5, 19.5]]);
  assert.deepEqual(c, [[-3.5, 7.5], [3.5, 7.5], [10, 15.5], [10, 25], [5, 37.5], [-5, 37.5], [-10, 25], [-10, 15.5]]);
});

test("every letter sits inside its zone's band on the card", () => {
  for (const mini of [false, true]) for (const style of Object.keys(STYLES)) {
    const s = shapeFor(style, mini);
    for (const [, x, y] of s.letters) {
      assert.ok(Math.abs(x) < s.grid.w / 2 && y > 0 && y < s.grid.h, `${style} ${mini} ${x},${y}`);
    }
  }
});

test("the head style has no mini drawing of its own and scales its full one", () => {
  assert.equal(shapeFor("head", true), STYLES.head);
});

const inside = (poly, [x, y]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

test("each letter is printed in the zone it names", () => {
  for (const mini of [false, true]) {
    const { outline, zones: [a, c], letters } = shapeFor("classic", mini);
    for (const [t, x, y] of letters) {
      const p = [x, y], zone = inside(a, p) ? "A" : inside(c, p) ? "C" : inside(outline, p) ? "D" : "off";
      assert.equal(zone, t, `${mini ? "mini" : "full"} ${t} at ${x},${y}`);
    }
  }
});

test("the lower third of an outline (hard cover) is cut at a third of its height", async () => {
  const { lowerPart } = await import("../js/render/builders/target-shape.js");
  const s = shapeFor("classic", false);
  assert.deepEqual(lowerPart(s.outline, 19), [[-7.5, 0], [7.5, 0], [22.5, 19], [-22.5, 19]]);
  const half = lowerPart(s.outline, 28.5);
  assert.deepEqual(half, [[-7.5, 0], [7.5, 0], [22.5, 19], [22.5, 28.5], [-22.5, 28.5], [-22.5, 19]]);
});
