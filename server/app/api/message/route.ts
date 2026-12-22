import { HttpError, route } from "@/lib/api";
import { requireAccess } from "@/lib/billing";
import { handleMessageDetailed } from "@/lib/orchestrator";
import { summarizeSaved } from "@/lib/share-core";
import { checkLimits, limitsFromEnv, loadUsageState } from "@/lib/usage";

export const maxDuration = 60;

// Réponse : { reply, saved } ; `saved` liste ce qu'Elio a rangé (récapitulatif de l'introduction, ELIO-37).
export const POST = route(async (ctx, req) => {
  requireAccess(ctx.profile);
  const limit = checkLimits(await loadUsageState(ctx.userId), limitsFromEnv());
  if (!limit.ok) throw new HttpError(429, limit.message);
  const { text } = (await req.json()) as { text?: string };
  if (!text?.trim()) throw new Error("message vide");
  const { reply, done } = await handleMessageDetailed(ctx, text.trim());
  return { reply, saved: summarizeSaved(done) };
});
