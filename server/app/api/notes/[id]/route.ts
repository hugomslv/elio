import { route } from "@/lib/api";
import { deleteNote, getNote, idFromUrl, updateNote, type NotePatch } from "@/lib/notes";

/** La note, ses rétroliens (qui pointe vers elle) et ses liens sortants. */
export const GET = route(async (ctx, req) => {
  const note = await getNote(ctx, idFromUrl(req));
  if (!note) throw new Error("note introuvable");
  return note;
});

export const PATCH = route(async (ctx, req) => {
  const body = (await req.json()) as NotePatch;
  return updateNote(ctx, idFromUrl(req), { text: body.text, title: body.title, tags: body.tags });
});

export const DELETE = route(async (ctx, req) => {
  await deleteNote(ctx, idFromUrl(req));
  return { ok: true };
});
