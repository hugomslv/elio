// Notes et liens côté base : création, modification, rétroliens, graphe.
// La logique (quoi relier à quoi) vit dans links.ts ; ici on ne fait que lire et écrire.

import { z } from "zod";
import { db, unwrap, type Person } from "./db";
import { buildGraph, deducedTitle, firstName, nextTitle, normalize, noteTitle, planLinks, type Graph, type LinkRow, type NodeType, type NoteLite, type PersonLite, type Ref } from "./links";
import type { Ctx } from "./orchestrator";

export type NoteRow = {
  id: string;
  title: string | null;
  text: string;
  tags: string[];
  created_at: string;
  updated_at: string;
};

/** Un bout de note ou de personne, juste assez pour l'afficher dans une liste de liens. */
export type LinkedItem = { type: NodeType; id: string; label: string };

const NOTE_LIST = "id, title, text, tags, created_at, updated_at";

/** Les % et _ de ilike sont des jokers : on les neutralise dans ce qui vient de l'utilisateur. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Valeur de filtre PostgREST entre guillemets, pour que virgules et parenthèses ne cassent pas `.or()`. */
const quoted = (s: string) => `"${s.replace(/["\\]/g, (c) => `\\${c}`)}"`;

/**
 * L'identifiant d'une route /api/.../[id] : dernier segment de l'URL, ou null s'il n'a pas la forme d'un uuid
 * (la route répond alors 404, comme pour un élément qui n'existe pas).
 * (Le helper `route` ne transmet pas les params de Next ; on les lit ici sans toucher à api.ts.)
 */
