import { HttpError, route } from "@/lib/api";
import { idAfter } from "@/lib/mail-views";
import { deletePlanned } from "@/lib/plannedMessages";

export const DELETE = route(async (ctx, req) => {
  const id = idAfter(req, "planned-messages");
  if (!id || !(await deletePlanned(ctx, id))) throw new HttpError(404, "message introuvable");
  return { ok: true };
});
