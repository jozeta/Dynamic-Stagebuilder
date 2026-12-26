// Paper target arrays: one prop is one to three cards in a layout, each a target or a no-shoot with
// optional painted hard cover. Pure data: no DOM, no Three.js.
import { TARGET_ARRAY_RULES } from "./scoring-rules.js";

// Card sizes per style: the octagonal Classic 45 × 57 cm (mini 30 × 37.5 cm) and the tall target
// with a head 46 × 76 cm (mini 31 × 51 cm).
export const PAPER_SIZES = Object.freeze({
  classic: Object.freeze({ ipsc: Object.freeze({ w: 0.45, h: 0.57 }), mini: Object.freeze({ w: 0.3, h: 0.375 }) }),
  head: Object.freeze({ ipsc: Object.freeze({ w: 0.46, h: 0.76 }), mini: Object.freeze({ w: 0.31, h: 0.51 }) }),
});
export const TARGET_STYLES = ["classic", "head"];

const isMini = (type) => type.endsWith("mini");
/** The card size { w, h } of a paper target, for its style. */
export function paperSize(obj) {
  const style = obj.params?.style === "head" ? "head" : "classic";
  return PAPER_SIZES[style][isMini(obj.type) ? "mini" : "ipsc"];
}

const STACK_GAP = 0.02;   // between stacked cards (m)

// A paper target prop is a LAYOUT (where its one to three cards are) and, for each card, a KIND: a
// target or a no-shoot, with or without painted hard cover. The layouts follow the IPSC Target Array
// Book (2015 and 2019 editions): a card may cover the lower part or a side of another, never its top
// (2.1); two one above the other (2.1, 35); a no-shoot in front of or behind two adjoining targets
// (2.3); two overlapping, or two with one between (2.4); nothing busier (2.5). Hard cover is painted
// on the lower part, a side or a lower diagonal of a target or a no-shoot (1.2).
//
// Each card: x and y in card widths/heights from the main card's bottom centre ("up": stacked on
// the card below), its layer: main (on the main stand's sticks), front (stapled on the cards behind
// it; front2 is stapled in front of a front card), fore (its own stand in front, toward the shooter) or back (its own stand behind), and the
// name of its place for the inspector. +x is the shooter's left. `swap`: the cards that change
// places in a mirrored stage; `mirror`: the mirrored layout (else itself).
const card = (name, x, y, layer = "main") => Object.freeze({ name, x, y, layer });
export const LAYOUTS = Object.freeze([
  { id: "single", name: "One card", cards: [card("Card", 0, 0)], defaults: ["target"] },
  { id: "side-by-side", name: "Two side by side", cards: [card("Left", 0.65, 0), card("Right", -0.65, 0)], defaults: ["target", "target"], swap: [0, 1] },
  { id: "stacked", name: "Two, one above the other", cards: [card("Lower", 0, 0), card("Upper", 0, "up")], defaults: ["target", "target"] },
  { id: "lower-front", name: "Two, the lower one in front over the lower half", cards: [card("Upper (behind)", 0, 0.5), card("Lower (in front)", 0, 0, "front")], defaults: ["target", "noshoot"] },
  { id: "side-left", name: "Two overlapping, the left one in front", cards: [card("Right (behind)", -0.25, 0), card("Left (in front)", 0.3, 0, "fore")], defaults: ["target", "noshoot"], mirror: "side-right" },
  { id: "side-right", name: "Two overlapping, the right one in front", cards: [card("Left (behind)", 0.25, 0), card("Right (in front)", -0.3, 0, "fore")], defaults: ["target", "noshoot"], mirror: "side-left" },
  { id: "three-side", name: "Three side by side", cards: [card("Left", 1.3, 0), card("Middle", 0, 0), card("Right", -1.3, 0)], defaults: ["target", "target", "target"], swap: [0, 2] },
  { id: "three-middle-front", name: "Three in a row, the middle one in front", cards: [card("Left", 0.6, 0), card("Middle (in front)", 0, 0.15, "fore"), card("Right", -0.6, 0)], defaults: ["target", "noshoot", "target"], swap: [0, 2] },
  { id: "three-middle-behind", name: "Three in a row, the middle one behind", cards: [card("Left (in front)", 0.62, 0), card("Middle (behind)", 0, 0.1, "back"), card("Right (in front)", -0.62, 0)], defaults: ["target", "noshoot", "target"], swap: [0, 2] },
  { id: "pyramid", name: "Two side by side, one above between them (behind)", cards: [card("Lower left", 0.52, 0), card("Lower right", -0.52, 0), card("Upper (behind)", 0, 0.6, "back")], defaults: ["target", "target", "noshoot"], swap: [0, 1] },
  // From stage photos: a lower card stapled in front over about two thirds of the one behind; the
  // same with a no-shoot between them showing just above the front card; and three stacked, each
  // lower card in front of the one above. The top of every card stays in view (2.1).
  { id: "lower-front-deep", name: "Two, the lower one in front over two thirds", cards: [card("Upper (behind)", 0, 0.33), card("Lower (in front)", 0, 0, "front")], defaults: ["target", "target"] },
  { id: "lower-front-ns-between", name: "Two with a no-shoot between, the lower one in front", cards: [card("Upper (behind)", 0, 0.36), card("No-shoot (between)", 0, 0.04, "front"), card("Lower (in front)", 0, 0, "front2")], defaults: ["target", "noshoot", "target"] },
  { id: "three-stacked", name: "Three stacked, each lower one in front", cards: [card("Top (behind)", 0, 0.5), card("Middle", 0, 0.22, "front"), card("Bottom (in front)", 0, 0, "front2")], defaults: ["target", "noshoot", "target"] },
].map((l) => Object.freeze({ ...l, cards: Object.freeze(l.cards), defaults: Object.freeze(l.defaults) })));
export const MAX_CARDS = 3;
export const CARD_PARAMS = Object.freeze(["card1", "card2", "card3"]);
// A card mounted upside down (turned half round in its own plane), one switch per card.
export const FLIP_PARAMS = Object.freeze(["flip1", "flip2", "flip3"]);
// How far each card is moved up (+) or down (−) from its place in the layout, in metres: the gap or
// overlap between cards; a single card moves on its sticks (the stand height stays).
export const RISE_PARAMS = Object.freeze(["rise1", "rise2", "rise3"]);
export const RISE_LIMIT = 0.5;
const riseOf = (p, i) => { const v = Number(p[RISE_PARAMS[i]]); return Number.isFinite(v) ? Math.max(-RISE_LIMIT, Math.min(RISE_LIMIT, v)) : 0; };

