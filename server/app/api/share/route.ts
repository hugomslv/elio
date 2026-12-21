// POST /api/share : un message, une capture ou un lien partagé depuis iOS (ELIO-19).
// Corps JSON : { text?, url?, note?, images?: [{ data: base64 }] }. Réponse : { source, saved, reply, draft }.

import { HttpError, route } from "@/lib/api";
import { requireAccess } from "@/lib/billing";
import { handleShare } from "@/lib/share";
import { parseShareInput, SHARE_LIMITS, ShareInputError } from "@/lib/share-core";
import { checkLimits, limitsFromEnv, loadUsageState } from "@/lib/usage";

export const maxDuration = 60;

const TOO_BIG = "Ce partage est trop lourd. Réessaie avec une seule capture.";

async function readBody(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length") ?? 0) > SHARE_LIMITS.maxBodyBytes) throw new HttpError(413, TOO_BIG);
  const raw = await req.text();
  if (raw.length > SHARE_LIMITS.maxBodyBytes) throw new HttpError(413, TOO_BIG);
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, "Contenu partagé illisible.");
  }
}

export const POST = route(async (ctx, req) => {
  requireAccess(ctx.profile);
  const limit = checkLimits(await loadUsageState(ctx.userId), limitsFromEnv());
  if (!limit.ok) throw new HttpError(429, limit.message);
  let input;
  try {
    input = parseShareInput(await readBody(req));
  } catch (err) {
    if (err instanceof ShareInputError) throw new HttpError(err.status, err.message);
    throw err;
  }
  return await handleShare(ctx, input);
});
