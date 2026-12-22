import { HttpError, route } from "@/lib/api";
import { SyncBody, syncDevice } from "@/lib/deviceSync";

/** Synchronise l'agenda et les rappels de l'iPhone (ELIO-51). Appelé par l'app à chaque ouverture. */
export const POST = route(async (ctx, req) => {
  const parsed = SyncBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Synchronisation illisible. Mets Elio à jour et réessaie.");
  return syncDevice(ctx, parsed.data);
});
