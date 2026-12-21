// /api/mcp : serveur MCP d'Elio en lecture seule (Streamable HTTP, spec 2026-07-28 et repli 2025 sans session).
// Route publique dans proxy.ts : elle vérifie elle-même le jeton personnel (Authorization: Bearer elio_mcp_…,
// ou ?token=… pour les connecteurs qui ne savent pas envoyer d'en-tête). Rien de la requête n'est journalisé.

import { createMcpHandler } from "@modelcontextprotocol/server";
import { buildMcpServer, MCP_SCOPE } from "@/lib/mcp";
import { mcpTokenFrom, verifyMcpToken } from "@/lib/mcpTokens";

export const maxDuration = 30;

const quiet = { debug() {}, info() {}, warn() {}, error() {} };

const handler = createMcpHandler(
  ({ authInfo }) => {
    const userId = authInfo?.extra?.userId;
    if (typeof userId !== "string") throw new Error("jeton manquant");
    return buildMcpServer(userId);
  },
  {
    responseMode: "json",
    // Le SDK ne doit rien écrire de la requête dans les journaux : on ne garde que le type d'erreur.
    logger: quiet,
    onerror: (err) => console.error("mcp", err.name),
  },
);

function unauthorized(): Response {
  return Response.json(
    { error: "Jeton Elio manquant ou révoqué. Crée un jeton dans Mon compte > Connecter une IA." },
    { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="Elio", error="invalid_token"', "Cache-Control": "no-store" } },
  );
}

async function serve(req: Request): Promise<Response> {
  const token = mcpTokenFrom(req);
  const who = token ? await verifyMcpToken(token) : null;
  if (!token || !who) return unauthorized();
  return handler.fetch(req, { authInfo: { token, clientId: who.tokenId, scopes: [MCP_SCOPE], extra: { userId: who.userId } } });
}

export const POST = serve;
export const GET = serve;
export const DELETE = serve;
