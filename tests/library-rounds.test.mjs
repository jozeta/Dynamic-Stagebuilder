// A fixed drill fires a set number of rounds (Four Aces: two, a reload, two more on one target);
// the printed brief says that number, as the library card does, and it survives the stage file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STAGE_LIBRARY, libraryStage, librarySummary } from "../js/model/stage-library.js";
import { briefingRows } from "../js/model/briefing.js";
import { validateStage } from "../js/model/schema.js";

test("every library card's rounds match the opened stage's printed Minimum rounds", () => {
  const off = [];
  for (const spec of STAGE_LIBRARY) {
    const card = librarySummary(spec).rounds;
    const brief = briefingRows(libraryStage(spec)).find((r) => r.label === "Minimum rounds").value;
    if (card !== `${brief} rounds`) off.push(`${spec.id}: card "${card}", brief ${brief}`);
  }
  assert.deepEqual(off, []);
});

test("a drill's fixed round count is kept by the stage file; a bad one is refused", () => {
  const spec = STAGE_LIBRARY.find((s) => s.id === "four-aces");
  const st = libraryStage(spec);
  assert.equal(st.briefing.rounds, 4);
  const back = validateStage(JSON.parse(JSON.stringify(st)));
  assert.equal(back.ok, true, back.errors?.join("; "));
  assert.equal(back.stage.briefing.rounds, 4);
  assert.equal(validateStage({ ...JSON.parse(JSON.stringify(st)), briefing: { ...st.briefing, rounds: -3 } }).ok, false);
});

test("a drill of more rounds than a Long course allows says so instead of a range it doesn't fit", async () => {
  const { libraryInfo } = await import("../js/model/stage-library.js");
  const { SCORING } = await import("../js/model/scoring-rules.js");
  for (const spec of STAGE_LIBRARY) {
    const i = libraryInfo(spec);
    if (i.minShots > SCORING.courseLimits.Long) assert.match(i.courseText, /more than a Long course/, spec.id);
  }
  // No library drill is over the limit any more (they all pass the rule checks), so a made-up one.
  const base = STAGE_LIBRARY.find((s) => s.id === "barricade-standard");
  const big = libraryInfo({ ...base, id: "test-over-limit", rounds: SCORING.courseLimits.Long + 4 });
  assert.ok(big.minShots > SCORING.courseLimits.Long, "the example is over the limit");
  assert.match(big.courseText, /more than a Long course/);
});

test("only a fixed drill keeps its round count; every count (panel, match, checks) follows the stage", async () => {
  const { stageStats } = await import("../js/model/stats.js");
  const { addObject } = await import("../js/model/stage.js");
  const aces = libraryStage(STAGE_LIBRARY.find((s) => s.id === "four-aces"));
  assert.equal(stageStats(aces).minRounds, 4, "the drill's 4, not the 2 its one target needs");
  const comstock = STAGE_LIBRARY.find((s) => s.rounds && !(s.fixed === true || s.category === "drill"));
  if (comstock) assert.equal(libraryStage(comstock).briefing.rounds, undefined, `${comstock.id} is counted from the stage`);
  let more = aces;
  for (const x of [-2, 2, 4]) more = addObject(more, "paper-ipsc", [x, 10]).stage;
  assert.ok(stageStats(more).minRounds > 4, "added targets still count");
  assert.equal(briefingRows(more).find((r) => r.label === "Minimum rounds").value, String(stageStats(more).minRounds));
});
