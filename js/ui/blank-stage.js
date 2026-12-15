// No stage open (Close stage / Close match): an empty, unsaved stage on screen. Nothing on it is
// saved by itself; the first thing built on it asks for a name and makes it a project (Cancel
// clears it again). No DOM: the name prompt, closing and saving come in as functions.
export function createBlankStage({ getStage, askName, rename, close, keep, markSaved }) {
  let on = false, blank = null, claiming = false;
  return {
    /** True while no stage is open (the grey cover is shown). */
    get on() { return on; },
    /** True while nothing may be autosaved: no stage open, or one being named (Name this stage). */
    get holdsSaves() { return on || claiming; },
    /** The empty screen is up; `stage` is the blank stage on it (null until it is loaded). */
    start(stage = null) { on = true; blank = stage; },
    /** A stage (a project, a view link) is open again. */
    leave() { on = false; },
    /** Something changed on the empty screen: if it built something, ask for a name and keep it. */
    async claim() {
      if (claiming || getStage() === blank) return;
      // Only building something (a prop, a line, the start) makes it a stage; settings, light or the
      // camera changing on the empty screen don't.
      const st = getStage();
      if (!st.objects.length && !st.lines.length && !st.start) { blank = st; markSaved(st); return; }
      // Until it is kept, `claiming` stays on: the rename below changes the stage, and that change
      // must neither ask again nor be autosaved on its own.
      claiming = true;
      try {
        const name = await askName();
        if (!name) { await close(); return; }        // not kept: back to an empty screen
        on = false;                                  // before the rename: a stage is open now
        rename(name);
        await keep(getStage());
      } finally {
        claiming = false;
      }
    },
  };
}
