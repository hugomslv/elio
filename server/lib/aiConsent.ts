// Écriture de l'accord pour l'IA du tableau de bord web (ELIO-32), dans profiles.settings.

import { consentPatch } from "./aiConsent-core";
import { db, unwrap, type Profile } from "./db";
import { DEFAULT_SETTINGS } from "./planner";

/** Donne ou retire l'accord. Même fusion atomique que les réglages (settings || patch, migration 011) : rien d'autre n'est écrasé. */
export async function saveWebConsent(userId: string, given: boolean, now = Date.now()): Promise<Profile> {
  const { data, error } = await db().rpc("merge_profile_settings", {
    p_owner: userId,
    p_patch: consentPatch(given, now),
    p_defaults: DEFAULT_SETTINGS,
  });
  return unwrap<Profile>({ data: data as Profile | null, error });
}
