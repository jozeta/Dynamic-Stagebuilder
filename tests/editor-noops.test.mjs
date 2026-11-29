// Actions that change nothing make no undo step; a read-only view (a view link) never changes the
// stage; a locked prop can't be turned or moved by any route (inspector field, eye pad, drag).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEditor } from "../js/editor.js";
import { createStage, newStage, addObject } from "../js/model/stage.js";
import { setFlag } from "../js/model/layers.js";

test("actions on ids that aren't on the stage make no undo step", () => {
  const ed = createEditor({ stage: createStage() });
  ed.dispatch({ type: "delete", ids: ["gone"] });
  ed.dispatch({ type: "setRotation", id: "nope", value: 90 });
  ed.dispatch({ type: "updateGroup", id: "nope", patch: { name: "x" } });
  ed.dispatch({ type: "setLabel", id: "nope", text: "T9" });
  ed.dispatch({ type: "renumber" });
  ed.dispatch({ type: "setBriefing", patch: {} });
  assert.equal(ed.state.history.past.length, 0);
});

test("a read-only view: toggling the grid changes nothing and makes no undo step", () => {
  const ed = createEditor({ stage: newStage() });
  ed.setReadOnly(true);
  const before = ed.stage();
  ed.dispatch({ type: "toggleGrid" });
  assert.equal(ed.stage(), before);
  assert.equal(ed.state.history.past.length, 0);
});

test("a locked prop: the rotation field and moves leave it where it is", () => {
  let { stage, id } = addObject(createStage(), "barrel", [0, 5]);
  stage = setFlag(stage, [id], "locked", true);
  const ed = createEditor({ stage });
  ed.dispatch({ type: "setRotation", id, value: 90 });
  assert.equal(ed.stage().objects[0].rotation, 0);
  ed.dispatch({ type: "move", id, position: [3, 3] });
  assert.deepEqual(ed.stage().objects[0].position, [0, 5]);
});
