// Logique pure d'affichage : dates en français, anniversaires, initiales.

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Date du jour au format "AAAA-MM-JJ", dans le fuseau de l'appareil. */
export function localIsoDate(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Lit "AAAA-MM-JJ" en date UTC (évite les surprises de fuseau). */
function parseIso(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** "2026-12-21" → "Lundi 21 décembre". Le 1er du mois s'écrit « 1er ». */
export function frenchDate(iso: string): string {
  const d = parseIso(iso);
  const day = d.getUTCDate();
  return `${capitalize(DAYS[d.getUTCDay()])} ${day === 1 ? "1er" : day} ${MONTHS[d.getUTCMonth()]}`;
}

const SHORT_MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** "2027-01-11" → "Lundi 11 janv." (titre de l'écran Aujourd'hui, tient sur une ligne). */
export function frenchShortDate(iso: string): string {
  const d = parseIso(iso);
  const day = d.getUTCDate();
  return `${capitalize(DAYS[d.getUTCDay()])} ${day === 1 ? "1er" : day} ${SHORT_MONTHS[d.getUTCMonth()]}`;
}

/** Vraie date "AAAA-MM-JJ" (un 31 février n'en est pas une). */
export function isIsoDate(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && parseIso(text).toISOString().slice(0, 10) === text;
}

/** "2027-01-18" → "lun. 18 janv." (récap de ce qu'Elio a rangé, ELIO-59). */
export function frenchWeekdayDate(iso: string): string {
  const d = parseIso(iso);
  const day = d.getUTCDate();
  return `${DAYS[d.getUTCDay()].slice(0, 3)}. ${day === 1 ? "1er" : day} ${SHORT_MONTHS[d.getUTCMonth()]}`;
}

/** Jours max par mois (29 en février : un 29 février reste un anniversaire valable). */
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Un anniversaire est "AAAA-MM-JJ" ou "MM-JJ" (année inconnue) : renvoie ses morceaux, ou null s'il est illisible. */
export function birthdayParts(birthday: string): { year: number | null; month: number; day: number } | null {
  const m = birthday.trim().match(/^(?:(\d{4})-)?(\d{2})-(\d{2})/);
  if (!m) return null;
  const month = Number(m[2]);
  const day = Number(m[3]);
  // Le texte vient d'Elio sans contrôle : un « 13-01 » ou un « 04-31 » est illisible, pas un autre jour.
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]) return null;
  return { year: m[1] ? Number(m[1]) : null, month, day };
}

/** "2004-03-09" ou "03-09" → "9 mars" (l'année de naissance est ignorée). */
export function frenchDayMonth(iso: string): string {
  const b = birthdayParts(iso);
  if (!b) return iso;
  return `${b.day === 1 ? "1er" : b.day} ${MONTHS[b.month - 1]}`;
}

/** "2004-01-23" ou "01-23" → "23 janv." (forme courte des maquettes). */
export function frenchShortDayMonth(iso: string): string {
  const b = birthdayParts(iso);
  if (!b) return iso;
  return `${b.day === 1 ? "1er" : b.day} ${SHORT_MONTHS[b.month - 1]}`;
}

/**
 * Nombre de jours jusqu'au prochain anniversaire (0 = aujourd'hui).
 * Un 29 février se fête le 28 février les années non bissextiles. Date illisible : Infinity.
 */
export function daysUntilBirthday(birthday: string, todayIso: string): number {
  const today = parseIso(todayIso);
  const b = birthdayParts(birthday);
  if (!b) return Number.POSITIVE_INFINITY;
  const { month: m, day: d } = b;
  const onYear = (y: number) => {
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const day = m === 2 && d === 29 && !leap ? 28 : d;
    return Date.UTC(y, m - 1, day);
  };
  const y = today.getUTCFullYear();
  let next = onYear(y);
  if (next < today.getTime()) next = onYear(y + 1);
  return Math.round((next - today.getTime()) / 86_400_000);
}

/** Texte du badge d'anniversaire, ou null s'il est dans 30 jours ou plus. */
export function birthdayBadge(birthday: string | null, todayIso: string): string | null {
  if (!birthday) return null;
  const n = daysUntilBirthday(birthday, todayIso);
  if (n >= 30) return null;
  if (n === 0) return "Anniv. aujourd'hui";
  if (n === 1) return "Anniv. demain";
  return `Anniv. dans ${n} jours`;
}

/** "Léa Martin" → "LM", "zoé" → "Z". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const letters = parts.length === 1 ? [parts[0]] : [parts[0], parts[parts.length - 1]];
  return letters.map((p) => p.charAt(0).toUpperCase()).join("");
}

/** Recherche sans accents ni casse dans le nom, le groupe et les centres d'intérêt. */
export function matchesQuery(
  p: { name: string; grp: string | null; interests: string[] },
  query: string,
): boolean {
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const q = norm(query.trim());
  if (!q) return true;
  return [p.name, p.grp ?? "", ...p.interests].some((s) => norm(s).includes(q));
}

/** Durée lisible : 30 → "30 min", 90 → "1 h 30", 60 → "1 h". */
export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} h ${String(rest).padStart(2, "0")}` : `${h} h`;
}

/** Salutation selon l'heure locale (0 à 23). */
export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return "Bonjour";
  if (hour >= 12 && hour < 18) return "Bon après-midi";
  if (hour >= 18 && hour < 23) return "Bonsoir";
  return "Bonne nuit";
}

/** Heure locale "HH:MM" de l'appareil. */
export function localTime(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
