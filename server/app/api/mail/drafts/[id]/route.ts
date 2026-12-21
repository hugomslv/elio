import { HttpError, route } from "@/lib/api";
import { discardDraft, updateDraft } from "@/lib/mail";
import { DraftPatch, idAfter } from "@/lib/mail-views";
import { firstIssue } from "@/lib/profile";

/** Modifie l'objet ou le texte d'une réponse pas encore envoyée. */
export const PATCH = route(async (ctx, req) => {
  const id = idAfter(req, "drafts");
  const body = await req.json().catch(() => {
    throw new HttpError(400, "Corps de requête JSON attendu");
  });
  const parsed = DraftPatch.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstIssue(parsed.error));
  const draft = id ? await updateDraft(ctx, id, parsed.data) : null;
  if (!draft) throw new HttpError(404, "brouillon introuvable ou déjà envoyé");
  return draft;
});

/** Jette une réponse proposée : rien n'est envoyé. */
export const DELETE = route(async (ctx, req) => {
  const id = idAfter(req, "drafts");
  if (!id || !(await discardDraft(ctx, id))) throw new HttpError(404, "brouillon introuvable ou déjà envoyé");
  return { ok: true };
});
