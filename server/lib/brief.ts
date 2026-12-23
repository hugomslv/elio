// Ville et trajet du brief du matin (ELIO-55) : enregistrement (Réglages ou conversation) et lignes
// météo / train ajoutées au brief. Les appels externes sont dans brief-core.ts.

import { z } from "zod";
import {
  ARRIVAL_MARGIN_MIN,
  connectionsUrl,
  firstOnSite,
  forecastUrl,
  geocode,
  getJson,
  pickTrain,
  trainLine,
  weatherLine,
  type ConnectionsResponse,
  type DayEvent,
  type Fetch,
  type Forecast,
  type Place,
} from "./brief-core";
import { db, unwrap, type BriefPlace, type Profile } from "./db";
import type { Ctx } from "./orchestrator";
import { MISSING_COLUMN } from "./relation";
import { userTimeZone } from "./time";

/** Un nom de ville ou de gare : une ligne, sans caractères invisibles ; vide = effacé. */
const name = (label: string) =>
  z
    .string(`${label} : texte attendu`)
    .transform((s) => s.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim())
    .pipe(z.string().max(80, `${label} : 80 caractères au plus`))
    .transform((s) => s || null)
    .nullable();

/** Changement envoyé par l'app (PATCH /api/profile/brief) ; seuls les champs présents changent. */
export const BriefPatch = z
  .object({ homePlace: name("Ville"), commuteFrom: name("Gare de départ"), commuteTo: name("Gare d'arrivée") })
  .partial()
  .strict();
export type BriefPatch = z.infer<typeof BriefPatch>;

/** Refus lisible tel quel par l'utilisateur (ville inconnue, base pas encore à jour) ; la route en fait une réponse HTTP. */
export class BriefRefusal extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export const NOT_READY = "Le brief du matin n'est pas encore prêt sur le serveur. Réessaie plus tard.";

/** Ce que l'app voit : la ville et le trajet, et si la ville a été trouvée sur la carte. */
export function briefView(p: Profile) {
  return {
    homePlace: p.home_place ?? null,
    located: p.home_lat != null && p.home_lon != null,
    commuteFrom: p.commute_from ?? null,
    commuteTo: p.commute_to ?? null,
  };
}

async function update(ctx: Ctx, fields: BriefPlace): Promise<Profile> {
  const { data, error } = await db().from("profiles").update(fields).eq("user_id", ctx.userId).select().single();
  if (error?.code === MISSING_COLUMN) throw new BriefRefusal(NOT_READY, 503);
  const saved = unwrap<Profile>({ data: data as Profile | null, error });
  ctx.profile = saved;
  return saved;
}

/**
 * Enregistre la ville et/ou le trajet. Refus (BriefRefusal) lisibles tels quels par l'utilisateur. Une nouvelle ville est géocodée tout de suite : inconnue, elle est refusée ;
 * si le service ne répond pas, elle est gardée sans coordonnées et le brief réessaiera.
 */
export async function saveBrief(ctx: Ctx, patch: BriefPatch, fetchFn: Fetch = fetch): Promise<Profile> {
  const fields: BriefPlace = {};
  if (patch.homePlace !== undefined) {
    fields.home_place = patch.homePlace;
    fields.home_lat = null;
    fields.home_lon = null;
    if (patch.homePlace) {
      const place = await geocode(patch.homePlace, fetchFn);
      if (place === "unknown") throw new BriefRefusal(`Je ne trouve pas la ville « ${patch.homePlace} ».`);
      if (place) Object.assign(fields, { home_lat: place.lat, home_lon: place.lon });
    }
  }
  if (patch.commuteFrom !== undefined) fields.commute_from = patch.commuteFrom;
  if (patch.commuteTo !== undefined) fields.commute_to = patch.commuteTo;
  return Object.keys(fields).length ? update(ctx, fields) : ctx.profile;
}

/** Coordonnées de la ville du profil ; géocodée (et gardée) si elle ne l'a pas encore été. */
async function homePlace(ctx: Ctx, fetchFn: Fetch): Promise<Place | null> {
  const p = ctx.profile;
  if (!p.home_place) return null;
  if (p.home_lat != null && p.home_lon != null) return { name: p.home_place, lat: p.home_lat, lon: p.home_lon };
  const found = await geocode(p.home_place, fetchFn);
  if (!found || found === "unknown") return null;
  await update(ctx, { home_lat: found.lat, home_lon: found.lon }).catch((err) => console.error("brief: coordonnées non gardées", (err as Error).message));
  return { ...found, name: p.home_place };
}

async function weather(ctx: Ctx, fetchFn: Fetch): Promise<string | null> {
  const place = await homePlace(ctx, fetchFn);
  if (!place) return null;
  const forecast = await getJson<Forecast>(forecastUrl(place.lat, place.lon, userTimeZone(ctx.profile.timezone)), fetchFn);
  return forecast ? weatherLine(place.name, forecast) : null;
}

async function train(ctx: Ctx, events: DayEvent[], now: number, fetchFn: Fetch): Promise<string | null> {
  const { commute_from: from, commute_to: to } = ctx.profile;
  if (!from || !to) return null;
  const event = firstOnSite(events, now);
  if (!event) return null;
  const tz = userTimeZone(ctx.profile.timezone);
  const arriveBy = event.start - ARRIVAL_MARGIN_MIN * 60_000;
  const res = await getJson<ConnectionsResponse>(connectionsUrl(from, to, arriveBy, tz), fetchFn);
  const choice = res?.connections ? pickTrain(res.connections, arriveBy, now) : null;
  return choice ? trainLine(choice, event, tz) : null;
}

/** Lignes météo et train du brief, dans cet ordre. Rien ne lève : une ligne en panne est omise. */
export async function briefExtras(ctx: Ctx, events: DayEvent[], now: number, fetchFn: Fetch = fetch): Promise<string[]> {
  const safe = (label: string, job: Promise<string | null>) =>
    job.catch((err) => {
      console.error(`brief: ${label}`, ctx.userId, (err as Error).message);
      return null;
    });
  const lines = await Promise.all([safe("météo", weather(ctx, fetchFn)), safe("train", train(ctx, events, now, fetchFn))]);
  return lines.filter((l): l is string => !!l);
}
