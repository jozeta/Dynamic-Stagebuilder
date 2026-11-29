// Autosave: a read-only view link is never written to the projects.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAutosave } from "../js/storage/autosave.js";

test("while skip() is true (a read-only view link), nothing is written, not even by a flush", async () => {
  const puts = [];
  const store = { put: async (r) => { puts.push(r); } };
  let stage = { id: "v", name: "View", objects: [], lines: [], settings: {} };
  let viewing = true;
  const a = createAutosave({ store, getStage: () => stage, skip: () => viewing });
  a.markSaved({ ...stage });
  stage = { ...stage, settings: { look: { weather: "snow" } } };        // a look change while viewing
  await a.flush();
  assert.equal(puts.length, 0);
  viewing = false;
  await a.flush();
  assert.equal(puts.length, 1, "saves again once the view is left");
});