export const HARD_COVERS = Object.freeze([
  { id: "none", name: "None" },
  { id: "lower-1/4", name: "Lower ¼" },
  { id: "lower-1/3", name: "Lower ⅓" },
  { id: "lower-1/2", name: "Lower ½" },
  { id: "left-1/2", name: "Left ½" },
  { id: "right-1/2", name: "Right ½" },
  { id: "diagonal", name: "Lower diagonal" },
].map((c) => Object.freeze(c)));

// What a card can be: "target" or "noshoot", or either with a hard cover ("target:lower-1/2").
export const CARD_KINDS = Object.freeze(["target", "noshoot"].flatMap((kind) => HARD_COVERS.map((c) => Object.freeze({
  id: c.id === "none" ? kind : `${kind}:${c.id}`,
  name: `${kind === "target" ? "Target" : "No-shoot"}${c.id === "none" ? "" : `, hard cover ${c.name.charAt(0).toLowerCase()}${c.name.slice(1)}`}`,
}))));
const KIND_IDS = new Set(CARD_KINDS.map((k) => k.id));
/** { kind, cover } from a card kind id; an unknown one is a plain target. */
export function parseKind(id) {
  if (!KIND_IDS.has(id)) return { kind: "target", cover: "none" };
  const [kind, cover = "none"] = id.split(":");
  return { kind, cover };
}

