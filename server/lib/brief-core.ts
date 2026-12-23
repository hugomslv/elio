// Météo et train du brief du matin (ELIO-55). Services gratuits et sans clé : Open-Meteo (géocodage et prévisions)
// et transport.opendata.ch (horaires CFF). Chaque appel a un délai max ; une panne ne casse jamais le brief :
// la ligne concernée est simplement omise.

import { msToLocal } from "./time";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Délai max d'un appel externe. */
export const EXTERNAL_TIMEOUT_MS = 3000;

const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const CONNECTIONS_URL = "https://transport.opendata.ch/v1/connections";

/** Lit du JSON, ou null si le service ne répond pas à temps, répond une erreur ou du charabia. */
export async function getJson<T>(url: string, fetchFn: Fetch = fetch, timeoutMs = EXTERNAL_TIMEOUT_MS): Promise<T | null> {
  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// ---------- Lieu ----------

export type Place = { name: string; lat: number; lon: number };

type GeocodingResponse = { results?: { name: string; latitude: number; longitude: number }[] };

/**
 * Coordonnées d'une ville, en Suisse d'abord (« Fribourg » est d'abord la ville suisse), puis partout.
 * `null` : le service ne répond pas ; `"unknown"` : il répond mais ne connaît pas cette ville.
 */
export async function geocode(place: string, fetchFn: Fetch = fetch): Promise<Place | "unknown" | null> {
  const url = (country: boolean) =>
    `${GEOCODING_URL}?${new URLSearchParams({ name: place, count: "1", language: "fr", format: "json", ...(country ? { countryCode: "CH" } : {}) })}`;
  for (const country of [true, false]) {
    const data = await getJson<GeocodingResponse>(url(country), fetchFn);
    if (!data) return null;
    const hit = data.results?.[0];
    if (hit && Number.isFinite(hit.latitude) && Number.isFinite(hit.longitude)) {
      return { name: hit.name, lat: hit.latitude, lon: hit.longitude };
    }
  }
  return "unknown";
}

// ---------- Météo ----------

export type Forecast = {
  daily?: { temperature_2m_min?: (number | null)[]; temperature_2m_max?: (number | null)[] };
  hourly?: { time?: string[]; precipitation_probability?: (number | null)[] };
};

/** À partir de cette probabilité, la pluie est « probable ». */
export const RAIN_PROBABLE = 50;
/** En dessous de cette max., une veste est utile même sans pluie. */
export const JACKET_BELOW = 15;
/** Heures de la journée regardées pour la pluie (on dort avant, on est rentré après). */
const DAY_HOURS = { from: 6, to: 22 };

export function forecastUrl(lat: number, lon: number, tz: string): string {
  return `${FORECAST_URL}?${new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    daily: "temperature_2m_min,temperature_2m_max",
    hourly: "precipitation_probability",
    timezone: tz,
    forecast_days: "1",
  })}`;
}

/**
 * « Météo à Fribourg : 3 à 9 °C, pluie probable vers 14 h, prends une veste. »
 * Les heures d'Open-Meteo sont déjà dans le fuseau demandé (« 2026-12-23T14:00 »). null si les données manquent.
 */
export function weatherLine(place: string, f: Forecast): string | null {
  const min = f.daily?.temperature_2m_min?.[0];
  const max = f.daily?.temperature_2m_max?.[0];
  if (typeof min !== "number" || typeof max !== "number") return null;
  const times = f.hourly?.time ?? [];
  const probs = f.hourly?.precipitation_probability ?? [];
  const rainAt = times.findIndex((t, i) => {
    const hour = Number(t.slice(11, 13));
    const p = probs[i];
    return hour >= DAY_HOURS.from && hour <= DAY_HOURS.to && typeof p === "number" && p >= RAIN_PROBABLE;
  });
  const parts = [`${Math.round(min)} à ${Math.round(max)} °C`];
  if (rainAt >= 0) parts.push(`pluie probable vers ${Number(times[rainAt].slice(11, 13))} h`);
  if (rainAt >= 0 || max < JACKET_BELOW) parts.push("prends une veste");
  return `Météo à ${place} : ${parts.join(", ")}.`;
}

// ---------- Train ----------

/** Un rendez-vous du jour, tel que le brief le connaît. */
export type DayEvent = { title: string; start: number };

/** Un rendez-vous dont le titre dit qu'il se suit de chez soi : pas besoin de train. */
const REMOTE = /(à|a) distance|distanciel|en ligne|online|visio|remote|t[ée]l[ée]travail|\bteams\b|\bzoom\b|home ?office/i;

export const isRemote = (title: string) => REMOTE.test(title);

/** Premier rendez-vous du jour sur place, encore à venir. */
export function firstOnSite(events: DayEvent[], now: number): DayEvent | null {
  return [...events].filter((e) => e.start > now && !isRemote(e.title)).sort((a, b) => a.start - b.start)[0] ?? null;
}

/** Marge entre l'arrivée du train et le début du rendez-vous (le temps de sortir de la gare). */
export const ARRIVAL_MARGIN_MIN = 10;

type Checkpoint = {
  station?: { name?: string | null } | null;
  departureTimestamp?: number | null;
  arrivalTimestamp?: number | null;
  delay?: number | null;
  platform?: string | null;
  prognosis?: { platform?: string | null } | null;
  /** Pas dans la doc officielle de l'API : lu s'il est là. */
  cancelled?: boolean | null;
};

export type Connection = {
  from: Checkpoint;
  to: Checkpoint;
  products?: string[];
  cancelled?: boolean | null;
};

export type ConnectionsResponse = { connections?: Connection[] };

export function connectionsUrl(from: string, to: string, arriveBy: number, tz: string): string {
  const { date, time } = msToLocal(arriveBy, tz);
  return `${CONNECTIONS_URL}?${new URLSearchParams({ from, to, date, time, isArrivalTime: "1", limit: "4" })}`;
}

const SEC = 1000;
const MIN_MS = 60_000;

/** Départ et arrivée prévus (ms), hors retard. */
const departs = (c: Connection) => (c.from.departureTimestamp ?? 0) * SEC;
const arrives = (c: Connection) => (c.to.arrivalTimestamp ?? 0) * SEC;
/** Retard annoncé (min), à l'arrivée s'il est connu, sinon au départ. */
const delayOf = (c: Connection) => Math.max(0, c.to.delay ?? c.from.delay ?? 0);
/** Arrivée attendue avec le retard annoncé. */
const expectedArrival = (c: Connection) => arrives(c) + delayOf(c) * MIN_MS;
const isCancelled = (c: Connection) => !!(c.cancelled || c.from.cancelled || c.to.cancelled);
const valid = (c: Connection) => !!c.from?.departureTimestamp && !!c.to?.arrivalTimestamp;

export type TrainChoice = { train: Connection; cancelled: Connection | null };

/**
 * Le train à prendre : le dernier qui part après `now` et arrive (retard compris) au plus tard `arriveBy`.
 * Si le dernier qui convenait sur l'horaire est supprimé, on le garde pour le signaler.
 */
export function pickTrain(connections: Connection[], arriveBy: number, now: number): TrainChoice | null {
  const upcoming = connections.filter((c) => valid(c) && departs(c) > now).sort((a, b) => departs(b) - departs(a));
  const train = upcoming.find((c) => !isCancelled(c) && expectedArrival(c) <= arriveBy);
  if (!train) return null;
  const cancelled = upcoming.find((c) => isCancelled(c) && arrives(c) <= arriveBy && departs(c) > departs(train)) ?? null;
  return { train, cancelled };
}

/**
 * « Train : IR 15 à 07:34 de Fribourg (voie 2), arrivée 08:20 à Lausanne, pour « Maths » à 08:30. »
 * Suivi, s'il le faut, du retard annoncé et du train supprimé.
 */
export function trainLine(choice: TrainChoice, event: DayEvent, tz: string): string {
  const { train, cancelled } = choice;
  const hhmm = (ms: number) => msToLocal(ms, tz).time;
  const platform = train.from.prognosis?.platform || train.from.platform;
  const product = train.products?.[0];
  const from = train.from.station?.name ?? "";
  const to = train.to.station?.name ?? "";
  const parts = [
    `Train : ${product ? `${product} ` : ""}à ${hhmm(departs(train))}${from ? ` de ${from}` : ""}${platform ? ` (voie ${platform})` : ""}, arrivée ${hhmm(arrives(train))}${to ? ` à ${to}` : ""}, pour « ${event.title} » à ${hhmm(event.start)}.`,
  ];
  const delay = delayOf(train);
  if (delay > 0) parts.push(`Retard annoncé : +${delay} min.`);
  if (cancelled) parts.push(`Le train de ${hhmm(departs(cancelled))} est supprimé.`);
  return parts.join(" ");
}
