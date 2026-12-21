import { HttpError, route } from "@/lib/api";
import { createNote, listNotes, readNotePatch } from "@/lib/notes";

/** Liste des notes, les plus récentes d'abord. `?q=` cherche dans le titre et le texte. */
export const GET = route((ctx, req) => listNotes(ctx, new URL(req.url).searchParams.get("q")));

export const POST = route(async (ctx, req) => {
  const body = await readNotePatch(req);
  if (!body) throw new HttpError(400, "note invalide");
  return createNote(ctx, body.text ?? "", body.tags ?? [], body.title ?? null);
});
