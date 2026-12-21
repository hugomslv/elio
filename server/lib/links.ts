// Logique pure des notes façon Obsidian : titres, liens [[...]], mentions de personnes, graphe.
// Aucun appel réseau ici : tout est testé dans tests/links.test.ts.

export type NodeType = "note" | "person";
export type Ref = { type: NodeType; id: string };
export type LinkRow = { from_type: NodeType; from_id: string; to_type: NodeType; to_id: string };

export type PersonLite = { id: string; name: string; relations?: { name: string; type: string }[] };
/** `text` peut manquer : le titre déduit est stocké en base, la résolution des liens n'a pas besoin du texte. */
export type NoteLite = { id: string; title: string | null; text?: string };

const TITLE_MAX = 80;

/** Minuscules, sans accents, espaces normalisés : « Élodie  Müller » -> « elodie muller ». */
export function normalize(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Titre déduit du texte : la première ligne non vide, sans # ni crochets, coupée à 80 caractères ; null si rien.
 * Même règle que la migration 007 qui l'a calculé pour les anciennes notes.
 */
export function deducedTitle(text: string): string | null {
  const line = text.split("\n").map((l) => l.trim()).find(Boolean);
  if (!line) return null;
  const clean = line
    .replace(/^#+\s*/, "")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .trim();
  if (!clean) return null;
  // Compté en caractères (points de code), comme char_length/left dans la migration 007 : sinon un emoji
  // compterait double ici et le titre stocké ne serait plus reconnu comme déduit par nextTitle.
  const chars = [...clean];
  return chars.length > TITLE_MAX ? `${chars.slice(0, TITLE_MAX - 1).join("").trimEnd()}…` : clean;
}

/** Titre affiché : le titre s'il existe, sinon celui déduit du texte. */
export function noteTitle(n: { title: string | null; text?: string }): string {
  return n.title?.trim() || deducedTitle(n.text ?? "") || "Sans titre";
}

/**
 * Titre à stocker après une modification. Un titre choisi (différent de l'actuel) est gardé ;
 * un titre vide est remplacé par celui déduit du texte. Un titre qui avait été déduit suit la première ligne
 * quand le texte change ; un titre choisi à la main, lui, ne bouge pas.
 */
export function nextTitle(before: { title: string | null; text: string }, patch: { title?: string | null; text?: string }): string | null {
  const text = patch.text ?? before.text;
  const asked = patch.title === undefined ? undefined : patch.title?.trim() || null;
  if (asked !== undefined && asked !== before.title) return asked ?? deducedTitle(text);
  const wasDeduced = before.title === null || (before.text !== "" && before.title === deducedTitle(before.text));
  return wasDeduced ? deducedTitle(text) : before.title;
}

export type WikiLink = { target: string; alias: string | null };

/** Extrait les [[Cible]] et [[Cible|alias]] d'un texte, sans doublons (même cible normalisée). */
export function extractWikiLinks(text: string): WikiLink[] {
  const seen = new Set<string>();
  const out: WikiLink[] = [];
  for (const m of text.matchAll(/\[\[([^\[\]\n]+?)\]\]/g)) {
    const [rawTarget, ...rest] = m[1].split("|");
    // [[Note#Section]] pointe vers la note entière, comme dans Obsidian.
    const target = rawTarget.split("#")[0].trim();
    if (!target) continue;
    const key = normalize(target);
    if (seen.has(key)) continue;
    seen.add(key);
    const alias = rest.join("|").trim();
    out.push({ target, alias: alias || null });
  }
  return out;
}

/** Prénom : le premier mot du nom. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0];
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Vrai si `word` apparaît comme mot entier (lettres Unicode) et avec la même casse. */
function hasWord(text: string, word: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(word)}(?![\\p{L}\\p{N}])`, "u").test(text);
}

/**
 * Personnes citées sans crochets : nom complet, ou prénom exact en mot entier.
 * La casse compte (« Pierre » relie, « pierre » non) et un prénom porté par
 * plusieurs fiches n'est relié que si le nom complet est écrit.
 */
export function detectMentions(text: string, people: PersonLite[]): string[] {
  const plain = text.replace(/\[\[[^\]]*\]\]/g, " ");
  const byFirst = new Map<string, number>();
  for (const p of people) byFirst.set(firstName(p.name), (byFirst.get(firstName(p.name)) ?? 0) + 1);
  const ids: string[] = [];
  for (const p of people) {
    const first = firstName(p.name);
    if (first.length < 2) continue;
    if (hasWord(plain, p.name.trim()) || (byFirst.get(first) === 1 && hasWord(plain, first))) ids.push(p.id);
  }
  return ids;
}

/** Résout une cible [[...]] : personne (nom complet, puis prénom s'il est unique), puis note (titre). */
export function resolveTarget(target: string, people: PersonLite[], notes: NoteLite[]): Ref | null {
  const key = normalize(target);
  const person =
    people.find((p) => normalize(p.name) === key) ??
    single(people.filter((p) => normalize(firstName(p.name)) === key));
  if (person) return { type: "person", id: person.id };
  const note = notes.find((n) => normalize(noteTitle(n)) === key);
  return note ? { type: "note", id: note.id } : null;
}

const single = <T>(xs: T[]): T | undefined => (xs.length === 1 ? xs[0] : undefined);

export type LinkPlan = {
  /** Cibles existantes vers lesquelles la note pointe. */
  targets: Ref[];
  /** Titres de notes à créer vides (lien vers une note qui n'existe pas encore). */
  missing: string[];
};

/** Calcule tous les liens sortants d'une note : [[...]] résolus + mentions automatiques. */
export function planLinks(note: { id: string | null; text: string }, people: PersonLite[], notes: NoteLite[]): LinkPlan {
  const targets: Ref[] = [];
  const missing: string[] = [];
  const add = (r: Ref) => {
    if (r.type === "note" && r.id === note.id) return;
    if (!targets.some((t) => t.type === r.type && t.id === r.id)) targets.push(r);
  };
  for (const { target } of extractWikiLinks(note.text)) {
    const ref = resolveTarget(target, people, notes);
    if (ref) add(ref);
    else missing.push(target);
  }
  for (const id of detectMentions(note.text, people)) add({ type: "person", id });
  return { targets, missing };
}

export type GraphNode = { id: string; type: NodeType; label: string; weight: number };
export type GraphEdge = { from: string; to: string; kind: "link" | "relation" };
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] };

/**
 * Graphe complet : personnes, notes, liens et relations entre personnes.
 * Les relations sont écrites des deux côtés en base : on n'en garde qu'une arête.
 * `weight` = nombre d'arêtes touchant le nœud.
 */
export function buildGraph(people: PersonLite[], notes: NoteLite[], links: LinkRow[]): Graph {
  const nodes = new Map<string, GraphNode>();
  for (const p of people) nodes.set(p.id, { id: p.id, type: "person", label: p.name, weight: 0 });
  for (const n of notes) nodes.set(n.id, { id: n.id, type: "note", label: noteTitle(n), weight: 0 });

  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const push = (from: string, to: string, kind: GraphEdge["kind"]) => {
    if (from === to || !nodes.has(from) || !nodes.has(to)) return;
    const key = kind === "relation" ? `${kind}:${[from, to].sort().join(":")}` : `${kind}:${from}:${to}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ from, to, kind });
    nodes.get(from)!.weight++;
    nodes.get(to)!.weight++;
  };

  for (const l of links) push(l.from_id, l.to_id, "link");
  const byName = new Map(people.map((p) => [normalize(p.name), p.id]));
  for (const p of people) {
    for (const r of p.relations ?? []) {
      const other = byName.get(normalize(r.name));
      if (other) push(p.id, other, "relation");
    }
  }
  return { nodes: [...nodes.values()], edges };
}
