// Logique pure des fiches enrichies (ELIO-27) : mentions [[Nom]] cliquables, dates des souvenirs,
// idées, décodage des photos. Aucun module React Native ici : tout est testé dans tests/personMedia.test.ts.

import { frenchDayMonth } from "./format";

/** Minuscules, sans accents, espaces normalisés (même règle que server/lib/links.ts). */
export function normalizeName(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

type Named = { id: string; name: string };

/** La fiche désignée par un nom : nom complet, sinon prénom s'il n'est porté que par une fiche. */
export function findPerson<T extends Named>(name: string, people: T[]): T | null {
  const key = normalizeName(name);
  if (!key) return null;
  const exact = people.find((p) => normalizeName(p.name) === key);
  if (exact) return exact;
  const byFirst = people.filter((p) => normalizeName(firstName(p.name)) === key);
  return byFirst.length === 1 ? byFirst[0] : null;
}

export type Segment = { text: string; personId: string | null };

/** Le texte tel qu'on le lit : les [[Nom]] et [[Nom|alias]] sans leurs crochets (vignettes, aperçus). */
export function plainMentions(text: string): string {
  return mentionSegments(text, []).map((s) => s.text).join("");
}

/**
 * Découpe un texte en morceaux ; un [[Nom]] ou [[Nom|alias]] qui désigne une fiche devient un lien vers elle
 * (affiché sans crochets). Un [[...]] qui ne désigne personne reste du texte, sans crochets.
 */
export function mentionSegments(text: string, people: Named[]): Segment[] {
  const out: Segment[] = [];
  const push = (t: string, personId: string | null) => {
    if (!t) return;
    const last = out.at(-1);
    if (last && !last.personId && !personId) last.text += t;
    else out.push({ text: t, personId });
  };
  let index = 0;
  for (const m of text.matchAll(/\[\[([^[\]\n]+?)\]\]/g)) {
    push(text.slice(index, m.index), null);
    const [target, ...alias] = m[1].split("|");
    const label = alias.join("|").trim() || target.trim();
    push(label, findPerson(target.split("#")[0], people)?.id ?? null);
    index = (m.index ?? 0) + m[0].length;
  }
  push(text.slice(index), null);
  return out;
}

const yearOf = (iso: string) => iso.slice(0, 4);

/** "2026-06-12" → "12 juin" cette année, "12 juin 2025" sinon ; null → "". */
export function memoryDateLabel(date: string | null, todayIso: string): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const dayMonth = frenchDayMonth(date);
  return yearOf(date) === yearOf(todayIso) ? dayMonth : `${dayMonth} ${date.slice(0, 4)}`;
}

/** Ajoute une idée (nettoyée) en tête de liste, sans doublon ; la liste est inchangée si l'idée est vide. */
export function addIdea(ideas: string[], idea: string): string[] {
  const clean = idea.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!clean || ideas.some((i) => i.toLowerCase() === clean.toLowerCase())) return ideas;
  return [clean, ...ideas];
}

export function removeIdea(ideas: string[], idea: string): string[] {
  return ideas.filter((i) => i !== idea);
}

export type LinkKind = "tiktok" | "instagram" | "youtube" | "other";

/** Icône Ionicons d'un type de lien. */
export function linkIcon(kind: LinkKind): "logo-tiktok" | "logo-instagram" | "logo-youtube" | "link-outline" {
  return kind === "other" ? "link-outline" : `logo-${kind}`;
}

/** Étiquette d'une carte d'inspi (« TIKTOK », « INSTAGRAM »…) ; pour un site, son nom ou son domaine. */
export function linkTag(link: { kind: LinkKind; url: string; siteName: string | null }): string {
  if (link.kind !== "other") return link.kind.toUpperCase();
  const site = link.siteName?.trim() || shortUrl(link.url).split("/")[0];
  return (site || "LIEN").toUpperCase();
}

/** Adresse courte à afficher : domaine sans www, puis le chemin coupé. */
export function shortUrl(url: string, max = 40): string {
  const bare = url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
  return bare.length > max ? `${bare.slice(0, max - 1)}…` : bare;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_INDEX = new Map([...B64].map((c, i) => [c, i]));

/** base64 → octets, sans dépendre de atob (le JPEG réduit est envoyé tel quel à Storage). */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => B64_INDEX.get(clean[i + k] ?? "") ?? -1);
    out[o++] = (a << 2) | (b >> 4);
    if (c >= 0 && o < out.length) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0 && o < out.length) out[o++] = ((c & 3) << 6) | d;
  }
  return out.subarray(0, o);
}