export function idFromUrl(req: Request): string | null {
  const id = decodeURIComponent(new URL(req.url).pathname.split("/").filter(Boolean).at(-1) ?? "");
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

async function allPeople(ctx: Ctx): Promise<PersonLite[]> {
  return unwrap(await db().from("people").select("id, name, relations").eq("owner", ctx.userId));
}

/**
 * Toutes les notes, sans leur texte : le titre déduit est stocké (migration 007).
 * Filet pour une note encore sans titre (base pas encore migrée) : on lit son texte à part.
 */
async function allNotes(ctx: Ctx): Promise<NoteLite[]> {
  const notes = unwrap<NoteLite[]>(await db().from("notes").select("id, title").eq("owner", ctx.userId));
  const untitled = notes.filter((n) => !n.title?.trim()).map((n) => n.id);
  if (!untitled.length) return notes;
  const texts = unwrap<{ id: string; text: string }[]>(
    await db().from("notes").select("id, text").eq("owner", ctx.userId).in("id", untitled).neq("text", ""),
  );
  const byId = new Map(texts.map((t) => [t.id, t.text]));
  return notes.map((n) => (byId.has(n.id) ? { ...n, text: byId.get(n.id) } : n));
}

/** Une note restée vide (ni titre, ni texte, ni tags) et intouchée depuis ce délai est abandonnée (ELIO-16). */
export const ABANDONED_NOTE_MS = 24 * 60 * 60 * 1000;

/**
 * Supprime les notes vides abandonnées : l'app crée la note à l'ouverture de l'éditeur, et la jette en le quittant,
 * mais pas si elle est fermée de force. La suppression répète chaque condition : une note écrite entre-temps
 * (toute modification change updated_at) n'est jamais touchée. Renvoie les notes supprimées.
 */
export async function dropAbandonedNotes(ctx: Ctx, now = Date.now()): Promise<string[]> {
  const before = new Date(now - ABANDONED_NOTE_MS).toISOString();
  const candidates = unwrap<{ id: string; tags: string[] | null }[]>(
    await db().from("notes").select("id, tags").eq("owner", ctx.userId).is("title", null).eq("text", "").lt("updated_at", before),
  );
  const ids = candidates.filter((n) => !n.tags?.length).map((n) => n.id);
  if (!ids.length) return [];
  const gone = unwrap<{ id: string }[]>(
    await db().from("notes").delete().eq("owner", ctx.userId).in("id", ids).is("title", null).eq("text", "").lt("updated_at", before).select("id"),
  ).map((n) => n.id);
  // Une note vide ne cite rien et n'a pas de titre à citer : par sûreté, aucun lien ne reste vers elle.
  if (gone.length) unwrap(await db().from("links").delete().eq("owner", ctx.userId).eq("to_type", "note").in("to_id", gone).select("id"));
  return gone;
}

export async function listNotes(ctx: Ctx, q?: string | null): Promise<NoteRow[]> {
  await dropAbandonedNotes(ctx).catch((err: Error) => console.error("abandoned notes not dropped", ctx.userId, err.message));
  let query = db().from("notes").select(NOTE_LIST).eq("owner", ctx.userId);
  const term = q?.trim();
  if (term) {
    const like = quoted(`%${escapeLike(term)}%`);
    query = query.or(`title.ilike.${like},text.ilike.${like}`);
  }
  return unwrap(await query.order("updated_at", { ascending: false }).limit(200));
}

/**
 * Crée une note et la relie : [[...]] résolus, notes manquantes créées vides, personnes citées reliées.
 * Si un titre est donné et qu'une note vide de ce titre existe (créée par un lien), on la remplit.
 */
export async function createNote(ctx: Ctx, text: string, tags: string[] = [], title: string | null = null): Promise<NoteRow> {
  const cleanTitle = title?.trim() || null;
  const now = new Date().toISOString();
  if (cleanTitle) {
    const placeholder = unwrap<NoteRow[]>(
      await db().from("notes").select(NOTE_LIST).eq("owner", ctx.userId).eq("text", "").ilike("title", escapeLike(cleanTitle)).limit(1),
    ).at(0);
    const filled = placeholder && (await updateNote(ctx, placeholder.id, { text, tags }));
    if (filled) return filled;
  }
  const row = unwrap<NoteRow>(
    await db()
      .from("notes")
      .insert({ owner: ctx.userId, text, tags, title: cleanTitle ?? deducedTitle(text), updated_at: now })
      .select(NOTE_LIST)
      .single(),
  );
  await relink(ctx, row);
  return row;
}

/** Corps accepté par POST /api/notes et PATCH /api/notes/[id] (tous les champs facultatifs). */
export const notePatchSchema = z.object({
  text: z.string().max(20_000).optional(),
  title: z.string().max(200).nullable().optional(),
  tags: z.array(z.string().max(50)).max(30).optional(),
});
export type NotePatch = z.infer<typeof notePatchSchema>;

/** Lit et valide le corps JSON d'une requête de note ; null s'il est invalide. */
export async function readNotePatch(req: Request): Promise<NotePatch | null> {
  const parsed = notePatchSchema.safeParse(await req.json().catch(() => undefined));
  return parsed.success ? parsed.data : null;
}

/** Modifie une note de l'utilisateur ; null si elle n'existe pas (ou n'est pas à lui). */
export async function updateNote(ctx: Ctx, id: string, patch: NotePatch): Promise<NoteRow | null> {
  const changes: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.text !== undefined || patch.title !== undefined) {
    // Le titre stocké dépend de l'ancien titre et de l'ancien texte (voir nextTitle).
    const before = unwrap<{ title: string | null; text: string } | null>(
      await db().from("notes").select("title, text").eq("id", id).eq("owner", ctx.userId).maybeSingle(),
    );
    if (!before) return null;
    changes.title = nextTitle(before, patch);
  }
  if (patch.text !== undefined) changes.text = patch.text;
  if (patch.tags !== undefined) changes.tags = patch.tags;
  const row = unwrap<NoteRow | null>(
    await db().from("notes").update(changes).eq("id", id).eq("owner", ctx.userId).select(NOTE_LIST).maybeSingle(),
  );
  if (!row) return null;
  if (patch.text !== undefined) await relink(ctx, row);
  return row;
}

