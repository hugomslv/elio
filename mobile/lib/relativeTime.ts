// Logique pure : date relative en français pour la liste des notes (« il y a 5 min », « hier »).

const MONTHS = [
  "janv.", "févr.", "mars", "avr.", "mai", "juin",
  "juil.", "août", "sept.", "oct.", "nov.", "déc.",
];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/**
 * Date relative, dans le fuseau de l'appareil :
 * « à l'instant », « il y a 12 min », « il y a 3 h » (le jour même), « hier »,
 * « il y a 4 jours » (moins d'une semaine), puis « 12 mars » ou « 12 mars 2025 ».
 */
export function relativeDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const ms = now.getTime() - d.getTime();
  if (ms < 60_000) return "à l'instant";
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `il y a ${min} min`;
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (days === 0) return `il y a ${Math.floor(min / 60)} h`;
  if (days === 1) return "hier";
  if (days < 7) return `il y a ${days} jours`;
  const day = d.getDate() === 1 ? "1er" : String(d.getDate());
  const base = `${day} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/**
 * Date relative courte, pour le coin d'une carte de note (maquette v2) :
 * « à l'instant », « 12 min », « 3 h », « hier », « 4 j », puis « 12 mars » ou « 12 mars 2025 ».
 */
export function shortRelativeDate(iso: string, now = new Date()): string {
  const long = relativeDate(iso, now);
  const m = /^il y a (\d+) (min|h|jours)$/.exec(long);
  if (!m) return long;
  return `${m[1]} ${m[2] === "jours" ? "j" : m[2]}`;
}
