// Logique pure de l'écran Personnes et des fiches : groupes, prochain anniversaire, liens entre proches.

import { birthdayParts, daysUntilBirthday, frenchShortDayMonth } from "./format";
import type { Person } from "./types";

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** Les groupes présents (Famille, Gym…), sans doublon, dans l'ordre alphabétique. */
export function groupsOf(people: Pick<Person, "grp">[]): string[] {
  const seen = new Map<string, string>();
  for (const p of people) if (p.grp?.trim() && !seen.has(norm(p.grp))) seen.set(norm(p.grp), p.grp.trim());
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "fr"));
}

/** La personne dont l'anniversaire arrive le plus tôt, dans les 30 prochains jours. */
export function nextBirthday<T extends Pick<Person, "birthday">>(people: T[], today: string): T | null {
  let best: { p: T; n: number } | null = null;
  for (const p of people) {
    if (!p.birthday) continue;
    const n = daysUntilBirthday(p.birthday, today);
    if (n < 30 && (!best || n < best.n)) best = { p, n };
  }
  return best?.p ?? null;
}

/** Retrouve une fiche par son nom (sans casse ni accents), pour rendre les relations cliquables. */
export function findByName<T extends Pick<Person, "name">>(people: T[], name: string): T | null {
  const target = norm(name);
  return people.find((p) => norm(p.name) === target) ?? people.find((p) => norm(p.name).split(/\s+/)[0] === target) ?? null;
}

/** Compte à rebours court pour une pastille : « Aujourd'hui », « Demain », « J-12 » ; null à 30 jours ou plus. */
export function birthdayCountdown(birthday: string | null, today: string): string | null {
  if (!birthday) return null;
  const n = daysUntilBirthday(birthday, today);
  if (n >= 30) return null;
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return "Demain";
  return `J-${n}`;
}

/** L'âge fêté au prochain anniversaire (« Zoé · 21 ans ») ; null si l'année de naissance est inconnue. */
export function upcomingAge(birthday: string | null, today: string): number | null {
  const b = birthday ? birthdayParts(birthday) : null;
  if (!b?.year) return null;
  // Année du prochain anniversaire : aujourd'hui + le nombre de jours qui restent.
  const [y, m, d] = today.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d) + daysUntilBirthday(birthday!, today) * 86_400_000);
  const age = next.getUTCFullYear() - b.year;
  return age > 0 && age < 130 ? age : null;
}

/** « dans 12 jours », « demain », « aujourd'hui » ; null à 30 jours ou plus. */
export function birthdayIn(birthday: string | null, today: string): string | null {
  if (!birthday) return null;
  const n = daysUntilBirthday(birthday, today);
  if (n >= 30) return null;
  if (n === 0) return "aujourd'hui";
  if (n === 1) return "demain";
  return `dans ${n} jours`;
}

const VOWEL = /^[aeiouyhàâäéèêëîïôöùûü]/i;

/** Une relation dite en clair : « En couple avec Zoé », « Sœur d'Inès », « Collègue de Karim ». */
export function relationPhrase(r: { name: string; type: string }): string {
  const t = r.type.trim();
  if (!t) return r.name;
  const head = t.charAt(0).toUpperCase() + t.slice(1);
  if (/\b(avec|de|d'|d’)$/i.test(t)) return `${head}${/['’]$/.test(t) ? "" : " "}${r.name}`;
  if (/^en\s/i.test(t)) return `${head} avec ${r.name}`;
  return VOWEL.test(r.name) ? `${head} d’${r.name}` : `${head} de ${r.name}`;
}

/** Le groupe, sauf s'il redit la relation (« Ami » et « ami ») : on ne l'écrit qu'une fois. */
function groupBeside(p: Pick<Person, "grp" | "relationToMe">): string | null {
  const grp = p.grp?.trim() || null;
  return grp && p.relationToMe?.trim() && norm(grp) === norm(p.relationToMe) ? null : grp;
}

/**
 * Sous-titre d'une ligne de la liste, deux éléments au plus : « En couple avec Zoé · Gym » reste prioritaire ;
 * sinon ce que la personne est pour l'utilisateur (« Amie · Gym »), à défaut la première relation.
 */
export function personSubtitle(p: Pick<Person, "grp" | "relations" | "relationToMe">): string {
  const rel = p.relations[0];
  const couple = rel && /couple/i.test(rel.type) ? relationPhrase(rel) : null;
  const first = couple ?? (p.relationToMe?.trim() || (rel ? relationPhrase(rel) : null));
  return [first, groupBeside(p)].filter(Boolean).join(" · ");
}

/** Ligne sous le nom d'une fiche : « Amie · Gym · 23 janv., dans 12 jours ». */
export function personHeroMeta(p: Pick<Person, "grp" | "birthday" | "relationToMe">, today: string): string {
  const date = p.birthday && birthdayParts(p.birthday) ? frenchShortDayMonth(p.birthday) : null;
  const when = birthdayIn(p.birthday, today);
  return [p.relationToMe?.trim() || null, groupBeside(p), date ? (when ? `${date}, ${when}` : date) : null].filter(Boolean).join(" · ");
}

/** Avant de supprimer une fiche : ce qui part, et ce qui peut la faire revenir (l'import des Contacts, relancé à la main). */
export function deletePersonText(person: Pick<Person, "birthday">): string {
  const back = person.birthday ? " Si tu réimportes les anniversaires de tes Contacts, elle peut revenir avec son nom et sa date." : "";
  return `Ses photos, souvenirs et liens seront effacés pour de bon. Tes notes restent, et son nom peut rester dans tes notes et dans d'autres fiches.${back}`;
}
