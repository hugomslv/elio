import { HttpError, route } from "@/lib/api";
import { saveWebConsent } from "@/lib/aiConsent";
import { AI_CONSENT_VERSION, webConsent } from "@/lib/aiConsent-core";
import { sameOrigin } from "@/lib/googleOAuth";

/** Accord pour l'IA du tableau de bord web (ELIO-32) : lu, donné ou retiré. */
export const GET = route(async (ctx) => ({ version: AI_CONSENT_VERSION, consent: webConsent(ctx.profile.settings) }));

/** { version } : la version lue par la personne. Une ancienne page ouverte ne peut pas accepter un texte qui a changé. */
export const POST = route(async (ctx, req) => {
  if (!sameOrigin(req)) throw new HttpError(403, "Demande refusée : elle ne vient pas d'Elio.");
  const { version } = (await req.json().catch(() => ({}))) as { version?: unknown };
  if (version !== AI_CONSENT_VERSION) throw new HttpError(409, "La page a changé : recharge-la et relis avant d'accepter.");
  return { consent: webConsent((await saveWebConsent(ctx.userId, true)).settings) };
});

export const DELETE = route(async (ctx, req) => {
  if (!sameOrigin(req)) throw new HttpError(403, "Demande refusée : elle ne vient pas d'Elio.");
  await saveWebConsent(ctx.userId, false);
  return { consent: null };
});
