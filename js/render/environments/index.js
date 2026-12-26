// Environments: everything around the stage (ground, surroundings, sky, light). They build into their
// own group and never read or change stage objects.
import { technical } from "./technical.js";
import { outdoor } from "./outdoor.js";
import { blueprint } from "./blueprint.js";
import { custom } from "./custom.js";
import { industrial } from "./industrial.js";
import { tyres } from "./tyres.js";
export { setTemplate, removeTemplate, getTemplate } from "./custom.js";
import { disposeGroup } from "./common.js";
import { createWeather } from "./weather.js";
export { applyLook } from "./common.js";

const FACTORIES = { technical, outdoor, tyres, blueprint, industrial };
export const ENVIRONMENT_NAMES = Object.keys(FACTORIES);
export const ENVIRONMENT_LABELS = { technical: "Technical", outdoor: "Outdoor", tyres: "Tyre wall", blueprint: "Blueprint", industrial: "Industrial" };

export function createEnvironment(name, bay, options = {}) {
  // Your own surroundings: "custom:<id>" (an unknown id still gives a plain floor).
  const make = name.startsWith("custom:") ? (b, o) => custom(b, { ...o, templateId: name.slice(7) }) : FACTORIES[name];
  if (!make) throw new Error(`Unknown environment: ${name}`);
  const env = make(bay, options);
  // Weather (rain, snow, wind) outdoors: not in a hall (lit indoors) or on the blueprint.
  const weather = env.indoor || name === "blueprint" ? null : createWeather(bay, env);
  if (weather) env.group.add(weather.group);
  return {
    ...env,
    weather,
    hazeFog: null,
    dispose() {
      weather?.dispose();
      env.clouds?.dispose();
      disposeGroup(env.group);
      if (env.background?.isTexture) env.background.dispose();
      env.reflectionSky?.dispose();
      for (const l of env.lights) l.shadow?.map?.dispose();
    },
  };
}
