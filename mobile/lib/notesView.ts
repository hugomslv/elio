// Logique pure des écrans Notes, Note et Graphe (maquettes v2, ELIO-45) :
// liens d'une carte, filtres de la liste, résumé « Rangé tout seul », groupes et filtres du graphe.

import { normalize, resolveLink, splitSegments } from "./noteText";
import type { LinkedItem } from "./types";

type PersonLite = { id: string; name: string };
type NoteLite = { id: string; title: string | null; text: string };

/** Un [[lien]] d'une note, tel qu'écrit, et ce vers quoi il pointe (null si la cible n'existe pas encore). */
export type CardLink = { label: string; target: string; item: LinkedItem | null };

/** Les liens d'une note, dans l'ordre du texte, sans doublon (même cible écrite deux fois). */
export function noteLinks(text: string, people: PersonLite[], notes: NoteLite[]): CardLink[] {
  const seen = new Set<string>();
  const out: CardLink[] = [];
  for (const s of splitSegments(text)) {
    if (s.kind !== "link") continue;
    const key = normalize(s.target);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label: s.label, target: s.target, item: resolveLink(s.target, people, notes) });
  }
  return out;
}

/** Vrai si la note cite au moins une personne qui a une fiche. */
export function mentionsPerson(text: string, people: PersonLite[]): boolean {
  return noteLinks(text, people, []).some((l) => l.item?.type === "person");
}

/** Filtre de la liste des notes : toutes, celles qui citent quelqu'un, ou un tag. */
export const NOTES_ALL = "__all";
export const NOTES_PEOPLE = "__people";

/** Libellé d'un tag dans une puce : première lettre en capitale (« idée » → « Idée »). */
export function tagLabel(tag: string): string {
  return tag ? tag[0].toLocaleUpperCase("fr") + tag.slice(1) : tag;
}

/** Puces de filtre de la liste : Toutes, Personnes (si une note cite quelqu'un), puis les tags. */
export function noteFilterOptions(hasPeople: boolean, tags: string[]): { value: string; label: string }[] {
  return [
    { value: NOTES_ALL, label: "Toutes" },
    ...(hasPeople ? [{ value: NOTES_PEOPLE, label: "Personnes" }] : []),
    ...tags.map((t) => ({ value: t, label: tagLabel(t) })),
  ];
}

/** La note passe-t-elle le filtre choisi ? */
export function matchesNoteFilter(note: { text: string; tags: string[] }, filter: string, people: PersonLite[]): boolean {
  if (filter === NOTES_ALL) return true;
  if (filter === NOTES_PEOPLE) return mentionsPerson(note.text, people);
  return note.tags.includes(filter);
}

