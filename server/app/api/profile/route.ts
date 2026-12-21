import { HttpError, route } from "@/lib/api";
import { db, unwrap, type Profile } from "@/lib/db";
import { checkIcalUrl } from "@/lib/hyperplanning";
import { checkSettings, firstIssue, mergeSettings, ProfilePatch, profileView } from "@/lib/profile";

async function email(userId: string): Promise<string | null> {
  const { data } = await db().auth.admin.getUserById(userId);
  return data.user?.email ?? null;
}

/** Profil et réglages effectifs (défauts compris). */
export const GET = route(async (ctx) => profileView(ctx.profile, await email(ctx.userId)));

/** Change le prénom, le lien HyperPlanning ou une partie des réglages. */
export const PATCH = route(async (ctx, req) => {
  const body = await req.json().catch(() => {
    throw new HttpError(400, "Corps de requête JSON attendu");
  });
  const parsed = ProfilePatch.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstIssue(parsed.error));
  const patch = parsed.data;

  const update: Partial<Pick<Profile, "first_name" | "hyperplanning_url" | "settings">> = {};
  if (patch.first_name !== undefined) update.first_name = patch.first_name;
  if (patch.hyperplanning_url !== undefined) {
    if (patch.hyperplanning_url) {
      const problem = await checkIcalUrl(patch.hyperplanning_url);
      if (problem) throw new HttpError(400, problem);
    }
    update.hyperplanning_url = patch.hyperplanning_url;
  }
  if (patch.settings) {
    const problem = checkSettings(mergeSettings(ctx.profile.settings, patch.settings));
    if (problem) throw new HttpError(400, problem);
    // On n'enregistre que ce que l'utilisateur a changé : les défauts peuvent évoluer pour les autres.
    update.settings = { ...ctx.profile.settings, ...patch.settings };
  }

  const saved = Object.keys(update).length
    ? unwrap<Profile>(await db().from("profiles").update(update).eq("user_id", ctx.userId).select().single())
    : ctx.profile;
  return profileView(saved, await email(ctx.userId));
});
