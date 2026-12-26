// Shortcuts are skipped while typing, but not after ticking a checkbox or a radio (focus stays there).
import { test } from "node:test";
import assert from "node:assert/strict";
const { isTyping } = await import("../js/ui/dom.js");

test("a checkbox, radio or button with focus doesn't block the shortcuts", () => {
  for (const type of ["checkbox", "radio", "button"]) assert.equal(isTyping({ tagName: "INPUT", type }), false, type);
});

test("text fields, text areas and dropdowns still do", () => {
  // A slider keeps its arrow keys too.
  for (const type of ["text", "number", "search", "range", ""]) assert.equal(isTyping({ tagName: "INPUT", type }), true, type || "no type");
  assert.equal(isTyping({ tagName: "TEXTAREA" }), true);
  assert.equal(isTyping({ tagName: "SELECT" }), true);
  assert.equal(isTyping({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(isTyping(null), false);
});
