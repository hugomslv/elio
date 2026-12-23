// Liens iCal en lecture seule (ELIO-52) : lecture en base et des flux eux-mêmes. Chaque requête filtre sur owner.

import { HttpError } from "./api";
import type { CalendarBusy } from "./calendars/types";
import { db, unwrap } from "./db";
import { listSchool } from "./hyperplanning";
import { addFeedProblem, feedsUnavailableLine, isSchoolLabel, MAX_ICAL_FEEDS, mergeFeedEvents, mergeFeeds, SCHOOL_LABEL, tagFeedEvents, type IcalFeed } from "./icalFeeds-core";
import type { Ctx } from "./orchestrator";
import { userTimeZone } from "./time";

/** Table absente : migration 021 pas encore appliquée (Postgres, puis cache de schéma de PostgREST). */
const NO_TABLE = new Set(["42P01", "PGRST205"]);

/** Flux enregistrés, du plus ancien au plus récent. Une base qui ne répond pas lève une erreur. */
export async function listFeeds(userId: string): Promise<IcalFeed[]> {
  return unwrap<IcalFeed[]>(await db().from("ical_feeds").select("id, label, url").eq("owner", userId).order("created_at"));
}

/**
 * Flux à lire pour cette requête, lus une seule fois. Si la table est illisible, on garde au moins le lien
 * HyperPlanning du profil : Elio ne perd pas les cours pour autant.
 */
export async function feedsOf(ctx: Ctx): Promise<IcalFeed[]> {
  if (ctx.icalFeeds) return ctx.icalFeeds;
  let rows: IcalFeed[] = [];
  try {
    rows = await listFeeds(ctx.userId);
  } catch (err) {
    console.error("ical_feeds", ctx.userId, (err as Error).message);
  }
  ctx.icalFeeds = mergeFeeds(rows, ctx.profile.hyperplanning_url);
  return ctx.icalFeeds;
}

/**
 * Événements de tous les flux entre `from` et `to`. Un flux en panne (réseau, délai, contenu illisible) n'empêche
 * pas de lire les autres : il est noté dans `ctx.feedsDown`, et n'est plus relu pendant cette requête
 * (inutile d'attendre à nouveau le délai de 10 s).
 */
export async function readFeeds(ctx: Ctx, from: number, to: number): Promise<CalendarBusy[]> {
  const feeds = await feedsOf(ctx);
  const down = (ctx.feedsDown ??= []);
  const tz = userTimeZone(ctx.profile.timezone);
  const lists = await Promise.all(
    feeds
      .filter((f) => !down.some((d) => d.id === f.id))
      .map((feed) =>
        listSchool(feed.url, from, to, tz).then(
          (busy) => tagFeedEvents(feed, busy),
          (err) => {
            console.error("flux iCal indisponible", ctx.userId, feed.label, (err as Error).message);
            down.push({ id: feed.id, label: feed.label });
            return [];
          },
        ),
      ),
  );
  return mergeFeedEvents(lists);
}

/** Noms des flux qui n'ont pas pu être lus pendant cette requête. */
export const feedsDownLabels = (ctx: Ctx): string[] => (ctx.feedsDown ?? []).map((d) => d.label);

/** Ce qu'Elio dit quand des liens iCal n'ont pas pu être lus pendant cette requête (ELIO-38) ; vide sinon. */
export const feedsUnavailable = (ctx: Ctx): string => feedsUnavailableLine(feedsDownLabels(ctx));

/** Ajoute un flux (lien déjà vérifié). Refuse au-delà de 10, ou un lien ou un nom déjà présent. */
export async function addFeed(userId: string, label: string, url: string): Promise<IcalFeed> {
  const problem = addFeedProblem(await listFeeds(userId), label, url);
  if (problem) throw new HttpError(400, problem);
  const { data, error } = await db().from("ical_feeds").insert({ owner: userId, label, url }).select("id, label, url").single();
  // Ajouté entre-temps depuis un autre appareil (unique owner, url).
  if (error?.code === "23505") throw new HttpError(400, "Ce lien est déjà ajouté.");
  return unwrap<IcalFeed>({ data: data as IcalFeed | null, error });
}

/** Retire un flux ; renvoie celui retiré, ou null s'il n'existait pas (ou appartient à quelqu'un d'autre). */
export async function removeFeed(userId: string, id: string): Promise<IcalFeed | null> {
  const rows = unwrap<IcalFeed[]>(await db().from("ical_feeds").delete().eq("owner", userId).eq("id", id).select("id, label, url"));
  return rows[0] ?? null;
}

/**
 * PATCH /api/profile (hyperplanning_url) écrit le flux « École » : le remplace, le crée, ou le retire (null).
 * Base pas encore migrée (table absente) : rien à faire, la colonne du profil suffit (voir mergeFeeds).
 */
export async function syncSchoolFeed(userId: string, url: string | null): Promise<void> {
  const res = await db().from("ical_feeds").select("id, label, url").eq("owner", userId).order("created_at");
  if (NO_TABLE.has(res.error?.code ?? "")) return;
  const feeds = unwrap<IcalFeed[]>(res);
  const school = feeds.filter((f) => isSchoolLabel(f.label));
  if (!url) {
    const ids = school.map((f) => f.id);
    if (ids.length) unwrap(await db().from("ical_feeds").delete().eq("owner", userId).in("id", ids).select("id"));
    return;
  }
  // Déjà présent (sous ce nom ou un autre) : rien à changer.
  if (feeds.some((f) => f.url === url)) return;
  if (school[0]) {
    unwrap(await db().from("ical_feeds").update({ url }).eq("owner", userId).eq("id", school[0].id).select("id"));
    return;
  }
  if (feeds.length >= MAX_ICAL_FEEDS) throw new HttpError(400, `Tu as déjà ${MAX_ICAL_FEEDS} liens iCal : retires-en un dans les Réglages.`);
  unwrap(await db().from("ical_feeds").insert({ owner: userId, label: SCHOOL_LABEL, url }).select("id"));
}
