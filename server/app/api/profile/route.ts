import { HttpError, route } from "@/lib/api";
import { db } from "@/lib/db";
import { checkIcalUrl } from "@/lib/hyperplanning";
import { syncSchoolFeed } from "@/lib/icalFeeds";
import { checkSettings, firstIssue, mergeSettings, ProfilePatch, profileView } from "@/lib/profile";
import { saveProfile, type ProfileFields } from "@/lib/profileStore";

async function email(userId: string): Promise<string | null> {
  const { data } = await db().auth.admin.getUserById(userId);
  return data.user?.email ?? null;
}

/** Profil et réglages effectifs (défauts compris). */
export const GET = route(async (ctx) => profileView(ctx.profile, await email(ctx.userId)));

/** Change le prénom, le lien HyperPlanning, une partie des réglages ou marque l'introduction comme faite. */
export const PATCH = route(async (ctx, req) => {
  const body = await req.json().catch(() => {
    throw new HttpError(400, "Corps de requête JSON attendu");
  });
  const parsed = ProfilePatch.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstIssue(parsed.error));
  const patch = parsed.data;

  const fields: ProfileFields = {};
  if (patch.first_name !== undefined) fields.first_name = patch.first_name;
  if (patch.hyperplanning_url !== undefined) {
    if (patch.hyperplanning_url) {
      const problem = await checkIcalUrl(patch.hyperplanning_url);
      if (problem) throw new HttpError(400, problem);
    }
    fields.hyperplanning_url = patch.hyperplanning_url;
    // Le lien HyperPlanning est le flux iCal « École » (ELIO-52).
    await syncSchoolFeed(ctx.userId, patch.hyperplanning_url);
  }
  // On garde la date de la première fois.
  if (patch.onboarded && !ctx.profile.onboarded_at) fields.onboarded_at = new Date().toISOString();
  if (patch.settings) {
    // Refus rapide sur ce qu'on a lu ; la base revérifie après la fusion (autre appareil entre-temps).
    const problem = checkSettings(mergeSettings(ctx.profile.settings, patch.settings));
    if (problem) throw new HttpError(400, problem);
  }

  // On n'enregistre que ce que l'utilisateur a changé : les défauts peuvent évoluer pour les autres.
  const saved = await saveProfile(ctx.userId, ctx.profile, fields, patch.settings);
  return profileView(saved, await email(ctx.userId));
});
