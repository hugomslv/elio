// Logique pure du formulaire « Compléter la fiche » : l'anniversaire tel qu'on l'écrit, et les listes.

import { birthdayParts } from "./format";

/** « 12.3.2004 », « 12/03 », « 12 03 2004 » → "2004-03-12" ou "03-12" ; "" → null ; illisible → undefined. */
export function parseBirthday(raw: string, thisYear = new Date().getFullYear()): string | null | undefined {
  const text = raw.trim();
  if (!text) return null;
  const m = /^(\d{1,2})[./\s-]+(\d{1,2})(?:[./\s-]+(\d{4}))?\.?$/.exec(text);
  if (!m) return undefined;
  const pad = (s: string) => s.padStart(2, "0");
  const day = `${pad(m[2])}-${pad(m[1])}`;
  if (!birthdayParts(day)) return undefined;
  if (!m[3]) return day;
  const year = Number(m[3]);
  if (year < 1900 || year > thisYear) return undefined;
  // Un 29 février n'existe que les années bissextiles.
  const date = new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[1])));
  return date.getUTCDate() === Number(m[1]) ? `${year}-${day}` : undefined;
}

/** "2004-03-12" → "12.03.2004", "03-12" → "12.03". */
export function showBirthday(birthday: string | null): string {
  const b = birthday ? birthdayParts(birthday) : null;
  if (!b) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return [pad(b.day), pad(b.month), b.year].filter(Boolean).join(".");
}

/** Une liste écrite à la main, sans vide ni doublon, dans les limites du serveur. */
export function splitList(raw: string, separator: RegExp, maxLength: number): string[] {
  return [...new Set(raw.split(separator).map((s) => s.trim().slice(0, maxLength).trim()).filter(Boolean))].slice(0, 50);
}
