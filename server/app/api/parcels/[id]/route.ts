import { HttpError, route } from "@/lib/api";
import { markParcelReceived } from "@/lib/mail";
import { idAfter } from "@/lib/mail-views";

/** `{ "received": true }` : le colis est arrivé, il sort de la liste. */
export const PATCH = route(async (ctx, req) => {
  const id = idAfter(req, "parcels");
  const body = (await req.json().catch(() => null)) as { received?: unknown } | null;
  if (body?.received !== true) throw new HttpError(400, "Corps attendu : { \"received\": true }");
  if (!id || !(await markParcelReceived(ctx, id))) throw new HttpError(404, "colis introuvable");
  return { ok: true };
});
