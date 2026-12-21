import { route } from "@/lib/api";
import { issueToken } from "@/lib/googleLink";

/**
 * L'app mobile demande un lien de connexion Google à ouvrir dans le navigateur système
 * (qui n'a pas la session du site). Le lien ne sert qu'une fois et expire après 10 minutes.
 */
export const POST = route(async (ctx, req) => {
  const { token, expiresAt } = await issueToken(ctx.userId, "link");
  const url = new URL("/api/google/start", req.url);
  url.searchParams.set("t", token);
  return { url: url.toString(), expiresAt: new Date(expiresAt).toISOString() };
});
