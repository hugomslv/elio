// Logique pure du texte des notes : titres, extraits, liens [[...]] et suggestions.
// Reprend les règles de server/lib/links.ts pour que l'app résolve les liens comme le serveur.

import type { LinkedItem } from "./types";

const TITLE_MAX = 80;
const EXCERPT_MAX = 140;

/** Minuscules, sans accents, espaces normalisés : « Élodie  Müller » → « elodie muller ». */
export function normalize(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Remplace les [[Cible|alias]] par l'alias et les [[Cible]] par la cible. */
function unlink(s: string): string {
  return s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, "$1");
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/**
 * Titre déduit du texte : la première ligne non vide, sans # ni crochets, coupée à 80 caractères ; null si rien.
 * Même règle que deducedTitle côté serveur, qui stocke ce titre quand aucun n'a été choisi.
 */
export function deducedTitle(text: string): string | null {
  const line = text.split("\n").map((l) => l.trim()).find(Boolean);
  if (!line) return null;
  return clip(unlink(line.replace(/^#+\s*/, "")).trim(), TITLE_MAX) || null;
}

/** Vrai si le titre n'apporte rien de plus que la première ligne du texte (absent, ou déduit de celle-ci). */
export function titleIsDeduced(n: { title: string | null; text: string }): boolean {
  const title = n.title?.trim();
  return !title || title === deducedTitle(n.text);
}

/** Titre affiché : le titre s'il existe, sinon la première ligne non vide (sans # ni crochets). */
export function noteTitle(n: { title: string | null; text: string }): string {
  return n.title?.trim() || deducedTitle(n.text) || "Sans titre";
}

/**
 * Titre à mettre dans le champ Titre de l'éditeur : vide quand il n'est que la première ligne du texte,
 * pour ne pas l'afficher deux fois. Le champ vide renvoie null au serveur, qui redéduit le titre.
 */
export function editorTitle(n: { title: string | null; text: string }): string {
  return titleIsDeduced(n) ? "" : (n.title ?? "").trim();
}

/** Une note sans titre, sans texte et sans tags : rien à garder. */
export function isEmptyNote(n: { title: string; text: string; tags: string[] }): boolean {
  return !n.title.trim() && !n.text.trim() && !n.tags.length;
}

/**
 * Extrait d'une ligne pour la liste : le texte à plat, sans la première ligne
 * quand celle-ci sert déjà de titre. Chaîne vide si la note n'a rien d'autre.
 */
export function noteExcerpt(n: { title: string | null; text: string }): string {
  const lines = n.text.split("\n").map((l) => l.trim()).filter(Boolean);
  const body = titleIsDeduced(n) ? lines.slice(1) : lines;
  const flat = unlink(body.map((l) => l.replace(/^#+\s*|^[-*]\s+/, "")).join(" ")).replace(/\s+/g, " ").trim();
  return clip(flat, EXCERPT_MAX);
}

/** Recherche sans accents ni casse dans le titre, le texte et les tags. */
export function matchesNote(n: { title: string | null; text: string; tags: string[] }, query: string): boolean {
  const q = normalize(query);
  if (!q) return true;
  return [n.title ?? "", n.text, ...n.tags].some((s) => normalize(s).includes(q));
}

/** Les tags utilisés, du plus fréquent au plus rare (puis par ordre alphabétique), pour les filtres. */
export function tagsOf(notes: { tags: string[] }[], max = 8): string[] {
  const counts = new Map<string, number>();
  for (const n of notes) for (const t of new Set(n.tags)) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"))
    .slice(0, max)
    .map(([t]) => t);
}

export type Segment = { kind: "text"; text: string } | { kind: "link"; target: string; label: string };

/** Découpe un texte en morceaux de texte simple et en liens [[Cible]] / [[Cible|alias]]. */
export function splitSegments(text: string): Segment[] {
  const out: Segment[] = [];
  const pushText = (s: string) => {
    if (!s) return;
    const last = out.at(-1);
    if (last?.kind === "text") last.text += s;
    else out.push({ kind: "text", text: s });
  };
  let from = 0;
  for (const m of text.matchAll(/\[\[([^[\]\n]+?)\]\]/g)) {
    const [rawTarget, ...rest] = m[1].split("|");
    // [[Note#Section]] pointe vers la note entière, comme sur le serveur.
    const target = rawTarget.split("#")[0].trim();
    pushText(text.slice(from, m.index));
    from = m.index + m[0].length;
    if (!target) {
      pushText(m[0]);
      continue;
    }
    out.push({ kind: "link", target, label: rest.join("|").trim() || rawTarget.trim() });
  }
  pushText(text.slice(from));
  return out;
}

const QUERY_MAX = 60;

/**
 * Lien en cours de saisie : un « [[ » avant le curseur, pas encore refermé, sur la même ligne.
 * Renvoie la position du « [[ » et ce qui a été tapé depuis, ou null.
 */
export function activeLinkQuery(text: string, cursor: number): { start: number; query: string } | null {
  const before = text.slice(0, cursor);
  const start = before.lastIndexOf("[[");
  if (start < 0) return null;
  const query = before.slice(start + 2);
  if (query.length > QUERY_MAX || /[[\]\n|]/.test(query)) return null;
  return { start, query };
}

/**
 * Termine le lien commencé en `start` avec `label` : « [[Lé| » devient « [[Léa Martin]] ».
 * Des « ]] » déjà présents juste après le curseur sont repris plutôt que doublés.
 */
export function completeLink(text: string, start: number, cursor: number, label: string): { text: string; cursor: number } {
  const after = text.slice(cursor);
  const rest = after.startsWith("]]") ? after.slice(2) : after;
  const link = `[[${label}]]`;
  return { text: text.slice(0, start) + link + rest, cursor: start + link.length };
}

const firstName = (name: string) => name.trim().split(/\s+/)[0];

type PersonLite = { id: string; name: string };
type NoteLite = { id: string; title: string | null; text: string };

/**
 * Suggestions pour un lien en cours : personnes et notes dont le nom contient la saisie.
 * Ce qui commence par la saisie passe d'abord, puis les personnes, puis l'ordre alphabétique.
 */
export function suggestLinks(
  query: string,
  people: PersonLite[],
  notes: NoteLite[],
  { exclude, limit = 6 }: { exclude?: string; limit?: number } = {},
): LinkedItem[] {
  const q = normalize(query);
  const items: LinkedItem[] = [
    ...people.map((p) => ({ type: "person" as const, id: p.id, label: p.name })),
    ...notes
      .filter((n) => n.id !== exclude && (n.title?.trim() || n.text.trim()))
      .map((n) => ({ type: "note" as const, id: n.id, label: noteTitle(n) })),
  ];
  const rank = (i: LinkedItem) => {
    const l = normalize(i.label);
    if (q && !l.includes(q)) return -1;
    return (l.startsWith(q) ? 0 : 2) + (i.type === "person" ? 0 : 1);
  };
  return items
    .map((i) => ({ i, r: rank(i) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i.label.localeCompare(b.i.label, "fr"))
    .slice(0, limit)
    .map((x) => x.i);
}

/** Résout une cible [[...]] : personne (nom complet, puis prénom s'il est unique), puis note (titre). */
export function resolveLink(target: string, people: PersonLite[], notes: NoteLite[]): LinkedItem | null {
  const key = normalize(target);
  const byFirst = people.filter((p) => normalize(firstName(p.name)) === key);
  const person = people.find((p) => normalize(p.name) === key) ?? (byFirst.length === 1 ? byFirst[0] : undefined);
  if (person) return { type: "person", id: person.id, label: person.name };
  const note = notes.find((n) => normalize(noteTitle(n)) === key);
  return note ? { type: "note", id: note.id, label: noteTitle(note) } : null;
}
