// Écriture du profil (PATCH /api/profile) : réglages fusionnés en base de façon atomique (ELIO-15).

import { HttpError } from "./api";
import { db, unwrap, type Profile } from "./db";
import { DEFAULT_SETTINGS } from "./planner";
import type { ProfilePatch } from "./profile";

/** Champs simples du profil : le dernier écrit gagne, sans risque de perdre un autre changement. */
export type ProfileFields = Partial<Pick<Profile, "first_name" | "hyperplanning_url" | "onboarded_at">>;

/**
 * Fusionne `patch` dans les réglages enregistrés, en une seule requête SQL (settings || patch).
 * Deux appareils qui changent chacun un réglage ne s'écrasent plus. La base refuse (23514)
 * une journée qui finirait avant de commencer une fois les deux changements combinés.
 */
export async function mergeSettingsInDb(userId: string, patch: NonNullable<ProfilePatch["settings"]>): Promise<Profile> {
  const { data, error } = await db().rpc("merge_profile_settings", {
    p_owner: userId,
    p_patch: patch,
    p_defaults: DEFAULT_SETTINGS,
  });
  if (error?.code === "23514") throw new HttpError(400, error.message);
  return unwrap<Profile>({ data: data as Profile | null, error });
}

/** Enregistre les champs simples puis les réglages ; renvoie le profil à jour. */
export async function saveProfile(
  userId: string,
  current: Profile,
  fields: ProfileFields,
  settings: ProfilePatch["settings"],
): Promise<Profile> {
  let saved = current;
  // Les réglages d'abord : c'est la seule écriture que la base peut refuser (journée incohérente).
  if (settings && Object.keys(settings).length) saved = await mergeSettingsInDb(userId, settings);
  if (Object.keys(fields).length) {
    saved = unwrap<Profile>(await db().from("profiles").update(fields).eq("user_id", userId).select().single());
  }
  return saved;
}
