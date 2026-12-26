// Top view's measurements can be hidden (a checkbox beside the Top button); the choice is per browser.
import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { loadTopMeasures, saveTopMeasures } = await import("../js/ui/prefs.js");

test("shown until hidden, and remembered", () => {
  assert.equal(loadTopMeasures(), true);
  saveTopMeasures(false);
  assert.equal(loadTopMeasures(), false);
  saveTopMeasures(true);
  assert.equal(loadTopMeasures(), true);
});

test("junk in storage: shown", () => {
  store.set("dsb:top-measures", "maybe");
  assert.equal(loadTopMeasures(), true);
});
