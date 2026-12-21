// Notes et liens côté base : création, modification, rétroliens, graphe.
// La logique (quoi relier à quoi) vit dans links.ts ; ici on ne fait que lire et écrire.

import { z } from "zod";
import { db, unwrap, type Person } from "./db";
import { buildGraph, normalize, noteTitle, planLinks, type Graph, type LinkRow, type NodeType, type NoteLite, type PersonLite, type Ref } from "./links";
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

async function allNotes(ctx: Ctx): Promise<NoteLite[]> {
  return unwrap(await db().from("notes").select("id, title, text").eq("owner", ctx.userId));
}

export async function listNotes(ctx: Ctx, q?: string | null): Promise<NoteRow[]> {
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
      .insert({ owner: ctx.userId, text, tags, title: cleanTitle, updated_at: now })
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
  if (patch.text !== undefined) changes.text = patch.text;
  if (patch.title !== undefined) changes.title = patch.title?.trim() || null;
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

/** Recalcule tous les liens sortants d'une note (on efface puis on réécrit). */
async function relink(ctx: Ctx, note: NoteRow): Promise<void> {
  const [people, notes] = await Promise.all([allPeople(ctx), allNotes(ctx)]);
  const plan = planLinks(note, people, notes);
  const targets: Ref[] = [...plan.targets];
  if (plan.missing.length) {
    const created = unwrap<{ id: string }[]>(
      await db()
        .from("notes")
        .insert(plan.missing.map((t) => ({ owner: ctx.userId, title: t, text: "", tags: [] })))
        .select("id"),
    );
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
