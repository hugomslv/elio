import { HttpError, route } from "@/lib/api";
import { idAfter } from "@/lib/mail-views";
import { deleteUnplaced } from "@/lib/toPlace";

/** Supprime une tâche de la liste « À placer » (ELIO-41). */
export const DELETE = route(async (ctx, req) => {
  const id = idAfter(req, "tasks");
  if (!id || !(await deleteUnplaced(ctx, id))) throw new HttpError(404, "tâche introuvable ou déjà placée");
  return { ok: true };
});
