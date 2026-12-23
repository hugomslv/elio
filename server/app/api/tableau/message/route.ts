import { HttpError, route } from "@/lib/api";
import { webConsent } from "@/lib/aiConsent-core";
import { sameOrigin } from "@/lib/googleOAuth";
import { answerMessage } from "@/lib/message";

export const maxDuration = 60;

/**
 * « Parle à Elio » du tableau de bord web (ELIO-32) : comme POST /api/message, mais refusé tant que l'accord
 * pour l'IA n'a pas été donné sur le site (l'accord de l'app reste sur le téléphone, le serveur ne le voit pas).
 */
export const POST = route(async (ctx, req) => {
  if (!sameOrigin(req)) throw new HttpError(403, "Demande refusée : elle ne vient pas d'Elio.");
  if (!webConsent(ctx.profile.settings)) {
    throw new HttpError(403, { error: "Donne d'abord ton accord pour l'IA.", consentRequired: true });
  }
  return answerMessage(ctx, req);
});
