// Your own surroundings as Settings uses them: the templates in this browser (ui/surroundings.js,
// set once the store is open) and the building pieces moving between a template and the stage.
// While a read-only view link is on screen (viewing()), nothing here changes a template: the
// viewed stage is never saved, so its pieces must not leave or join one either. No DOM.
import { takeBuildingPieces } from "../model/surroundings.js";

export function createMineApi({ getMine, editor, viewing = () => false, onPlanChanged = () => {} }) {
  const mine = () => getMine();
  // A change to a template: only with a stage of your own open.
  const may = () => Boolean(mine()) && !viewing();
  return {
    list: () => mine()?.list() ?? [],
    get: (id) => mine()?.get(id) ?? null,
    hasImage: (id) => mine()?.hasImage(id) ?? false,
    newFromPlan: async () => (may() ? mine().newFromPlan() : null),
    editPlan: async (id) => {                       // rebuild the drawn walls
      if (!may()) return false;
      const ok = await mine().editPlan(id);
      if (ok) onPlanChanged();
      return ok;
    },
    update: async (id, patch) => { if (may()) return mine().update(id, patch); },
    remove: async (id) => { if (may()) return mine().remove(id); },
    // Save: the building pieces leave the stage (one undo step) and join the template.
    async savePieces(id) {
      const t = may() ? mine().get(id) : null;
      if (!t) return;
      const { pieces } = takeBuildingPieces(editor.stage());
      await mine().update(id, { pieces: [...t.pieces, ...pieces] });
      editor.dispatch({ type: "takeBuilding" });
    },
    // Edit: the template's pieces come back onto the stage as ordinary props.
    async editPieces(id) {
      const t = may() ? mine().get(id) : null;
      if (!t) return;
      editor.dispatch({ type: "putBackBuilding", pieces: t.pieces });
      await mine().update(id, { pieces: [] });
    },
  };
}
