import { route } from "@/lib/api";
import { linkedAccounts } from "@/lib/calendars";
import { forgetAccessToken } from "@/lib/calendars/outlook";
import { calendarsView, removeAccount } from "@/lib/calendars/store";

/**
 * Délie Outlook : le refresh token est effacé. Microsoft n'offre pas de révocation simple d'un jeton :
 * l'accord se retire aussi sur account.microsoft.com (Confidentialité > Applications) ou myapps.microsoft.com.
 */
export const DELETE = route(async (ctx) => {
  for (const row of await removeAccount(ctx.userId, "outlook")) forgetAccessToken(row.id);
  return calendarsView(!!ctx.google, !!ctx.profile.hyperplanning_url, await linkedAccounts(ctx.userId));
});
