import { HttpError, route } from "@/lib/api";
import { idAfter } from "@/lib/mail-views";
import { placeTask } from "@/lib/toPlace";

/** « Trouve-moi un créneau » : relance le planificateur pour une tâche de la liste « À placer » (ELIO-41). */
export const POST = route(async (ctx, req) => {
  const id = idAfter(req, "tasks");
  const result = id ? await placeTask(ctx, id) : null;
  if (!result) throw new HttpError(404, "tâche introuvable ou déjà placée");
  return result;
});
