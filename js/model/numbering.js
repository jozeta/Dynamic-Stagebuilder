// Target labels: T1… for paper targets, P1… for steel, NS1… for no-shoots, in placement order. A
// paper array with two scoring targets takes two numbers and shows them as a range ("T2–3").
// New targets get the next free number; deleting one closes its gap (closeGaps); hand-set labels are kept.
import { getProp } from "./props.js";
import { arrayCounts } from "./arrays.js";

// Shooting positions are plain numbers (1, 2, 3…): an empty prefix.
const PREFIX = { paper: "T", steel: "P", noshoot: "NS", position: "" };
const MAX_LABEL = 12;

/** The label prefix for an object (or a prop type): a paper array that is only no-shoots is NS. */
export function labelPrefix(objOrType) {
  const o = typeof objOrType === "string" ? { type: objOrType, params: {} } : objOrType;
  const kind = getProp(o.type).scoring;
  if (kind === "paper" && arrayCounts(o).paper === 0) return PREFIX.noshoot;
  return PREFIX[kind] ?? null;
}

// How many numbers an object takes, and its label for a first number.
const span = (o, p) => (p === PREFIX.paper ? Math.max(1, arrayCounts(o).paper) : 1);
const labelFor = (p, n, k) => (k > 1 ? `${p}${n}–${n + k - 1}` : `${p}${n}`);

// The numbers a label uses ("T2–3" → [2, 3]); [] when it isn't an automatic-style label. Labels
// can be typed by hand or come from a file, so a range only counts when it is as short as an array
// can be (otherwise just its first number), which keeps renumbering quick.
const MAX_SPAN = 4;
function numbersOf(label, prefix) {
  const m = typeof label === "string" && label.match(/^([A-Z]*)(\d+)(?:–(\d+))?$/);
  if (!m || m[1] !== prefix) return [];
  const a = Number(m[2]), b = m[3] === undefined ? a : Number(m[3]);
  if (!(b >= a && b - a < MAX_SPAN)) return [a];
  return [...Array(b - a + 1)].map((_, i) => a + i);
}
// The last number a label uses ("T2–3" → 3), or null.
function numberOf(label, prefix) {
  const ns = numbersOf(label, prefix);
  return ns.length ? ns[ns.length - 1] : null;
}

export function assignLabels(stage) {
  const highest = {};
  for (const o of stage.objects) {
    const p = labelPrefix(o);
    const n = p !== null && numberOf(o.label, p);
    if (n) highest[p] = Math.max(highest[p] || 0, n);
  }
  let changed = false;
  const objects = stage.objects.map((o) => {
    const p = labelPrefix(o);
    if (p === null || o.label !== null) return o;
    changed = true;
    const k = span(o, p), n = (highest[p] || 0) + 1;
    highest[p] = n + k - 1;
    return { ...o, label: labelFor(p, n, k), labelManual: false };
  });
  return changed ? { ...stage, objects } : stage;
}

export function renumber(stage) {
  const taken = {};
  for (const o of stage.objects) {
    const p = labelPrefix(o);
    if (p !== null && o.labelManual) for (const n of numbersOf(o.label, p)) (taken[p] ||= new Set()).add(n);
  }
  const next = {};
  const objects = stage.objects.map((o) => {
    const p = labelPrefix(o);
    if (p === null || o.labelManual) return o;
    const k = span(o, p);
    let n = (next[p] || 0) + 1;
    while ([...Array(k)].some((_, i) => taken[p]?.has(n + i))) n++;
    next[p] = n + k - 1;
    return { ...o, label: labelFor(p, n, k) };
  });
  return { ...stage, objects };
}

export function setLabel(stage, id, text) {
  const label = String(text ?? "").trim().slice(0, MAX_LABEL);
  const objects = stage.objects.map((o) => o.id !== id ? o
    : label ? { ...o, label, labelManual: true } : { ...o, label: null, labelManual: false });
  return assignLabels({ ...stage, objects });
}

export function duplicateLabels(stage) {
  const seen = new Set();
  const dups = new Set();
  for (const o of stage.objects) {
    if (o.label === null) continue;
    if (seen.has(o.label)) dups.add(o.label);
    seen.add(o.label);
  }
  return [...dups];
}

/**
 * After `removed` props were taken off the stage: close the gaps they leave. In each series (T, P,
 * NS, shooting positions) numbers below a removed one stay, numbers above move down by how many were
 * removed below them (a two-target array removes two). Labels typed by hand are kept as they are.
 */
export function closeGaps(stage, removed) {
  const gone = {};
  for (const o of removed) {
    const p = labelPrefix(o);
    if (p !== null) for (const n of numbersOf(o.label, p)) (gone[p] ||= []).push(n);
  }
  if (!Object.keys(gone).length) return stage;
  let changed = false;
  const objects = stage.objects.map((o) => {
    const p = labelPrefix(o);
    if (p === null || o.labelManual || !gone[p]) return o;
    const ns = numbersOf(o.label, p);
    if (!ns.length) return o;
    const shift = gone[p].filter((n) => n < ns[0]).length;
    if (!shift) return o;
    changed = true;
    return { ...o, label: labelFor(p, ns[0] - shift, ns.length) };
  });
  return changed ? { ...stage, objects } : stage;
}

/**
 * After a prop's number of scoring targets changed (a new card layout, a mover's target count):
 * renumber it where it is. `before` is the prop as it was. In the same series it keeps its first
 * number and the numbers after it move up or down to make room or close the gap ("T1, T2" with T1
 * made two targets: "T1–2, T3"). A prop that changes series (all no-shoots: T → NS) leaves a closed
 * gap behind and takes the next free number in its new one. Labels typed by hand are kept.
 */
export function relabelInPlace(stage, id, before) {
  const o = stage.objects.find((x) => x.id === id);
  if (!o || o.labelManual) return stage;
  const p0 = labelPrefix(before), ns0 = p0 === null ? [] : numbersOf(before.label, p0);
  // A label typed by hand in the series holds its number: moving the others around it could give
  // two props the same one, so the prop just takes the next free numbers (as before).
  if (stage.objects.some((x) => x.labelManual && x.id !== id && (labelPrefix(x) === p0 || labelPrefix(x) === labelPrefix(o)))) {
    return assignLabels({ ...stage, objects: stage.objects.map((x) => (x.id === id ? { ...x, label: null, labelManual: false } : x)) });
  }
  // Take it out of its old series (the numbers above move down)…
  let s = closeGaps({ ...stage, objects: stage.objects.map((x) => (x.id === id ? { ...x, label: null, labelManual: false } : x)) }, [before]);
  const p1 = labelPrefix(o);
  if (p1 === null || p1 !== p0 || !ns0.length) return assignLabels(s);
  // …and back in at its first number, the numbers from there on moving up to make room.
  const n = ns0[0], k = span(o, p1);
  s = { ...s, objects: s.objects.map((x) => {
    if (x.id === id) return { ...x, label: labelFor(p1, n, k), labelManual: false };
    if (x.labelManual || labelPrefix(x) !== p1) return x;
    const ns = numbersOf(x.label, p1);
    return ns.length && ns[0] >= n ? { ...x, label: labelFor(p1, ns[0] + k, ns.length) } : x;
  }) };
  return assignLabels(s);
}
