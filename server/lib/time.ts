// Tout le calcul d'agenda se fait en millisecondes absolues (UTC).
// Ce fichier convertit entre l'heure locale de l'utilisateur ("2026-12-26" + "12:00")
// et des instants absolus, en tenant compte de l'heure d'été.

export const TZ = process.env.APP_TIMEZONE ?? "Europe/Zurich";

const MIN = 60_000;

/** Vrai si `tz` est un fuseau IANA connu (ex. "Europe/Zurich", "America/New_York"). */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Fuseau de l'utilisateur, ou le fuseau par défaut s'il est vide ou inconnu. */
export function userTimeZone(tz: string | null | undefined): string {
  return tz && isValidTimeZone(tz) ? tz : TZ;
}

/** Décalage (en minutes) du fuseau `tz` par rapport à UTC à l'instant `ms`. */
export function tzOffsetMinutes(ms: number, tz = TZ): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / MIN);
}

/** "2026-12-26" + "12:30" (heure locale) -> instant absolu en ms. */
export function localToMs(date: string, time: string, tz = TZ): number {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // Deux passes pour tomber juste autour des changements d'heure.
  let ms = guess - tzOffsetMinutes(guess, tz) * MIN;
  ms = guess - tzOffsetMinutes(ms, tz) * MIN;
  return ms;
}

/** Instant absolu -> { date: "YYYY-MM-DD", time: "HH:MM" } en heure locale. */
export function msToLocal(ms: number, tz = TZ): { date: string; time: string } {
  const local = new Date(ms + tzOffsetMinutes(ms, tz) * MIN);
  const iso = local.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** Date locale du jour, "YYYY-MM-DD". */
export function todayLocal(now = Date.now(), tz = TZ): string {
  return msToLocal(now, tz).date;
}

/** Ajoute n jours à une date "YYYY-MM-DD". */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** ISO 8601 avec le décalage local, pour Google Agenda. */
export function msToIsoLocal(ms: number, tz = TZ): string {
  const off = tzOffsetMinutes(ms, tz);
  const { date, time } = msToLocal(ms, tz);
  const sign = off >= 0 ? "+" : "-";
  const a = Math.abs(off);
  const hh = String(Math.floor(a / 60)).padStart(2, "0");
  const mm = String(a % 60).padStart(2, "0");
  return `${date}T${time}:00${sign}${hh}:${mm}`;
}

/** "jeudi 18 h 30" : format lisible pour les messages. */
export function humanSlot(ms: number, tz = TZ): string {
  const day = new Intl.DateTimeFormat("fr-CH", { timeZone: tz, weekday: "long", day: "numeric", month: "long" }).format(
    new Date(ms),
  );
  const { time } = msToLocal(ms, tz);
  const [h, m] = time.split(":");
  return `${day} à ${Number(h)} h${m === "00" ? "" : " " + m}`;
}

export { MIN };
