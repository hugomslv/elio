import { HttpError, route } from "@/lib/api";
import { requireAccess } from "@/lib/billing";
import { handleMessage } from "@/lib/orchestrator";
import { checkLimits, limitsFromEnv, loadUsageState } from "@/lib/usage";

export const maxDuration = 60;

export const POST = route(async (ctx, req) => {
  requireAccess(ctx.profile);
  const limit = checkLimits(await loadUsageState(ctx.userId), limitsFromEnv());
  if (!limit.ok) throw new HttpError(429, limit.message);
  const { text } = (await req.json()) as { text?: string };
  if (!text?.trim()) throw new Error("message vide");
  return { reply: await handleMessage(ctx, text.trim()) };
});