/** Supprime une note et ses liens ; false si elle n'existait pas. */
export async function deleteNote(ctx: Ctx, id: string): Promise<boolean> {
  const deleted = unwrap<{ id: string }[]>(await db().from("notes").delete().eq("id", id).eq("owner", ctx.userId).select("id"));
  if (!deleted.length) return false;
  unwrap(await db().from("links").delete().eq("owner", ctx.userId).eq("from_type", "note").eq("from_id", id).select("id"));
  unwrap(await db().from("links").delete().eq("owner", ctx.userId).eq("to_type", "note").eq("to_id", id).select("id"));
  return true;
}

type Known = { people: PersonLite[]; notes: NoteLite[] };

const loadKnown = async (ctx: Ctx): Promise<Known> => {
  const [people, notes] = await Promise.all([allPeople(ctx), allNotes(ctx)]);
  return { people, notes };
};

/**
 * Recalcule tous les liens sortants d'une note (on efface puis on réécrit).
 * `known` évite de recharger personnes et notes quand on relie plusieurs notes d'affilée ;
 * les notes créées pour des liens manquants y sont ajoutées.
 */
async function relink(ctx: Ctx, note: { id: string; text: string }, known?: Known): Promise<void> {
  const { people, notes } = known ?? (await loadKnown(ctx));
  const plan = planLinks(note, people, notes);
  const targets: Ref[] = [...plan.targets];
  if (plan.missing.length) {
    const created = unwrap<NoteLite[]>(
      await db()
        .from("notes")
        .insert(plan.missing.map((t) => ({ owner: ctx.userId, title: t, text: "", tags: [] })))
        .select("id, title"),
    );
    notes.push(...created);
    targets.push(...created.map((c) => ({ type: "note" as const, id: c.id })));
  }
  unwrap(await db().from("links").delete().eq("owner", ctx.userId).eq("from_type", "note").eq("from_id", note.id).select("id"));
  if (targets.length) {
    unwrap(
      await db()
        .from("links")
        .insert(targets.map((t) => ({ owner: ctx.userId, from_type: "note", from_id: note.id, to_type: t.type, to_id: t.id })))
        .select("id"),
    );
  }
}

/**
 * À la création d'une fiche personne : relie les notes écrites avant qui la citent (prénom, nom complet ou [[Nom]]).
 * Les candidates sont trouvées par ilike sur le prénom (le nom complet et [[Nom]] le contiennent),
 * puis seules celles qui pointent maintenant vers la personne sont réécrites. Renvoie leur nombre.
 */
export async function relinkPerson(ctx: Ctx, person: { id: string; name: string }): Promise<number> {
  const first = firstName(person.name);
  if (first.length < 2) return 0;
  const candidates = unwrap<{ id: string; text: string }[]>(
    await db().from("notes").select("id, text").eq("owner", ctx.userId).ilike("text", `%${escapeLike(first)}%`),
  );
  if (!candidates.length) return 0;
  const known = await loadKnown(ctx);
  let count = 0;
  for (const note of candidates) {
    const plan = planLinks(note, known.people, known.notes);
    if (!plan.targets.some((t) => t.type === "person" && t.id === person.id)) continue;
    await relink(ctx, note, known);
    count++;
  }
  return count;
}

