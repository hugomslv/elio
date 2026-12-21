import { route } from "@/lib/api";
import { createNote, listNotes } from "@/lib/notes";

/** Liste des notes, les plus récentes d'abord. `?q=` cherche dans le titre et le texte. */
export const GET = route((ctx, req) => listNotes(ctx, new URL(req.url).searchParams.get("q")));

export const POST = route(async (ctx, req) => {
  const body = (await req.json()) as { text?: string; title?: string | null; tags?: string[] };
  return createNote(ctx, body.text ?? "", body.tags ?? [], body.title ?? null);
});
