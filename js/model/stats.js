// Stage statistics, recomputed from the stage on every edit.
import { PROPS } from "./props.js";
import { SCORING } from "./scoring-rules.js";
import { arrayCounts } from "./arrays.js";

// Steel props with several plates (a plate rack, a Texas star, a dueling tree) count each plate.
const steelCount = (o) => PROPS[o.type].plates?.(o.params ?? {}) ?? 1;

export function stageStats(stage, rules = SCORING) {
  let paper = 0, steel = 0, noShoots = 0;
  for (const o of stage.objects) {
    if (!Object.hasOwn(PROPS, o.type)) continue;      // an unknown prop (old or damaged data) counts as nothing
    const kind = PROPS[o.type].scoring;
    if (kind === "paper") { const c = arrayCounts(o); paper += c.paper; noShoots += c.noshoot; }
    else if (kind === "steel") steel += steelCount(o);
  }
  // A fixed drill (from the library) fires a set number of rounds, more than its targets need.
  const fixed = Number.isFinite(stage.briefing?.rounds) ? stage.briefing.rounds : 0;
  const targetRounds = paper * rules.hitsPerPaper + steel * rules.hitsPerSteel;
  const minRounds = Math.max(fixed, targetRounds);
  // Every round of a fixed drill is scored on its paper target (El Presidente: 4 hits on each of 3
  // targets, 12 × 5 = 60): the rounds beyond 2 per target add a paper hit's points each. Steel takes
  // one hit, so extra rounds score only when there is paper to put them on.
  const extra = paper ? Math.max(0, fixed - targetRounds) : 0;
  const maxPoints = paper * rules.hitsPerPaper * rules.pointsPerPaperHit + steel * rules.hitsPerSteel * rules.pointsPerSteelHit
    + extra * rules.pointsPerPaperHit;
  const limits = rules.courseLimits;
  let suggestedType = null;
  if (minRounds > 0) suggestedType = minRounds <= limits.Short ? "Short" : minRounds <= limits.Medium ? "Medium" : "Long";
  return { paper, steel, noShoots, minRounds, maxPoints, suggestedType, overLimit: minRounds > limits.Long };
}