/** Libellés des notes et personnes désignées, dans l'ordre donné ; les éléments disparus sont ignorés. */
async function labels(ctx: Ctx, refs: Ref[]): Promise<LinkedItem[]> {
  const ids = (type: NodeType) => [...new Set(refs.filter((r) => r.type === type).map((r) => r.id))];
  const [noteIds, personIds] = [ids("note"), ids("person")];
  const [notes, people] = await Promise.all([
    noteIds.length ? db().from("notes").select("id, title, text").eq("owner", ctx.userId).in("id", noteIds).then(unwrap<NoteLite[]>) : [],
    personIds.length ? db().from("people").select("id, name").eq("owner", ctx.userId).in("id", personIds).then(unwrap<PersonLite[]>) : [],
  ]);
  const label = new Map<string, string>([
    ...notes.map((n) => [`note:${n.id}`, noteTitle(n)] as const),
    ...people.map((p) => [`person:${p.id}`, p.name] as const),
  ]);
  return refs.flatMap((r) => {
    const l = label.get(`${r.type}:${r.id}`);
    return l ? [{ type: r.type, id: r.id, label: l }] : [];
  });
}

async function linksWhere(ctx: Ctx, side: "from" | "to", type: NodeType, id: string): Promise<LinkRow[]> {
  return unwrap(
    await db()
      .from("links")
      .select("from_type, from_id, to_type, to_id")
      .eq("owner", ctx.userId)
      .eq(`${side}_type`, type)
      .eq(`${side}_id`, id),
  );
}

export type NoteDetail = NoteRow & { displayTitle: string; backlinks: LinkedItem[]; outgoing: LinkedItem[] };

export async function getNote(ctx: Ctx, id: string): Promise<NoteDetail | null> {
  const note = unwrap<NoteRow | null>(await db().from("notes").select(NOTE_LIST).eq("id", id).eq("owner", ctx.userId).maybeSingle());
  if (!note) return null;
  const [incoming, outgoing] = await Promise.all([linksWhere(ctx, "to", "note", id), linksWhere(ctx, "from", "note", id)]);
  const [backlinks, out] = await Promise.all([
    labels(ctx, incoming.map((l) => ({ type: l.from_type, id: l.from_id }))),
    labels(ctx, outgoing.map((l) => ({ type: l.to_type, id: l.to_id }))),
  ]);
  return { ...note, displayTitle: noteTitle(note), backlinks, outgoing: out };
}

export type PersonDetail = Person & {
  notes: (NoteRow & { displayTitle: string })[];
  related: { id: string; name: string; type: string }[];
};

export async function getPerson(ctx: Ctx, id: string): Promise<PersonDetail | null> {
  const person = unwrap<Person | null>(await db().from("people").select("*").eq("id", id).eq("owner", ctx.userId).maybeSingle());
  if (!person) return null;
  const [noteIds, people] = await Promise.all([notesLinkedTo(ctx, [id]), allPeople(ctx)]);
  const notes = noteIds.length
    ? unwrap<NoteRow[]>(
        await db().from("notes").select(NOTE_LIST).eq("owner", ctx.userId).in("id", noteIds).order("updated_at", { ascending: false }),
      )
    : [];
  const related = person.relations.flatMap((r) => {
    const other = people.find((p) => normalize(p.name) === normalize(r.name));
    return other ? [{ id: other.id, name: other.name, type: r.type }] : [];
  });
  return { ...person, notes: notes.map((n) => ({ ...n, displayTitle: noteTitle(n) })), related };
}

/** Identifiants des notes qui pointent vers ces personnes (par [[...]] ou par simple mention). */
export async function notesLinkedTo(ctx: Ctx, personIds: string[]): Promise<string[]> {
  if (!personIds.length) return [];
  const rows = unwrap<{ from_id: string }[]>(
    await db()
      .from("links")
      .select("from_id")
      .eq("owner", ctx.userId)
      .eq("from_type", "note")
      .eq("to_type", "person")
      .in("to_id", personIds),
  );
  return [...new Set(rows.map((r) => r.from_id))];
}

export async function graph(ctx: Ctx): Promise<Graph> {
  const [people, notes, links] = await Promise.all([
    allPeople(ctx),
    allNotes(ctx),
    db().from("links").select("from_type, from_id, to_type, to_id").eq("owner", ctx.userId).then(unwrap<LinkRow[]>),
  ]);
  return buildGraph(people, notes, links);
}
