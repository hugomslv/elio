import { HttpError, route } from "@/lib/api";
import { uuidSegments } from "@/lib/peopleMedia-core";
import { deleteLink } from "@/lib/peopleMedia";

export const DELETE = route(async (ctx, req) => {
  const [personId, linkId] = uuidSegments(req);
  if (!personId || !linkId || !(await deleteLink(ctx, personId, linkId))) throw new HttpError(404, "lien introuvable");
  return { ok: true };
});
