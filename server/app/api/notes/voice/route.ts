// POST /api/notes/voice { text } : une note dictée (ELIO-28). Claude la remet au propre, trouve le titre,
// les liens vers les personnes et notes existantes, et les tags. Réponse : la note créée, avec ses liens.

import { HttpError, route } from "@/lib/api";
import { requireAccess } from "@/lib/billing";
import { checkLimits, limitsFromEnv, loadUsageState } from "@/lib/usage";
import { saveVoiceNote, VoiceNoteBody } from "@/lib/voiceNote";

export const maxDuration = 60;

export const POST = route(async (ctx, req) => {
  const body = VoiceNoteBody.safeParse(await req.json().catch(() => undefined));
  if (!body.success) throw new HttpError(400, "Note vide ou trop longue (10 000 caractères au plus).");
  requireAccess(ctx.profile);
  const limit = checkLimits(await loadUsageState(ctx.userId), limitsFromEnv());
  if (!limit.ok) throw new HttpError(429, limit.message);
  return saveVoiceNote(ctx, body.data.text);
});
