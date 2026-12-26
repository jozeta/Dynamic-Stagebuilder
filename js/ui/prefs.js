// Per-browser preferences: which props the library hides (Settings → Props) and the camera view. A convenience: if
// storage is unavailable, everything is shown.
import { cleanHidden } from "../model/visibility.js";
import { cleanCameraView } from "../model/camera-view.js";
import { walkSpeed } from "../model/route.js";
import { cleanRunLook } from "../model/run-look.js";
import { cleanShapeList } from "../model/bay.js";
import { cleanClub } from "../model/club.js";

const KEY = "dsb:hidden-props";
export function loadHidden() { try { return cleanHidden(JSON.parse(localStorage.getItem(KEY) || "null")); } catch { return cleanHidden(null); } }
export function saveHidden(hidden) { try { localStorage.setItem(KEY, JSON.stringify(cleanHidden(hidden))); } catch { /* private mode */ } }

// The camera view per project, so a reload opens where you left off.
const viewKey = (id) => `dsb:view:${id}`;
export function loadView(id) { try { return cleanCameraView(JSON.parse(localStorage.getItem(viewKey(id)) || "null")); } catch { return null; } }
export function saveView(id, v) { try { const c = cleanCameraView(v); if (c && id) localStorage.setItem(viewKey(id), JSON.stringify(c)); } catch { /* private mode */ } }

// How fast Shooter's eye walks between positions (Settings → View).
const SPEED = "dsb:walk-speed";
export function loadWalkSpeed() { try { return walkSpeed(localStorage.getItem(SPEED)).id; } catch { return walkSpeed().id; } }
export function saveWalkSpeed(id) { try { localStorage.setItem(SPEED, walkSpeed(id).id); } catch { /* private mode */ } }

// How the shooter's run is drawn: shown, colour, see-through (Settings → View).
const RUN = "dsb:run-look";
export function loadRunLook() { try { return cleanRunLook(JSON.parse(localStorage.getItem(RUN) || "null")); } catch { return cleanRunLook(null); } }
export function saveRunLook(v) { const c = cleanRunLook(v); try { localStorage.setItem(RUN, JSON.stringify(c)); } catch { /* private mode */ } return c; }

// My shapes: drawn bay shapes saved in this browser (offered in the Bay shape list).
const SHAPES = "dsb:bay-shapes";
export function loadShapes() { try { return cleanShapeList(JSON.parse(localStorage.getItem(SHAPES) || "[]")); } catch { return []; } }
/** Save the list; false when the browser's storage is full or unavailable. */
export function saveShapes(list) { try { localStorage.setItem(SHAPES, JSON.stringify(cleanShapeList(list))); return true; } catch { return false; } }

// The club's name and logo on every printed brief (the briefing window).
const CLUB = "dsb:club";
export function loadClub() { try { return cleanClub(JSON.parse(localStorage.getItem(CLUB) || "null")); } catch { return cleanClub(null); } }
/** Save it; false when the browser's storage is full or unavailable. */
export function saveClub(v) { try { localStorage.setItem(CLUB, JSON.stringify(cleanClub(v))); return true; } catch { return false; } }

// Top view's measurements (the checkbox beside the Top button): shown unless hidden.
const TOP_MEASURES = "dsb:top-measures";
export function loadTopMeasures() { try { return localStorage.getItem(TOP_MEASURES) !== "false"; } catch { return true; } }
export function saveTopMeasures(on) { try { localStorage.setItem(TOP_MEASURES, String(on === true)); } catch { /* private mode */ } }
// Contact shadows (Settings → Environment): on unless this browser turned them off (a slow device).
const CONTACT_SHADOWS = "dsb:contact-shadows";
export function loadContactShadows() { try { return localStorage.getItem(CONTACT_SHADOWS) !== "false"; } catch { return true; } }
export function saveContactShadows(on) { try { localStorage.setItem(CONTACT_SHADOWS, String(on === true)); } catch { /* private mode */ } }
