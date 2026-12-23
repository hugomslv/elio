// Un message pour Elio, tel que POST /api/message le traite. Partagé avec le tableau de bord web (ELIO-32).

import { HttpError } from "./api";
import { requireAccess } from "./billing";
import { handleMessageDetailed, type Ctx } from "./orchestrator";
import { summarizeSaved } from "./share-core";
import { checkLimits, limitsFromEnv, loadUsageState } from "./usage";

/** Réponse : { reply, saved } ; `saved` liste ce qu'Elio a rangé (récapitulatif de l'introduction, ELIO-37). */
export async function answerMessage(ctx: Ctx, req: Request) {
  requireAccess(ctx.profile);
  const limit = checkLimits(await loadUsageState(ctx.userId), limitsFromEnv());
  if (!limit.ok) throw new HttpError(429, limit.message);
  const { text } = (await req.json()) as { text?: string };
  if (!text?.trim()) throw new Error("message vide");
  const { reply, done } = await handleMessageDetailed(ctx, text.trim());
  return { reply, saved: summarizeSaved(done) };
}
