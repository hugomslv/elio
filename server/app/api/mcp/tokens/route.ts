// Jetons personnels du serveur MCP (ELIO-29) : GET la liste (sans les valeurs), POST { name } en crée un.
// La valeur du jeton n'est renvoyée qu'ici, une seule fois.

import { HttpError, route } from "@/lib/api";
import { createMcpToken, listMcpTokens, tokenName, TooManyTokens } from "@/lib/mcpTokens";

export const GET = route((ctx) => listMcpTokens(ctx.userId));

export const POST = route(async (ctx, req) => {
  const body = (await req.json().catch(() => ({}))) as { name?: unknown };
  try {
    return await createMcpToken(ctx.userId, tokenName(body?.name));
  } catch (err) {
    if (err instanceof TooManyTokens) throw new HttpError(409, err.message);
    throw err;
  }
});
