// Poppers follow the official IPSC diagram (ipsc.org, Rules → Diagrams: "IPSC Poppers").
import { test } from "node:test";
import assert from "node:assert/strict";
import { TARGET_SIZES } from "../js/model/props.js";
import { popperShape } from "../js/render/builders/steel.js";

test("popper sizes: IPSC 30 cm head, 85 cm tall; Mini 20 cm head, 56 cm tall", () => {
  assert.equal(TARGET_SIZES.popper.w, 0.30);
  assert.equal(TARGET_SIZES.popper.h, 0.85);
  assert.equal(TARGET_SIZES.miniPopper.w, 0.20);
  assert.equal(TARGET_SIZES.miniPopper.h, 0.56);
});

test("popper body widens from 15 cm at the foot to 20 cm where it meets the head", () => {
  const pts = popperShape(0.30, 0.85).getPoints(64);
  const near = (a, b) => Math.abs(a - b) < 1e-3;
  const foot = pts.filter((p) => near(p.y, 0)).map((p) => p.x);
  assert.ok(near(Math.max(...foot) - Math.min(...foot), 0.15), "15 cm foot");
  // The head's centre is 70 cm up with a 15 cm radius; the 20 cm neck lies on that circle.
  const neckY = 0.70 - Math.sqrt(0.15 ** 2 - 0.10 ** 2);
  const neck = pts.filter((p) => near(p.y, neckY)).map((p) => p.x);
  assert.ok(neck.length >= 2 && near(Math.max(...neck) - Math.min(...neck), 0.20), `20 cm neck at ${neckY.toFixed(3)} m`);
  assert.ok(near(Math.max(...pts.map((p) => p.y)), 0.85), "85 cm tall");
});

test("the popper choice is labelled with the sizes the popper is built at", async () => {
  const { popperKindLabel } = await import("../js/model/props.js");
  assert.equal(popperKindLabel("ipsc"), "IPSC popper (85 cm)");
  assert.equal(popperKindLabel("mini"), "Mini popper (56 cm)");
});

test("the built (bevelled) popper keeps the diagram's 15 cm foot, 20 cm neck and 30 cm head", async () => {
  const { buildPopper } = await import("../js/render/builders/steel.js");
  const { defaultParams } = await import("../js/model/props.js");
  for (const [kind, foot, neck, head, h] of [["ipsc", 0.15, 0.20, 0.30, 0.85], ["mini", 0.10, 0.135, 0.20, 0.56]]) {
    const g = buildPopper({ id: "p", type: "popper", params: { ...defaultParams("popper"), kind, baseHeight: 0 } });
    let body = null;
    g.traverse((o) => { if (o.isMesh && o.geometry.type === "ExtrudeGeometry") body = o; });
    const pos = body.geometry.attributes.position, pts = [];
    for (let i = 0; i < pos.count; i++) pts.push([pos.getX(i), pos.getY(i)]);
    const span = (sel) => { const xs = pts.filter(sel).map(([x]) => x); return Math.max(...xs) - Math.min(...xs); };
    const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) < tol, `${kind} ${msg}: ${a.toFixed(4)} vs ${b}`);
    near(span(([, y]) => y < 0.002), foot, 0.003, "foot");
    near(span(() => true), head, 0.003, "head");
    const ys = pts.map(([, y]) => y);
    near(Math.max(...ys) - Math.min(...ys), h - 0.02, 0.003, "height above the base plate");
    // Where the body meets the head: the chord of the head's circle as wide as the neck.
    const r = head / 2, neckY = (h - 0.02) - r - Math.sqrt(r * r - (neck / 2) ** 2);
    near(span(([, y]) => Math.abs(y - neckY) < 0.004), neck, 0.006, "neck");
  }
});
