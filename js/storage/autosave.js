// Autosave: writes the current stage a moment after the last change, never re-saves a stage that
// is already stored, and can be cancelled (before deleting a project, so a pending save can't bring
// it back).
import { projectRecord } from "./projects.js";

// skip(): true while nothing may be written (a read-only view link is on screen).
export function createAutosave({ store, getStage, delay = 600, now = () => Date.now(), onStatus = () => {}, skip = () => false }) {
  let saved = null;
  let timer = 0;
  let exportedAt = null;

  async function flush() {
    clearTimeout(timer);
    timer = 0;
    const stage = getStage();
    if (stage === saved || skip()) return;
    try {
      await store.put(projectRecord(stage, { now: now(), exportedAt }));
      saved = stage;
      onStatus("saved");
    } catch (err) {
      onStatus("error", err);
    }
  }

  return {
    flush,
    schedule() {
      if (getStage() === saved || skip()) return;
      onStatus("saving");
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    cancel() { clearTimeout(timer); timer = 0; },
    /** The stage on screen is already stored as it is (just opened, or just exported). */
    markSaved(stage, exported = exportedAt) { saved = stage; exportedAt = exported; },
    get exportedAt() { return exportedAt; },
  };
}

/**
 * The save alert's text and tone for an autosave outcome ("saved" or "error"). memory: the store
 * only keeps things in memory; blocked: because another tab of the app holds the database open.
 */
export function saveStatusText(kind, { memory = false, blocked = false } = {}) {
  if (kind === "saved" && memory && blocked) return { text: "Not saved: close the app's other tabs, then reload", tone: "lg-warn" };
  if (kind === "saved") return memory ? { text: "Not saved: this browser blocks storage", tone: "lg-warn" } : { text: "Saved", tone: "lg-ok" };
  return { text: "Not saved: storage error", tone: "lg-bad" };
}
