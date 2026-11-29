// Weather: rain or snow falling round the stage, a wet or snowy ground, and wind that slants the
// rain and snow and sways the plants. A view choice in the look settings (saved with the stage,
// never an undo step); outdoors only; it moves with Play and never touches the stage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanLook, LOOK_DEFAULTS, WEATHERS } from "../js/model/look.js";
import { createEnvironment, applyLook } from "../js/render/environments/index.js";
import { fallVelocity } from "../js/render/environments/weather.js";

const bay = { width: 20, depth: 30 };

test("the look settings: weather (none, rain, snow), its amount and the wind's strength", () => {
  assert.deepEqual(WEATHERS.map((w) => w.id), ["none", "rain", "snow"]);
  assert.equal(LOOK_DEFAULTS.weather, "none");
  const c = cleanLook({ ...LOOK_DEFAULTS, weather: "snow", weatherAmount: 0.4, windStrength: 0.7 });
  assert.equal(c.weather, "snow");
  assert.equal(c.weatherAmount, 0.4);
  assert.equal(c.windStrength, 0.7);
  assert.equal(cleanLook({ ...LOOK_DEFAULTS, weather: "hail", weatherAmount: 3 }).weather, "none");
  assert.equal(cleanLook({ ...LOOK_DEFAULTS, weatherAmount: 3 }).weatherAmount, 1);
});

test("rain falls fast and straight in still air; the wind slants it the way it blows; snow falls slowly", () => {
  const still = fallVelocity("rain", 0, 0);
  assert.ok(still[1] < -6 && Math.abs(still[0]) < 1e-9 && Math.abs(still[2]) < 1e-9);
  const windy = fallVelocity("rain", 1, 0);            // wind 0° = toward down range (+z)
  assert.ok(windy[2] > 2, "carried down range");
  const side = fallVelocity("rain", 1, 90);            // 90° = toward +x
  assert.ok(side[0] > 2 && Math.abs(side[2]) < 1e-9);
  const snow = fallVelocity("snow", 0, 0);
  assert.ok(snow[1] < 0 && snow[1] > -2, "snow drifts down slowly");
});

test("outdoors: rain shows as streaks, snow as flakes, none as nothing; the amount sets how many", () => {
  const env = createEnvironment("outdoor", bay);
  assert.ok(env.weather, "outdoor surroundings have weather");
  applyLook(env, { ...LOOK_DEFAULTS, weather: "rain", weatherAmount: 0.5 }, bay);
  assert.equal(env.weather.rain.visible, true);
  assert.equal(env.weather.snow.visible, false);
  const half = env.weather.count();
  applyLook(env, { ...LOOK_DEFAULTS, weather: "rain", weatherAmount: 1 }, bay);
  assert.ok(env.weather.count() > half * 1.5, "more drops at full amount");
  applyLook(env, { ...LOOK_DEFAULTS, weather: "snow", weatherAmount: 0.5 }, bay);
  assert.equal(env.weather.snow.visible, true);
  assert.equal(env.weather.rain.visible, false);
  applyLook(env, { ...LOOK_DEFAULTS, weather: "none" }, bay);
  assert.equal(env.weather.group.visible, false);
  env.dispose();
});

test("the ground gets wet in rain and white in snow, and dry again with none", () => {
  const env = createEnvironment("outdoor", bay);
  applyLook(env, { ...LOOK_DEFAULTS, weather: "rain", weatherAmount: 0.8 }, bay);
  assert.ok(env.weather.ground.wet > 0.5 && env.weather.ground.snow === 0);
  applyLook(env, { ...LOOK_DEFAULTS, weather: "snow", weatherAmount: 0.8 }, bay);
  assert.ok(env.weather.ground.snow > 0.5 && env.weather.ground.wet === 0);
  applyLook(env, { ...LOOK_DEFAULTS, weather: "none" }, bay);
  assert.deepEqual(env.weather.ground, { wet: 0, snow: 0 });
  env.dispose();
});

test("with Play, the drops fall and wrap round inside their box above the bay", () => {
  const env = createEnvironment("outdoor", bay);
  applyLook(env, { ...LOOK_DEFAULTS, weather: "rain", weatherAmount: 0.3 }, bay);
  const pos = env.weather.rain.geometry.attributes.position.array;
  const y0 = pos[1];
  env.weather.tick(0.1);
  assert.notEqual(pos[1], y0, "moved");
  for (let k = 0; k < 40; k++) env.weather.tick(0.37 * k);
  const box = env.weather.box;
  for (let i = 0; i < env.weather.count() * 6; i += 3) {
    assert.ok(pos[i + 1] >= box.minY - 1 && pos[i + 1] <= box.maxY + 1, "y stays in the box");
    assert.ok(pos[i] >= box.minX - 2 && pos[i] <= box.maxX + 2, "x stays in the box");
  }
  env.dispose();
});

test("indoors and on the blueprint there is no weather", () => {
  for (const name of ["industrial", "blueprint"]) {
    const env = createEnvironment(name, bay);
    assert.equal(env.weather, null, name);
    applyLook(env, { ...LOOK_DEFAULTS, weather: "snow", weatherAmount: 1 }, bay);      // ignored, no error
    env.dispose();
  }
});

test("wind alone (no rain or snow) still sways the plants with Play; still air doesn't", () => {
  const env = createEnvironment("outdoor", bay);
  applyLook(env, { ...LOOK_DEFAULTS, weather: "none", windStrength: 0.8 }, bay);
  assert.equal(env.weather.tick(1.5), true, "keeps drawing for the sway");
  applyLook(env, { ...LOOK_DEFAULTS, weather: "none", windStrength: 0 }, bay);
  assert.equal(env.weather.tick(2), false);
  env.dispose();
});
