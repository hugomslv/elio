import { route } from "@/lib/api";
import { issueLinkUrl } from "@/lib/telegram";

/**
 * Lien t.me qui ouvre le bot avec un jeton à usage unique (10 min) :
 * au « /start <jeton> », le chat Telegram est relié au compte.
 */
export const POST = route(async (ctx) => {
  const { url, expiresAt } = await issueLinkUrl(ctx.userId);
  return { url, expiresAt: new Date(expiresAt).toISOString() };
});