/** Liste lisible : « Maya », « Maya et Neil », « Maya, Neil et Leyla ». */
export function frenchList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} et ${items.at(-1)}`;
}

/** Une ligne du bloc « Rangé tout seul » d'une note : ce qu'Elio a relié. */
export type FiledLine =
  | { kind: "people"; people: LinkedItem[] }
  | { kind: "note"; note: LinkedItem }
  | { kind: "tags"; tags: string[] };

/** Ce que la note a relié : les fiches des personnes citées (une ligne), chaque note liée, puis les tags. */
export function filedLines(outgoing: LinkedItem[], tags: string[]): FiledLine[] {
  const people = outgoing.filter((l) => l.type === "person");
  const notes = outgoing.filter((l) => l.type === "note");
  return [
    ...(people.length ? [{ kind: "people" as const, people }] : []),
    ...notes.map((note) => ({ kind: "note" as const, note })),
    ...(tags.length ? [{ kind: "tags" as const, tags }] : []),
  ];
}

// ---------- Graphe : groupes et filtres

/** Groupe d'un nœud du graphe : les personnes, l'école, les projets, ou le reste (sans titre de groupe). */
export type GraphGroup = "people" | "school" | "projects" | "other";
export type GraphGroupFilter = "all" | Exclude<GraphGroup, "other">;

export const GROUP_TITLES: Record<Exclude<GraphGroup, "other">, string> = {
  people: "Personnes",
  school: "École",
  projects: "Projets",
};

/** Mots (sans accents) qui rangent une note à l'école ou dans les projets, d'après ses tags puis son titre. */
const SCHOOL = /\b(ecole|cours|exam\w*|revisions?|reviser|devoirs?|td|tp|apprentissage|cfc|matu\w*|chapitre|module|epreuves?|maths?)\b/;
const PROJECTS = /\b(projets?|idees?|business|app|startup|entreprise|clients?)\b/;

/** Range une note : tags d'abord (Elio les choisit aux notes dictées), puis le titre ; sinon « other ». */
export function noteGroup(note: { title: string; tags: string[] }): Exclude<GraphGroup, "people"> {
  const tags = normalize(note.tags.join(" "));
  if (SCHOOL.test(tags)) return "school";
  if (PROJECTS.test(tags)) return "projects";
  const title = normalize(note.title);
  if (SCHOOL.test(title)) return "school";
  if (PROJECTS.test(title)) return "projects";
  return "other";
}

/** Groupe de chaque nœud ; les tags viennent de la liste des notes (le graphe ne les donne pas). */
export function graphGroups(
  nodes: { id: string; type: "note" | "person"; label: string }[],
  tagsById: Map<string, string[]>,
): Map<string, GraphGroup> {
  return new Map(
    nodes.map((n) => [n.id, n.type === "person" ? "people" : noteGroup({ title: n.label, tags: tagsById.get(n.id) ?? [] })]),
  );
}

/** Ne garde que les nœuds d'un groupe (et les liens entre eux) ; « all » garde tout. */
export function filterGraphByGroup<N extends { id: string }, E extends { from: string; to: string }>(
  graph: { nodes: N[]; edges: E[] },
  groups: Map<string, GraphGroup>,
  filter: GraphGroupFilter,
): { nodes: N[]; edges: E[] } {
  if (filter === "all") return graph;
  const nodes = graph.nodes.filter((n) => groups.get(n.id) === filter);
  const ids = new Set(nodes.map((n) => n.id));
  return { nodes, edges: graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to)) };
}

/** Puces de filtre du graphe : Tout, puis seulement les groupes qui ont des nœuds. */
export function graphFilterOptions(groups: Map<string, GraphGroup>): { value: GraphGroupFilter; label: string }[] {
  const present = new Set(groups.values());
  return [
    { value: "all", label: "Tout" },
    ...(["people", "school", "projects"] as const).filter((g) => present.has(g)).map((g) => ({ value: g, label: GROUP_TITLES[g] })),
  ];
}

/**
 * Point d'ancrage de chaque groupe, autour duquel la disposition rassemble ses nœuds :
 * personnes en haut à gauche, projets à droite, école en bas, le reste au centre (comme la maquette).
 */
export function groupAnchor(group: GraphGroup, spread: number): { x: number; y: number } {
  switch (group) {
    case "people":
      return { x: -spread, y: -spread * 0.6 };
    case "projects":
      return { x: spread, y: -spread * 0.3 };
    case "school":
      return { x: spread * 0.3, y: spread };
    default:
      return { x: 0, y: 0 };
  }
}

/**
 * Position du titre de chaque groupe (en coordonnées du graphe) : au-dessus du coin haut gauche
 * de ses nœuds ; seulement pour les groupes d'au moins `min` nœuds.
 */
export function groupTitlePositions(
  nodes: { id: string }[],
  positions: Map<string, { x: number; y: number }>,
  groups: Map<string, GraphGroup>,
  min = 2,
): { group: Exclude<GraphGroup, "other">; x: number; y: number }[] {
  const boxes = new Map<Exclude<GraphGroup, "other">, { minX: number; minY: number; n: number }>();
  for (const node of nodes) {
    const g = groups.get(node.id);
    const p = positions.get(node.id);
    if (!g || g === "other" || !p) continue;
    const b = boxes.get(g) ?? { minX: Infinity, minY: Infinity, n: 0 };
    boxes.set(g, { minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), n: b.n + 1 });
  }
  return [...boxes.entries()].filter(([, b]) => b.n >= min).map(([group, b]) => ({ group, x: b.minX - 12, y: b.minY - 30 }));
}

/** Pour la carte du nœud choisi : nombre de liens, et combien de notes parmi ses voisins. */
export function nodeStats(
  graph: { nodes: { id: string; type: "note" | "person" }[]; edges: { from: string; to: string }[] },
  id: string,
): { links: number; notes: number } {
  const neighbours = new Set<string>();
  let links = 0;
  for (const e of graph.edges) {
    if (e.from !== id && e.to !== id) continue;
    links++;
    neighbours.add(e.from === id ? e.to : e.from);
  }
  const notes = graph.nodes.filter((n) => n.type === "note" && neighbours.has(n.id)).length;
  return { links, notes };
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** « 5 liens · 3 notes », « 1 lien », « Aucun lien ». */
export function nodeStatsLabel({ links, notes }: { links: number; notes: number }): string {
  if (!links) return "Aucun lien";
  return notes ? `${plural(links, "lien", "liens")} · ${plural(notes, "note", "notes")}` : plural(links, "lien", "liens");
}

/** « 38 notes · 64 liens » au-dessus du titre du graphe. */
export function graphCountLabel(graph: { nodes: { type: "note" | "person" }[]; edges: unknown[] }): string {
  const notes = graph.nodes.filter((n) => n.type === "note").length;
  return `${plural(notes, "note", "notes")} · ${plural(graph.edges.length, "lien", "liens")}`;
}

// ---------- Dictée : repli quand Elio ne peut pas ranger la note

/**
 * Faut-il garder la dictée telle quelle (POST /api/notes) quand POST /api/notes/voice échoue avec ce statut ?
 * Oui si Elio ne peut pas la ranger : compte sans accès (402), limite (429), panne ou délai dépassé côté serveur (5xx).
 * Non sinon : hors ligne (0) ou session expirée (401), l'enregistrement brut échouerait aussi ;
 * une autre erreur 4xx est montrée telle quelle, la dictée reste dans le champ.
 */
export function keepDictationRaw(status: number): boolean {
  return status === 402 || status === 429 || status >= 500;
}

/** Bandeau de la note quand la dictée a été gardée telle quelle, selon le statut renvoyé par Elio. */
export function keptRawNotice(status: number): string {
  if (status === 402) return "Elio n'est pas disponible sur ton compte : il n'a pas rangé cette note. Elle est enregistrée telle quelle.";
  if (status === 429) return "Limite du moment atteinte : Elio n'a pas rangé cette note. Elle est enregistrée telle quelle.";
  return "Elio n'a pas pu ranger cette note. Elle est enregistrée telle quelle.";
}
