import { HttpError, route } from "@/lib/api";
import { gmailEnabled } from "@/lib/gmailSwitch";
import { issueToken } from "@/lib/googleLink";

/**
 * L'app mobile demande un lien de connexion Google à ouvrir dans le navigateur système
 * (qui n'a pas la session du site). Le lien ne sert qu'une fois et expire après 10 minutes.
 * Corps `{ "gmail": true }` : la connexion demande aussi l'accès à Gmail (ELIO-18).
 */
export const POST = route(async (ctx, req) => {
  const body = (await req.json().catch(() => null)) as { gmail?: unknown } | null;
  if (body?.gmail === true && !gmailEnabled()) throw new HttpError(409, "Cette connexion n'est pas ouverte pour l'instant.");
  const { token, expiresAt } = await issueToken(ctx.userId, "link");
  const url = new URL("/api/google/start", req.url);
  url.searchParams.set("t", token);
  if (body?.gmail === true) url.searchParams.set("gmail", "1");
  return { url: url.toString(), expiresAt: new Date(expiresAt).toISOString() };
});
