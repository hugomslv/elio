import { HttpError, route } from "@/lib/api";
import { gmailOn } from "@/lib/gmailSwitch";
import { sendDraft } from "@/lib/mail";
import { idAfter } from "@/lib/mail-views";

/**
 * Le seul endroit où Elio envoie un mail : après validation explicite dans l'app.
 * Le corps doit contenir `{ "confirm": true }`, pour qu'aucun appel par erreur n'envoie quoi que ce soit.
 */
export const POST = route(async (ctx, req) => {
  const id = idAfter(req, "drafts");
  const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== true) throw new HttpError(400, "Confirmation requise pour envoyer ce mail");
  if (!ctx.google || !gmailOn(ctx.profile)) throw new HttpError(409, "Connecte Gmail dans les réglages pour envoyer des réponses.");
  let sent;
  try {
    sent = id ? await sendDraft(ctx, id) : null;
  } catch (err) {
    console.error("draft send failed", ctx.userId, (err as Error).message);
    throw new HttpError(502, "Gmail n'a pas pu envoyer ce mail. Il est toujours là, réessaie dans un instant.");
  }
  if (!sent) throw new HttpError(404, "brouillon introuvable ou déjà envoyé");
  return { ok: true, id: sent.id, sentAt: new Date().toISOString() };
});
