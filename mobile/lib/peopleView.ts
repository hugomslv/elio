// Logique pure de l'écran Personnes et des fiches : groupes, prochain anniversaire, liens entre proches.

import { daysUntilBirthday } from "./format";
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
