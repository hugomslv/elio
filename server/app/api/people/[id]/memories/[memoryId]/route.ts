import { HttpError, route } from "@/lib/api";
import { uuidSegments } from "@/lib/peopleMedia-core";
import { deleteMemory } from "@/lib/peopleMedia";

/** Supprime le souvenir et ses photos (objets Storage compris). */
export const DELETE = route(async (ctx, req) => {
  const [personId, memoryId] = uuidSegments(req);
  if (!personId || !memoryId || !(await deleteMemory(ctx, personId, memoryId))) throw new HttpError(404, "souvenir introuvable");
  return { ok: true };
});