// Layouts that turned out to be the same arrangement as another (cards in the same order).
export const LAYOUT_ALIASES = Object.freeze({ "between-two": "three-middle-behind", "two-overlap": "side-right" });
/** The layout of a paper target's params (an old name opens as its arrangement; an unknown one is one card). */
export const layoutOf = (params = {}) => LAYOUTS.find((l) => l.id === (LAYOUT_ALIASES[params.layout] ?? params.layout)) || LAYOUTS[0];

// The presentations stages were saved with before layouts: the same cards as a layout and kinds.
const OLD = {
  target: ["single", ["target"]], noshoot: ["single", ["noshoot"]],
  "ns-lower": ["lower-front", ["target", "noshoot"]], "ns-left": ["side-left", ["target", "noshoot"]], "ns-right": ["side-right", ["target", "noshoot"]],
  "ns-flank": ["three-middle-behind", ["noshoot", "target", "noshoot"]], "ns-behind": ["side-left", ["noshoot", "target"], 1],
  "two-overlap": ["side-right", ["target", "target"]], "two-ns-between": ["three-middle-front", ["target", "noshoot", "target"]],
  stacked: ["stacked", ["target", "target"]], "stacked-ns": ["stacked", ["noshoot", "target"]],
};
/** { layout, card1… } for an old presentation and hard cover (the cover was on its first card). */
export function fromPresentation(presentation, hardCover = "none") {
  const [layout, kinds, coverOn = 0] = OLD[presentation] || OLD.target;
  const cover = HARD_COVERS.some((c) => c.id === hardCover) && hardCover !== "none" ? hardCover : null;
  const out = { layout };
  kinds.forEach((k, i) => { out[CARD_PARAMS[i]] = cover && i === coverOn ? `${k}:${cover}` : k; });
  return out;
}
// Params as layout and cards: the old presentation turned into them when that's all there is.
const current = (params = {}) => (params.layout === undefined && params.presentation !== undefined ? { ...params, ...fromPresentation(params.presentation, params.hardCover) } : params);

/** The kinds of a paper target's cards, one per card of its layout (a missing one: the layout's usual). */
export function cardKinds(params = {}) {
  const p = current(params), l = layoutOf(p);
  return l.cards.map((_, i) => (KIND_IDS.has(p[CARD_PARAMS[i]]) ? p[CARD_PARAMS[i]] : l.defaults[i]));
}

/** The params a layout starts with: the layout, its usual cards, each the right way up. */
export function layoutDefaults(id) {
  const l = layoutOf({ layout: id });
  return Object.fromEntries([["layout", l.id], ...l.defaults.map((k, i) => [CARD_PARAMS[i], k]), ...FLIP_PARAMS.map((k) => [k, false]), ...RISE_PARAMS.map((k) => [k, 0])]);
}

const MIRROR_COVER = { "left-1/2": "right-1/2", "right-1/2": "left-1/2" };
/** A paper target's params mirrored left to right: the layout, which card is where, and side covers. */
export function mirrorPaper(params) {
  const p = current(params), l = layoutOf(p);
  const kinds = cardKinds(p).map((id) => { const { kind, cover } = parseKind(id); return MIRROR_COVER[cover] ? `${kind}:${MIRROR_COVER[cover]}` : id; });
  const flips = FLIP_PARAMS.map((k) => p[k] === true);
  const rises = RISE_PARAMS.map((_, i) => riseOf(p, i));
  if (l.swap) { const [a, b] = l.swap; [kinds[a], kinds[b]] = [kinds[b], kinds[a]]; [flips[a], flips[b]] = [flips[b], flips[a]]; [rises[a], rises[b]] = [rises[b], rises[a]]; }
  const out = { ...p, layout: l.mirror || l.id };
  delete out.presentation; delete out.hardCover;
  kinds.forEach((k, i) => { out[CARD_PARAMS[i]] = k; });
  FLIP_PARAMS.forEach((k, i) => { if (k in p || flips[i]) out[k] = flips[i]; });
  RISE_PARAMS.forEach((k, i) => { if (k in p || rises[i]) out[k] = rises[i]; });
  return out;
}

