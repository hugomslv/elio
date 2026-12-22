import { HttpError, route } from "@/lib/api";
import { BirthdaysBody, importBirthdays } from "@/lib/deviceSync";

/** Ajoute les anniversaires des Contacts de l'iPhone aux fiches (ELIO-51) : le nom et la date, rien d'autre. */
export const POST = route(async (ctx, req) => {
  const parsed = BirthdaysBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Anniversaires illisibles. Mets Elio à jour et réessaie.");
  return importBirthdays(ctx, parsed.data.people);
});
