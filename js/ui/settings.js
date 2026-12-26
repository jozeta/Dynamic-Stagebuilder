// The settings panel: surroundings, the default IPSC target style, time of day, light, shadows,
// haze and exposure. It is a tab of the right-hand panel beside the Inspector (toolbar *Settings*
// toggles it, *Done* or Escape closes it), so the 3D view stays visible and live.
// Sliders apply while dragging; settings are saved with the stage but aren't undo steps.
// The View tab: Shooter's eye walking speed, and how the figures, position marks and route are
// drawn (shown, colour, see-through). The Props tab hides library groups and single props. Both
// are per-browser preferences.
import { h, icon } from "./dom.js";
import { WALK_SPEEDS } from "../model/route.js";
import { RUN_PARTS, RUN_COLORS } from "../model/run-look.js";
import { LIBRARY_GROUPS, MARKINGS, isShown, setShown } from "../model/visibility.js";
import { PROPS } from "../model/props.js";
import { GROUNDS, FOLIAGE, WEATHERS, groundTone, gridTone, switchLosesSettings, outdoorRange } from "../model/look.js";

// Grid colours offered as swatches (any colour can be picked as well).
const GRID_COLORS = [["#e2eeff", "Pale blue (Blueprint)"], ["#ffffff", "White"], ["#c8ccd2", "Light grey"], ["#55585c", "Dark grey (Technical)"],
  ["#1a1c20", "Black"], ["#ffd23f", "Yellow"], ["#e0453a", "Red"]];
import { customId, customEnv, BUILDING_TYPES, offersPlans } from "../model/surroundings.js";
import { ENVIRONMENT_NAMES, ENVIRONMENT_LABELS } from "../render/environments/index.js";

const SLIDERS = [
  ["hour", "Time", 6, 20, 0.25, (v) => `${String(Math.floor(v)).padStart(2, "0")}:${String(Math.round((v % 1) * 60)).padStart(2, "0")}`],
  ["sun", "Sunlight", 0, 2, 0.05, (v) => `${Math.round(v * 100)} %`],
  ["ambient", "Ambient light", 0, 2, 0.05, (v) => `${Math.round(v * 100)} %`],
  ["softness", "Shadow softness", 0, 8, 0.5, (v) => (v ? `${v}` : "Sharp")],
  ["shadowStrength", "Shadow strength", 0, 1, 0.05, (v) => `${Math.round(v * 100)} %`],
  ["haze", "Haze", 0, 1, 0.05, (v) => (v ? `${Math.round(v * 100)} %` : "Clear")],
  ["exposure", "Exposure", 0.5, 1.6, 0.05, (v) => v.toFixed(2)],
  // Grime, dust at the base and fine dents on every prop and surroundings element.
  ["wear", "Wear and dirt", 0, 1, 0.05, (v) => (v > 0.01 ? `${Math.round(v * 100)} %` : "Clean")],
  // Outdoor clouds; they drift with Play on.
  ["clouds", "Clouds", 0, 1, 0.05, (v) => (v > 0.01 ? `${Math.round(v * 100)} %` : "Clear")],
  ["cloudSpeed", "Cloud speed", 0, 3, 0.1, (v) => (v ? `${Math.round(v * 100)} %` : "Still")],
  ["wind", "Wind direction (0° = toward down range)", 0, 359, 5, (v) => `${Math.round(v)}°`],
  // Weather (outdoors): how much rain or snow, and how hard the wind blows it (and sways the plants).
  ["weatherAmount", "Rain or snow", 0, 1, 0.05, (v) => (v > 0.01 ? `${Math.round(v * 100)} %` : "None")],
  ["windStrength", "Wind strength", 0, 1, 0.05, (v) => (v > 0.01 ? `${Math.round(v * 100)} %` : "Still")],
  ["cloudShadow", "Cloud shadows", 0, 1, 0.05, (v) => (v ? `${Math.round(v * 100)} %` : "None")],
  // The sun by hand, when Time of day is off.
  ["sunElevation", "Sun height", 2, 90, 1, (v) => `${Math.round(v)}°`],
  ["sunAzimuth", "Sun direction (0° = behind the shooter)", 0, 359, 5, (v) => `${Math.round(v)}°`],
  ["sunColor", "Sun colour", 0, 1, 0.02, (v) => (v < 0.25 ? "Dark orange" : v < 0.4 ? "Orange" : v < 0.62 ? "Yellow" : v < 0.85 ? "Warm white" : "White")],
];
const SUN_KEYS = ["sunElevation", "sunAzimuth", "sunColor"];
const OUTDOOR_ONLY = new Set(["haze", "clouds", "cloudSpeed", "cloudShadow"]);
// Weather and wind: every surroundings that is out of doors (not a hall, not the blueprint).
const WEATHER_KEYS = new Set(["wind", "weatherAmount", "windStrength"]);
const hasWeather = (env) => !["industrial", "blueprint"].includes(env);

