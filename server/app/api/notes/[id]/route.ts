import { HttpError, route } from "@/lib/api";
import { deleteNote, getNote, idFromUrl, readNotePatch, updateNote } from "@/lib/notes";

const notFound = () => new HttpError(404, "note introuvable");

/** La note, ses rétroliens (qui pointe vers elle) et ses liens sortants. */
export const GET = route(async (ctx, req) => {
  const id = idFromUrl(req);
  const note = id && (await getNote(ctx, id));
  if (!note) throw notFound();
  return note;
});

export const PATCH = route(async (ctx, req) => {
  const id = idFromUrl(req);
  if (!id) throw notFound();
  const patch = await readNotePatch(req);
  if (!patch) throw new HttpError(400, "note invalide");
  const note = await updateNote(ctx, id, patch);
  if (!note) throw notFound();
  return note;
});

export const DELETE = route(async (ctx, req) => {
  const id = idFromUrl(req);
  if (!id || !(await deleteNote(ctx, id))) throw notFound();
  return { ok: true };
});
