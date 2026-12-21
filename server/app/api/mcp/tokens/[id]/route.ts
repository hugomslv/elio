// DELETE /api/mcp/tokens/[id] : révoque un jeton MCP ; l'IA qui l'utilisait n'a plus accès, tout de suite.

import { HttpError, route } from "@/lib/api";
import { revokeMcpToken } from "@/lib/mcpTokens";
import { idFromUrl } from "@/lib/notes";

export const DELETE = route(async (ctx, req) => {
  const id = idFromUrl(req);
  if (!id || !(await revokeMcpToken(ctx.userId, id))) throw new HttpError(404, "jeton introuvable");
  return { ok: true };
});