export function createSettings({ editor, panel, docked = false, modal = panel.tagName === "DIALOG", hide = [], onToggle = () => {}, getHidden = () => ({ categories: [], props: [] }), onHidden = () => {}, mine = null,
  getSpeed = () => "sprint", onSpeed = () => {}, getRunLook = () => null, onRunLook = () => {},
  getContactShadows = () => true, onContactShadows = () => {} }) {
  const d = (a) => editor.dispatch(a);
  const body = h("div", { class: "settings-body" });
  const lookPane = h("div", { id: "settings-look", role: "tabpanel", "aria-labelledby": "settings-tab-look" }, [
    body,
    h("div", { class: "lg-row settings-actions" }, [
      h("button", { type: "button", class: "lg-btn", onclick: () => { d({ type: "setLook", reset: true }); fill(); }, text: "Reset light to defaults" }),
    ]),
  ]);
  const viewPane = h("div", { id: "settings-view", role: "tabpanel", "aria-labelledby": "settings-tab-view", hidden: true });
  const propsPane = h("div", { id: "settings-props", role: "tabpanel", "aria-labelledby": "settings-tab-props", hidden: true });
  const tabButtons = [["look", "Environment"], ["view", "View"], ["props", "Props"]].map(([id, label]) =>
    h("button", { type: "button", class: "lg-tab", role: "tab", id: `settings-tab-${id}`, "aria-controls": `settings-${id}`, "aria-selected": String(id === "look"),
      onclick: () => selectTab(id), text: label }));
  const tabs = h("div", { class: "lg-tabs settings-tabs", role: "tablist", "aria-label": "Settings" }, tabButtons);
  tabs.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const n = tabButtons.length, step = e.key === "ArrowRight" ? 1 : n - 1;
    const next = tabButtons[(tabButtons.indexOf(document.activeElement) + step) % n];
    next.focus(); next.click();
  });
  function selectTab(id) {
    try { localStorage.setItem("dsb:settings-tab", id); } catch { /* private mode */ }     // remembered for the next visit
    for (const b of tabButtons) b.setAttribute("aria-selected", String(b.id === `settings-tab-${id}`));
    lookPane.hidden = id !== "look";
    viewPane.hidden = id !== "view";
    propsPane.hidden = id !== "props";
    if (id === "props") fillProps();
    if (id === "view") fillView();
  }

  // View tab: the walking speed, then each part of the shooter's run: show, colour, see-through.
  function fillView() {
    const look = getRunLook();
    const speedSel = h("select", { class: "lg-select", id: "set-walk-speed", onchange: (e) => onSpeed(e.target.value) },
      WALK_SPEEDS.map((s) => h("option", { value: s.id, text: `${s.name} (${s.pace.toFixed(1)} m/s)` })));
    speedSel.value = getSpeed();
    const part = ({ id, name }) => {
      const p = look[id];
      const set = (patch) => { onRunLook(id, patch); fillView(); viewPane.querySelector(`#run-${id}-show`)?.focus(); };
      const show = h("input", { type: "checkbox", class: "lg-toggle", id: `run-${id}-show`, onchange: (e) => set({ show: e.target.checked }) });
      show.checked = p.show;
      const swatches = h("div", { class: "run-swatches", role: "radiogroup", "aria-label": `${name} colour` }, RUN_COLORS.map((c) => {
        const b = h("button", { type: "button", class: "run-swatch", role: "radio", "aria-checked": String(p.color === c.hex), "aria-label": c.name, title: c.name,
          onclick: () => set({ color: c.hex }) });
        b.style.setProperty("--swatch", c.hex);
        return b;
      }));
      const own = h("input", { type: "color", class: "run-color", id: `run-${id}-color`, value: p.color, "aria-label": `${name}: your own colour`, title: "Your own colour",
        onchange: (e) => set({ color: e.target.value }) });
      const out = h("output", { for: `run-${id}-opacity`, class: "lg-mono settings-value", text: `${Math.round(p.opacity * 100)} %` });
      const slider = h("input", { type: "range", class: "lg-slider", id: `run-${id}-opacity`, min: "0.1", max: "1", step: "0.05", value: String(p.opacity), disabled: !p.show,
        oninput: (e) => { const v = Number(e.target.value); out.textContent = `${Math.round(v * 100)} %`; onRunLook(id, { opacity: v }); } });
      return h("fieldset", { class: "vis-group run-part" }, [
        h("legend", { class: "vis-head" }, [h("label", { for: `run-${id}-show`, class: "vis-name", text: `Show ${name.toLowerCase()}` }), show]),
        h("div", { class: "run-colors" }, [swatches, own]),
        h("div", { class: "settings-row" }, [h("label", { for: `run-${id}-opacity`, text: "Opacity" }), slider, out]),
      ]);
    };
    viewPane.replaceChildren(
      h("div", { class: "settings-row" }, [h("label", { for: "set-walk-speed", text: "Shooter's eye walking speed" }), speedSel]),
      h("p", { class: "lg-muted hint-text", text: "How fast Shooter's eye moves between positions when Play is on." }),
      h("h3", { class: "settings-sub", text: "The shooter's run" }),
      ...RUN_PARTS.map(part),
      h("p", { class: "lg-muted hint-text", text: "Figures are the shooter at the start and at each shooting position; marks are the rings with the facing arrow. Kept in this browser, not saved with the stage." }),
    );
  }

  // Props tab: a switch per group, a checkbox per prop. Hidden props stay on stages that use them.
  const names = { ...Object.fromEntries(MARKINGS.map((m) => [m.id, m.name])), ...Object.fromEntries(Object.values(PROPS).map((p) => [p.type, p.name])) };
  function fillProps() {
    const hidden = getHidden();
    const set = (kind, id, shown) => { onHidden(setShown(getHidden(), kind, id, shown)); fillProps(); };
    // Default style for new IPSC paper targets (each target can still be switched in its properties).
    const ts = h("div", { class: "lg-segmented", role: "radiogroup", "aria-label": "Default target style" });
    for (const [value, label] of [["classic", "Classic (octagon)"], ["head", "With head"]]) {
      const id = `set-ts-${value}`;
      const input = h("input", { type: "radio", name: "set-ts", id, value, onchange: () => { d({ type: "setSetting", key: "targetStyle", value }); fillProps(); } });
      input.checked = (editor.stage().settings.targetStyle || "classic") === value;
      ts.append(input, h("label", { for: id, text: label }));
    }
    propsPane.replaceChildren(
      h("div", { class: "settings-row" }, [h("span", { class: "settings-label", text: "Default target style" }), ts]),
      h("p", { class: "lg-muted hint-text", text: "For new IPSC targets; each target can still be switched in its properties. Saved with the stage." }),
      h("h3", { class: "settings-sub", text: "Shown in the props panel" }),
      h("p", { class: "lg-muted hint-text", text: "Choose what the props panel lists. Hiding a prop doesn't remove it from stages." }),
      ...LIBRARY_GROUPS.map((g) => {
        const groupOn = isShown(hidden, g.id);
        const sw = h("input", { type: "checkbox", class: "lg-toggle", id: `vis-${g.id}`, onchange: (e) => set("category", g.id, e.target.checked) });
        sw.checked = groupOn;
        return h("fieldset", { class: "vis-group" }, [
          h("legend", { class: "vis-head" }, [h("label", { for: `vis-${g.id}`, class: "vis-name", text: g.name }), sw]),
          h("div", { class: "vis-items" }, g.items.map((id) => {
            const box = h("input", { type: "checkbox", id: `vis-item-${id}`, disabled: !groupOn, onchange: (e) => set("prop", id, e.target.checked) });
            box.checked = !hidden.props.includes(id);
            return h("label", { class: "vis-item", for: `vis-item-${id}` }, [box, h("span", { text: names[id] || id })]);
          })),
        ]);
      }),
      h("div", { class: "lg-row settings-actions" }, [h("button", { type: "button", class: "lg-btn", text: "Show everything",
        onclick: () => { onHidden({ categories: [], props: [] }); fillProps(); } })]),
    );
  }
  panel.append(
    h("div", { class: "settings-head" }, [
      h("h2", { class: "lg-subtitle panel-title", id: "settings-title", text: "Settings" }),
    ]),
    tabs,
    lookPane,
    viewPane,
    propsPane,
    // Done at the bottom, staying in view while the panel scrolls.
    h("div", { class: "settings-foot" }, [h("button", { type: "button", class: "lg-btn lg-btn-primary", onclick: () => close(), text: "Done" })]),
  );
  panel.setAttribute("aria-labelledby", "settings-title");
  // The tab you had open last time.
  let savedTab = null;
  try { savedTab = localStorage.getItem("dsb:settings-tab"); } catch { /* private mode */ }
  if (["view", "props"].includes(savedTab)) selectTab(savedTab);
  if (!docked && !modal) panel.hidden = true;
  let isOpen = false;
  function show(open) {
    isOpen = open;
    if (modal) { if (open && !panel.open) panel.showModal(); else if (!open && panel.open) panel.close(); }   // a modal window
    else if (!docked) panel.hidden = !open;      // docked, the dock shows or hides its tab
    for (const el of hide) el.hidden = open;
    onToggle(open);
  }
  function close() { show(false); }
  // A modal closes itself on Escape (and asks nothing: settings apply as you change them).
  if (modal) panel.addEventListener("close", () => { if (isOpen) { isOpen = false; for (const el of hide) el.hidden = false; onToggle(false); } });
  else panel.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });

  // Switching surroundings gives the new ones their own light and surroundings settings: when you
  // have changed any, ask first (Cancel keeps everything as it is).
  const lost = h("p", { class: "lg-muted" });
  let pending = null;
  const ask = h("dialog", { class: "lg-modal", "aria-labelledby": "switch-title" }, [
    h("section", { class: "lg-modal-body lg-stack" }, [
      h("h2", { class: "lg-subtitle", id: "switch-title", text: "Switch surroundings?" }),
      lost,
    ]),
    h("div", { class: "lg-modal-actions" }, [
      h("button", { type: "button", class: "lg-btn", autofocus: true, onclick: () => ask.close(), text: "Cancel" }),
      h("button", { type: "button", class: "lg-btn lg-btn-primary", onclick: () => { const n = pending; pending = null; ask.close(); if (n) d({ type: "setEnvironment", name: n }); fill(); }, text: "Switch anyway" }),
    ]),
  ]);
  ask.addEventListener("close", () => { pending = null; fill(); });          // Cancel or Escape: the old choice stays
  document.body.append(ask);
  function switchTo(name) {
    const st = editor.stage().settings;
    if (name === st.environment) return;
    if (!switchLosesSettings(st.look, st.environment)) { d({ type: "setEnvironment", name }); fill(); return; }
    pending = name;
    lost.textContent = "The light and surroundings settings you changed here (sun, shadows, ground, foliage, grid and the rest) will be lost: the new surroundings start with their own. The stage itself doesn't change.";
    ask.showModal();
  }

  function fill() {
    const st = editor.stage().settings;
    const look = st.look;
    // The surroundings: a dropdown (your own surroundings have their own picker below).
    // With your own surroundings on, the list says so (they are picked under My surroundings).
    const own = !ENVIRONMENT_NAMES.includes(st.environment);
    const env = h("select", { class: "lg-select", id: "set-env", onchange: (e) => { if (e.target.value) switchTo(e.target.value); } }, [
      ...ENVIRONMENT_NAMES.map((name) => h("option", { value: name, text: ENVIRONMENT_LABELS[name] })),
      own ? h("option", { value: "", text: "My surroundings", disabled: true }) : null,
    ].filter(Boolean));
    env.value = own ? "" : st.environment;
    // Your own surroundings: pick one, make one from a plan, line up the plan, keep the building pieces.
    const myRows = [];
    if (mine && offersPlans(st.environment)) {          // not with Outdoor, Blueprint or Industrial
      // A view link's stage may be looked at in your surroundings, but changes none of them.
      const viewOnly = editor.readOnly;
      const curId = customId(st.environment);
      const pick = h("select", { class: "lg-select", id: "set-mine", onchange: (e) => { if (e.target.value) switchTo(e.target.value); else fill(); } }, [
        h("option", { value: "", text: mine.list().length ? "Choose…" : "None yet" }),
        ...mine.list().map((t) => h("option", { value: customEnv(t.id), text: t.name })),
      ]);
      pick.value = curId ? customEnv(curId) : "";
      myRows.push(h("div", { class: "settings-row" }, [h("label", { for: "set-mine", text: "My surroundings" }), pick]),
        viewOnly ? null : h("div", { class: "lg-row settings-actions" }, [h("button", { type: "button", class: "lg-btn", onclick: async () => {
          const id = await mine.newFromPlan();
          if (id) d({ type: "setEnvironment", name: customEnv(id) });
          fill();
        } }, ["New from a plan…"])]));
      const t = curId && mine.get(curId);
      if (curId && !t) myRows.push(h("p", { class: "lg-alert lg-alert-warn", text: viewOnly ? "These surroundings aren't saved in this browser (the stage came from another device)." : "These surroundings aren't saved in this browser (the stage came from another device). Make them again from the plan here." }));
      if (t && viewOnly) myRows.push(h("p", { class: "lg-muted hint-text", text: "Read-only view: your surroundings can't be changed here. Save a copy (in the left panel) to work on them." }));
      else if (t) {
        const onStage = editor.stage().objects.filter((o) => BUILDING_TYPES.includes(o.type)).length;
        const nameIn = h("input", { class: "lg-input", id: "set-mine-name", maxlength: "60", value: t.name, onchange: async (e) => { await mine.update(t.id, { name: e.target.value }); fill(); } });
        myRows.push(h("div", { class: "settings-row" }, [h("label", { for: "set-mine-name", text: "Name" }), nameIn]));
        if (t.plan) {
          const plan = (key, label, min, max, step, show) => {
            const id = `set-plan-${key}`;
            const out = h("output", { for: id, class: "lg-mono settings-value", text: show(t.plan[key]) });
            const input = h("input", { type: "range", class: "lg-slider", id, min, max, step, value: String(t.plan[key]),
              oninput: (e) => { out.textContent = show(Number(e.target.value)); },
              onchange: (e) => mine.update(t.id, { plan: { [key]: Number(e.target.value) } }) });
            return h("div", { class: "settings-row" }, [h("label", { for: id, text: label }), input, out]);
          };
          myRows.push(
            plan("x", "Plan across", -100, 100, 0.1, (v) => `${v.toFixed(1)} m`),
            plan("z", "Plan down range", -100, 150, 0.1, (v) => `${v.toFixed(1)} m`),
            plan("rotation", "Plan turn", -180, 180, 1, (v) => `${Math.round(v)}°`),
            plan("opacity", "Plan strength", 0.1, 1, 0.05, (v) => `${Math.round(v * 100)} %`),
            ...(t.drawing ? [plan("wallOpacity", "Walls, doors and windows", 0.1, 1, 0.05, (v) => `${Math.round(v * 100)} %`)] : []),
            h("div", { class: "lg-row settings-actions" }, [h("button", { type: "button", class: "lg-btn", disabled: !mine.hasImage(t.id),
              title: mine.hasImage(t.id) ? null : "The plan image isn't in this browser", onclick: async () => { await mine.editPlan(t.id); fill(); } }, [icon("ruler"), "Edit the plan: walls, doors, windows…"])]),
            t.drawing ? h("p", { class: "lg-muted hint-text", text: `Drawn on the plan: ${t.drawing.walls.length} walls, ${t.drawing.doors.length} doors, ${t.drawing.windows.length} windows.` }) : null,
            h("p", { class: "lg-muted hint-text", text: `Scale: 1 pixel = ${(t.plan.metresPerPixel * 100).toFixed(2)} cm.` }));
        }
        // Deleting asks once more on the same button (no pop-up).
        const del = h("button", { type: "button", class: "lg-btn lg-btn-danger", onclick: async () => {
          if (!del.dataset.sure) { del.dataset.sure = "1"; del.textContent = "Delete for good? Tap again"; return; }
          await mine.remove(t.id); d({ type: "setEnvironment", name: "technical" }); fill();
        } }, ["Delete these surroundings"]);
        myRows.push(
          h("p", { class: "lg-muted hint-text", text: `Building pieces: ${t.pieces.length} in these surroundings, ${onStage} on the stage. Place walls, pillars and more from the Buildings group in the props panel, then save them here.` }),
          h("div", { class: "lg-row settings-actions mine-actions" }, [
            h("button", { type: "button", class: "lg-btn lg-btn-primary", disabled: !onStage, onclick: async () => { await mine.savePieces(t.id); fill(); } }, [`Save ${onStage} piece${onStage === 1 ? "" : "s"} to these surroundings`]),
            h("button", { type: "button", class: "lg-btn", disabled: !t.pieces.length, onclick: async () => { await mine.editPieces(t.id); fill(); } }, ["Edit the pieces on the stage"]),
            del,
          ]));
      }
    }
    const rows = SLIDERS.map(([key, label, min, max, step, show]) => {
      const id = `set-${key}`;
      const off = (OUTDOOR_ONLY.has(key) && !outdoorRange(st.environment)) || (WEATHER_KEYS.has(key) && !hasWeather(st.environment));     // haze and clouds: the Outdoor range only
      const out = h("output", { for: id, class: "lg-mono settings-value", text: show(look[key]) });
      const input = h("input", { type: "range", class: "lg-slider", id, min, max, step, value: String(look[key]), disabled: off,
        title: off ? `${label} applies ${WEATHER_KEYS.has(key) ? "out of doors" : "to the Outdoor surroundings"}` : null,
        oninput: (e) => { const v = Number(e.target.value); out.textContent = show(v); d({ type: "setLook", patch: { [key]: v } }); } });
      if (key === "sunColor") input.classList.add("sun-color-slider");          // the track shows the colours
      return [key, h("div", { class: "settings-row" }, [h("label", { for: id, text: label }), input, out])];
    });
    const row = Object.fromEntries(rows);
    // Time of day: on, the clock moves the sun; off, its height, direction and colour are set by hand.
    const auto = look.sunAuto !== false;
    const clock = h("input", { type: "checkbox", class: "lg-toggle", id: "set-sun-auto", onchange: (e) => { d({ type: "setLook", patch: { sunAuto: e.target.checked } }); fill(); } });
    clock.checked = auto;
    const shadows = h("input", { type: "checkbox", class: "lg-toggle", id: "set-shadows", onchange: (e) => d({ type: "setLook", patch: { shadows: e.target.checked } }) });
    shadows.checked = look.shadows;
    // Kept per browser, not with the stage: a slow device turns them off once.
    const contactShadows = h("input", { type: "checkbox", class: "lg-toggle", id: "set-contact-shadows", onchange: (e) => onContactShadows(e.target.checked) });
    contactShadows.checked = getContactShadows();
    // The Outdoor range floor (the other surroundings have their own fixed floor).
    const groundSel = h("select", { class: "lg-select", id: "set-ground", onchange: (e) => d({ type: "setLook", patch: { ground: e.target.value } }) },
      GROUNDS.map((g) => h("option", { value: g.id, text: g.name })));
    groundSel.value = look.ground || "sand";
    // The Outdoor range's plants: trees, bushes and grass of one kind.
    const foliageSel = h("select", { class: "lg-select", id: "set-foliage", onchange: (e) => d({ type: "setLook", patch: { foliage: e.target.value } }) },
      FOLIAGE.map((f) => h("option", { value: f.id, text: f.name })));
    foliageSel.value = look.foliage || "mixed";
    // Weather: none, rain or snow (its amount shows once one is chosen).
    const weatherSel = h("select", { class: "lg-select", id: "set-weather", onchange: (e) => { d({ type: "setLook", patch: { weather: e.target.value } }); fill(); } },
      WEATHERS.map((w) => h("option", { value: w.id, text: w.name })));
    weatherSel.value = look.weather || "none";
    // Industrial: the roof (with its trusses and lamps) on or off, for flying the camera about.
    function roofRow(lk) {
      const on = h("input", { type: "checkbox", class: "lg-toggle", id: "set-roof", onchange: (e) => d({ type: "setLook", patch: { roof: e.target.checked } }) });
      on.checked = lk.roof !== false;
      return h("div", { class: "settings-row" }, [h("label", { for: "set-roof", text: "Show roof and baffles" }), on]);
    }
    // Outdoor and Industrial: a 1 m line grid on the ground or floor, on or off, and how see-through it is.
    function outdoorGridRows(lk, where = "ground") {
      const on = h("input", { type: "checkbox", class: "lg-toggle", id: "set-outdoorGrid", onchange: (e) => { d({ type: "setLook", patch: { outdoorGrid: e.target.checked } }); fill(); } });
      on.checked = lk.outdoorGrid === true;
      const op = lk.outdoorGridOpacity ?? 0.35;
      const out = h("output", { for: "set-outdoorGridOpacity", class: "lg-mono settings-value", text: `${Math.round(op * 100)} %` });
      const slider = h("input", { type: "range", class: "lg-slider", id: "set-outdoorGridOpacity", min: 0.05, max: 1, step: 0.05, value: String(op), disabled: !on.checked,
        oninput: (e) => { const v = Number(e.target.value); out.textContent = `${Math.round(v * 100)} %`; d({ type: "setLook", patch: { outdoorGridOpacity: v } }); } });
      return [h("div", { class: "settings-row" }, [h("label", { for: "set-outdoorGrid", text: `Grid on the ${where}` }), on]),
        h("div", { class: "settings-row" }, [h("label", { for: "set-outdoorGridOpacity", text: "Grid opacity" }), slider, out]),
        h("p", { class: "lg-muted hint-text", text: "1 m squares, a stronger line every 5 m." })];
    }
    // Blueprint and Technical: the ground's colour; Technical: its walls.
    const toneRows = [];
    if (st.environment === "blueprint" || st.environment === "technical") {
      const tone = groundTone(look, st.environment);
      const slider = (key, field, label, min, max, step, show, cls) => {
        const id = `set-${key}`;
        const out = h("output", { for: id, class: "lg-mono settings-value", text: show(tone[field]) });
        const input = h("input", { type: "range", class: `lg-slider${cls ? ` ${cls}` : ""}`, id, min, max, step, value: String(tone[field]),
          oninput: (e) => { const v = Number(e.target.value); out.textContent = show(v); d({ type: "setLook", patch: { [key]: v } }); } });
        return h("div", { class: "settings-row" }, [h("label", { for: id, text: label }), input, out]);
      };
      const name = st.environment === "blueprint" ? "Paper" : "Floor";
      toneRows.push(
        slider("groundHue", "hue", `${name} hue`, 0, 359, 1, (v) => `${Math.round(v)}°`, "hue-slider"),
        slider("groundIntensity", "intensity", `${name} intensity`, 0, 1, 0.02, (v) => `${Math.round(v * 100)} %`),
        slider("groundBrightness", "brightness", `${name} brightness`, 0.4, 1.6, 0.02, (v) => `${Math.round(v * 100)} %`));
      // The grid: its intensity, and its colour (swatches or your own).
      const grid = gridTone(look, st.environment);
      const gid = "set-gridIntensity";
      const gout = h("output", { for: gid, class: "lg-mono settings-value", text: grid.intensity ? `${Math.round(grid.intensity * 100)} %` : "Hidden" });
      const shown = look.gridShown !== false;
      const gon = h("input", { type: "checkbox", class: "lg-toggle", id: "set-gridShown", onchange: (e) => { d({ type: "setLook", patch: { gridShown: e.target.checked } }); fill(); } });
      gon.checked = shown;
      const gin = h("input", { type: "range", class: "lg-slider", id: gid, min: 0, max: 1, step: 0.02, value: String(grid.intensity), disabled: !shown,
        oninput: (e) => { const v = Number(e.target.value); gout.textContent = v ? `${Math.round(v * 100)} %` : "Hidden"; d({ type: "setLook", patch: { gridIntensity: v } }); } });
      const setColor = (hex) => { d({ type: "setLook", patch: { gridColor: hex } }); fill(); };
      const swatches = h("div", { class: "run-swatches", role: "radiogroup", "aria-label": "Grid colour" }, GRID_COLORS.map(([hex, label]) => {
        const b = h("button", { type: "button", class: "run-swatch", role: "radio", "aria-checked": String(grid.color === hex), "aria-label": label, title: label, disabled: !shown, onclick: () => setColor(hex) });
        b.style.setProperty("--swatch", hex);
        return b;
      }));
      const own = h("input", { type: "color", class: "run-color", id: "set-gridColor", value: grid.color, "aria-label": "Grid: your own colour", title: "Your own colour", disabled: !shown, onchange: (e) => setColor(e.target.value) });
      toneRows.push(
        h("div", { class: "settings-row" }, [h("label", { for: "set-gridShown", text: "Grid" }), gon]),
        h("div", { class: "settings-row" }, [h("label", { for: gid, text: "Grid intensity" }), gin, gout]),
        h("div", { class: "settings-row" }, [h("span", { class: "settings-label", text: "Grid colour" }), h("div", { class: "run-colors settings-wide" }, [swatches, own])]),
      );
      if (st.environment === "technical") {
        const walls = h("input", { type: "checkbox", class: "lg-toggle", id: "set-walls", onchange: (e) => d({ type: "setLook", patch: { walls: e.target.checked } }) });
        walls.checked = look.walls !== false;
        toneRows.push(h("div", { class: "settings-row" }, [h("label", { for: "set-walls", text: "Show walls" }), walls]),
          h("p", { class: "lg-muted hint-text", text: "The floor runs on to the horizon; without walls nothing stands round the bay." }));
      }
    }
    body.replaceChildren(...[
      h("div", { class: "settings-row" }, [h("label", { for: "set-env", text: "Surroundings" }), env]),
      outdoorRange(st.environment) ? h("div", { class: "settings-row" }, [h("label", { for: "set-ground", text: "Ground" }), groundSel]) : null,
      outdoorRange(st.environment) ? h("div", { class: "settings-row" }, [h("label", { for: "set-foliage", text: "Foliage" }), foliageSel]) : null,
      ...(outdoorRange(st.environment) ? outdoorGridRows(look) : []),
      ...(hasWeather(st.environment) ? [
        h("div", { class: "settings-row" }, [h("label", { for: "set-weather", text: "Weather" }), weatherSel]),
        look.weather && look.weather !== "none" ? row.weatherAmount : null,
        row.windStrength, row.wind,
        h("p", { class: "lg-muted hint-text", text: "Rain and snow fall while Play is on; the wind slants them and sways the plants. Rain wets the ground, snow covers it." }),
      ] : []),
      ...(st.environment === "industrial" ? [roofRow(look), ...outdoorGridRows(look, "floor")] : []),
      ...toneRows,
      ...myRows,
      h("div", { class: "settings-row" }, [h("label", { for: "set-sun-auto", text: "Time of day" }), clock]),
      ...(auto ? [row.hour] : SUN_KEYS.map((k) => row[k])),
      row.sun, row.ambient,
      h("div", { class: "settings-row" }, [h("label", { for: "set-shadows", text: "Shadows" }), shadows]),
      ...["softness", "shadowStrength", "haze", "exposure", "clouds", "cloudShadow", "cloudSpeed"].map((k) => row[k]),
      h("div", { class: "settings-row" }, [h("label", { for: "set-contact-shadows", text: "Contact shadows" }), contactShadows]),
      h("p", { class: "lg-muted hint-text", text: "Soft shading where props meet the ground. Turn it off if moving the view feels slow on this device." }),
      row.wear,
      h("p", { class: "lg-muted", text: "Saved with this stage and used for the printed 3D view. Changing these is not an undo step." }),
    ].filter(Boolean));
  }

  return {
    // Open, or close when it's open and in view; when it's open but its panel is folded, unfold it.
    open() {
      if (modal) { if (isOpen) return close(); fill(); show(true); panel.querySelector("input, button")?.focus(); return; }
      if (isOpen && !panel.closest(".lg-dock-folded") && !panel.classList.contains("lg-dock-inactive")) return close(); if (isOpen) return show(true); fill(); show(true); panel.querySelector("input, button")?.focus();
    },
    close,
    /** Shown by the dock (its tab clicked): fill it and count as open, without toggling. */
    ensureOpen() { if (isOpen) return; fill(); show(true); },
    get isOpen() { return isOpen; },
    /** Another stage was opened: fill the open panel again from it. */
    refresh() { if (isOpen) fill(); },
  };
}