/**
 * The cards of a paper target prop in metres: { kind, x, y, layer, cover, flip }, x across the card face
 * (+x the shooter's left, as in the world), y the card's bottom above the stand height (the
 * lowest card is at 0).
 */
export function arrayCards(obj, { heights = true } = {}) {
  const { w, h } = paperSize(obj);
  const p = current(obj.params), kinds = cardKinds(p);
  const raw = layoutOf(p).cards.map((c, i) => ({ ...parseKind(kinds[i]), x: c.x * w, y: c.y === "up" ? h + STACK_GAP : c.y * h, layer: c.layer, flip: p[FLIP_PARAMS[i]] === true }));
  const low = Math.min(...raw.map((c) => c.y));
  // The layout puts its lowest card at 0; each card's own height is added after, so a single card's
  // moves too, but never below the ground (the card then rests on it).
  const mount = Number(p.mountHeight), floor = Number.isFinite(mount) ? -mount : -Infinity;
  return raw.map((c, i) => ({ kind: c.kind, x: c.x, y: Math.max(floor, c.y - low + (heights ? riseOf(p, i) : 0)), layer: c.layer, cover: c.cover, flip: c.flip }));
}

/** How many scoring targets and no-shoots the prop is. */
export function arrayCounts(obj) {
  if (obj.type === "mover") return { paper: Math.max(1, Math.min(4, Math.round(obj.params?.targets ?? 1))), noshoot: 0 };   // cards on one carrier
  const kinds = cardKinds(obj.params).map((k) => parseKind(k).kind);
  return { paper: kinds.filter((k) => k === "target").length, noshoot: kinds.filter((k) => k === "noshoot").length };
}

// How far a card's own stand stands in front of (fore) or behind (back) the main stand: more than a
// stand's depth (26 cm), so the stands never touch.
export const STAND_SPACING = 0.32;
const LAYER_DEPTH = { fore: -STAND_SPACING, main: 0, back: STAND_SPACING };
/** How far in z (− toward the shooter) a layer's stand stands from the main one; stapled cards sit on the main one. */
export const layerZ = (layer) => LAYER_DEPTH[layer] ?? 0;

/**
 * Where the stands go: one under each card (or column of stacked cards) on its own sticks, centred
 * under it: [{ x, z, layer }] in metres, before the array is centred on the prop.
 */
export function arrayStands(obj) {
  const seen = new Map();
  for (const c of arrayCards(obj)) if (c.layer !== "front" && c.layer !== "front2") seen.set(`${c.x}|${c.layer}`, { x: c.x, z: layerZ(c.layer), layer: c.layer });
  return [...seen.values()];
}

/**
 * The array's extent in metres: { minX, maxX } across the cards and stands (standWidth wide), and
 * top, the highest card edge above the stand height.
 */
export function arrayExtent(obj, standWidth = 0, standDepth = 0) {
  const { w, h } = paperSize(obj);
  const cards = arrayCards(obj), stands = arrayStands(obj);
  const xs = [...cards.flatMap((c) => [c.x - w / 2, c.x + w / 2]), ...stands.flatMap((s) => [s.x - standWidth / 2, s.x + standWidth / 2])];
  const zs = stands.flatMap((s) => [s.z - standDepth / 2, s.z + standDepth / 2]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), top: Math.max(...cards.map((c) => c.y + h)) };
}

/**
 * The stand height that keeps the array's top within the IPSC limit: the current one when it fits,
 * else lowered (in 5 cm steps, not below 10 cm).
 */
export function fitStand(obj, rules = TARGET_ARRAY_RULES) {
  const max = rules.maxTop[isMini(obj.type) ? "mini" : "ipsc"];
  const mount = obj.params?.mountHeight ?? 0;
  const top = arrayExtent(obj).top;
  if (mount + top <= max + 1e-9) return mount;
  return Math.max(0.1, Math.floor(((max - top) / 0.05) + 1e-9) * 0.05);
}

