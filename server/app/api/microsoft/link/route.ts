import { HttpError, route } from "@/lib/api";
import { issueToken } from "@/lib/googleLink";

/**
 * L'app demande un lien de connexion Outlook à ouvrir dans le navigateur système (sans la session du site).
 * Le lien ne sert qu'une fois et expire après 10 minutes.
 */
export const POST = route(async (ctx, req) => {
  if (!process.env.MICROSOFT_CLIENT_ID || !process.env.MICROSOFT_CLIENT_SECRET) {
    throw new HttpError(503, "Outlook n'est pas encore disponible sur ce serveur.");
  }
  const { token, expiresAt } = await issueToken(ctx.userId, "ms_link");
  const url = new URL("/api/microsoft/start", req.url);
  url.searchParams.set("t", token);
  return { url: url.toString(), expiresAt: new Date(expiresAt).toISOString() };
});
