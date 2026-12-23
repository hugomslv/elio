import { HttpError, route } from "@/lib/api";
import { db, unwrap } from "@/lib/db";
import { checkIcalUrl } from "@/lib/hyperplanning";
import { addFeed, listFeeds, removeFeed } from "@/lib/icalFeeds";
import { feedView, isSchoolLabel, LEGACY_SCHOOL_ID, MAX_ICAL_FEEDS, mergeFeeds, NewFeed } from "@/lib/icalFeeds-core";
import type { Ctx } from "@/lib/orchestrator";
import { firstIssue } from "@/lib/profile";

// Liens iCal en lecture seule (ELIO-52) : école, Moodle, club… L'URL d'un flux n'est jamais renvoyée, seulement son hôte.

async function view(ctx: Ctx) {
  const feeds = mergeFeeds(await listFeeds(ctx.userId), ctx.profile.hyperplanning_url);
  return { feeds: feeds.map(feedView), max: MAX_ICAL_FEEDS };
}

/** Le lien HyperPlanning du profil reste celui du flux « École » : on l'efface avec lui. */
async function clearSchoolColumn(ctx: Ctx) {
  unwrap(await db().from("profiles").update({ hyperplanning_url: null }).eq("user_id", ctx.userId).select("user_id"));
  ctx.profile = { ...ctx.profile, hyperplanning_url: null };
}

/** Liens iCal de l'utilisateur : nom et hôte. */
export const GET = route(view);

/** Ajoute un lien iCal, après l'avoir lu pour vérifier que c'est bien un agenda. */
export const POST = route(async (ctx, req) => {
  const parsed = NewFeed.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, firstIssue(parsed.error));
  const { label, url } = parsed.data;
  const problem = await checkIcalUrl(url, "ical");
  if (problem) throw new HttpError(400, problem);
  await addFeed(ctx.userId, label, url);
  // Premier flux « École » : l'introduction et l'agenda le voient comme le lien HyperPlanning.
  if (isSchoolLabel(label) && !ctx.profile.hyperplanning_url) {
    unwrap(await db().from("profiles").update({ hyperplanning_url: url }).eq("user_id", ctx.userId).select("user_id"));
    ctx.profile = { ...ctx.profile, hyperplanning_url: url };
  }
  return view(ctx);
});

/** Retire un lien iCal : DELETE /api/calendars/ical?id=… */
export const DELETE = route(async (ctx, req) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "Quel agenda retirer ? (id manquant)");
  if (id === LEGACY_SCHOOL_ID) {
    if (!ctx.profile.hyperplanning_url) throw new HttpError(404, "Cet agenda n'existe plus.");
    await clearSchoolColumn(ctx);
    return view(ctx);
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Cet agenda n'existe plus.");
  const removed = await removeFeed(ctx.userId, id);
  if (!removed) throw new HttpError(404, "Cet agenda n'existe plus.");
  if (removed.url === ctx.profile.hyperplanning_url) await clearSchoolColumn(ctx);
  return view(ctx);
});
