import { route } from "@/lib/api";
import { disableGmail } from "@/lib/mail";

/**
 * Coupe Gmail dans Elio : plus aucune lecture ni envoi, et tout ce qui venait des mails (résumés, colis, brouillons)
 * est effacé. Google ne sait pas retirer une partie des scopes d'un jeton : l'agenda reste relié, et l'accord Gmail
 * peut être retiré entièrement sur myaccount.google.com/permissions (ou en déconnectant Google).
 */
export const DELETE = route(async (ctx) => {
  await disableGmail(ctx.userId);
  return { gmailConnected: false };
});