/** Rule problems with the array, as sentences citing the rule (empty when fine). */
export function arrayIssues(obj, rules = TARGET_ARRAY_RULES) {
  const mini = isMini(obj.type);
  const max = rules.maxTop[mini ? "mini" : "ipsc"];
  const top = (obj.params?.mountHeight ?? 0) + arrayExtent(obj).top;
  const out = [];
  if (top > max + 1e-9) out.push(`The top is at ${top.toFixed(2)} m: ${mini ? "mini targets" : "IPSC targets"} must not be higher than ${max} m (${rules.edition}, ${rules.heightRule}).`);
  return [...out, ...stapleIssues(obj, rules)];
}

// Cards moved by their own heights, checked against the layout as drawn (heights 0), so a stock
// layout never warns: a stapled card (front on a main card, front2 on a front one) must still reach
// a card behind it; the cards in front of another (stapled or on their own stands) must leave that
// card's top in view (more than a third of its top edge newly covered counts as hidden; a corner
// overlap like the layout's own doesn't); two cards on the same sticks must not run into each other.
const DEPTH_ORDER = { back: 0, main: 1, front: 2, front2: 3, fore: 4 };       // toward the shooter
const STAPLED_ON = { front: "main", front2: "front" };
const MIN_TOP_SHOWN = 0.02;            // m of the card behind left showing above a card in front
const HIDDEN_SHARE = 1 / 3;            // of a card's top edge covered by the cards in front: its top is hidden
function stapleIssues(obj, rules) {
  const { w, h } = paperSize(obj);
  const lt = layoutOf(current(obj.params));
  const base = arrayCards(obj, { heights: false });
  const cards = arrayCards(obj).map((c, i) => ({ ...c, i, name: lt.cards[i].name, order: DEPTH_ORDER[c.layer] ?? 1 }));
  const across = (a, b) => Math.abs(a.x - b.x) < w - 1e-9;
  const overlapUp = (a, b) => a.y < b.y + h - 1e-9 && a.y + h > b.y + 1e-9;
  const out = [];
  for (const c of cards) {
    const on = STAPLED_ON[c.layer];
    const behind = on ? cards.filter((b) => b.layer === on && across(b, c)) : [];
    if (behind.length && !behind.some((b) => overlapUp(c, b))) {
      out.push(`${c.name} no longer reaches the card behind it, so it can't be stapled on: move it back toward it.`);
    }
    for (const b of cards) {
      if (b === c || !across(b, c)) continue;
      if (b.layer === c.layer && b.i > c.i && overlapUp(c, b) && !overlapUp(base[c.i], base[b.i])) {
        out.push(`${c.name} and ${b.name.toLowerCase()} overlap on the same sticks: move them apart.`);
      }
    }
  }
  // The top edge of each card: how much of it the cards in front cover, now and in the stock layout.
  const covered = (set, b) => {
    const by = set.filter((c) => c.order > b.order && Math.abs(c.x - b.x) < w - 1e-9 && c.y < b.y + h - 1e-9 && c.y + h > b.y + h - MIN_TOP_SHOWN + 1e-9);
    const spans = by.map((c) => [Math.max(c.x, b.x) - w / 2, Math.min(c.x, b.x) + w / 2]).sort((p, q) => p[0] - q[0]);
    let len = 0, end = -Infinity;
    for (const [a, z] of spans) { if (z > end) { len += z - Math.max(a, end); end = z; } }
    return { len, by };
  };
  const baseSet = base.map((c, i) => ({ ...c, order: cards[i].order }));
  for (const b of cards) {
    const now = covered(cards, b), was = covered(baseSet, baseSet[b.i]);
    if (now.len > w * HIDDEN_SHARE + 1e-9 && was.len <= w * HIDDEN_SHARE + 1e-9) {
      const names = now.by.map((c) => c.name);
      out.push(`${names.join(" and ")} ${names.length > 1 ? "hide" : "hides"} the top of ${b.name.toLowerCase()}: the top of every card must stay in view (${rules.edition}, ${rules.topRule}).`);
    }
  }
  return out;
}
