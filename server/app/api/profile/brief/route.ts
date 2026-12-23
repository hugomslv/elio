import { HttpError, route } from "@/lib/api";
import { BriefPatch, BriefRefusal, briefView, saveBrief } from "@/lib/brief";
import { firstIssue } from "@/lib/profile";

/** Ville et trajet habituel, pour la météo et le train du brief du matin (ELIO-55). */
export const GET = route(async (ctx) => briefView(ctx.profile));

/** Change la ville et/ou le trajet : { homePlace?, commuteFrom?, commuteTo? } ; null ou "" efface. */
export const PATCH = route(async (ctx, req) => {
  const body = await req.json().catch(() => {
    throw new HttpError(400, "Corps de requête JSON attendu");
  });
  const parsed = BriefPatch.safeParse(body);
  if (!parsed.success) throw new HttpError(400, firstIssue(parsed.error));
  try {
    return briefView(await saveBrief(ctx, parsed.data));
  } catch (err) {
    if (err instanceof BriefRefusal) throw new HttpError(err.status, err.message);
    throw err;
  }
});
