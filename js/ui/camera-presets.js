// Which camera preset (Isometric, Top, Front) the view is in, for the buttons' aria-pressed: the last
// one chosen, until the camera moves another way (turned by hand, the camera arrows, Frame all, a
// remembered view put back). Shooter's eye is its own mode (ui/eye-steps.js) and wins while it is on.
// No DOM: the rig's methods are wrapped where they are, so every caller (toolbar, keys, the
// right-click menu, opening a project) is seen.
export function trackPresets(rig) {
  let active = null;
  const listeners = [];
  const set = (name) => { active = name ?? null; for (const f of listeners) f(active); };
  const wrap = (key, after) => {
    const f = rig[key];
    if (typeof f !== "function") return;
    rig[key] = (...args) => { const r = f.apply(rig, args); after(args); return r; };
  };
  wrap("preset", ([name]) => set(name));
  for (const key of ["frameAll", "setView", "move", "focusOn"]) wrap(key, () => set(null));
  rig.controls?.addEventListener?.("start", () => set(null));       // the view turned, panned or zoomed by hand
  return {
    get active() { return active; },
    /** Put a preset back (after printing, which moves the camera and returns it). */
    set,
    onChange(f) { listeners.push(f); },
  };
}

/** aria-pressed for each preset button: the active one, or Shooter's eye while that mode is on. */
export const pressedPresets = (presets, active, shooterOn) => presets.map((p) => (shooterOn ? p === "shooter" : p === active));
