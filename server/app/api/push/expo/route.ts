// Jeton de notification de l'app mobile : enregistré après l'autorisation, retiré à la déconnexion.

import { HttpError, route } from "@/lib/api";
import { isExpoPushToken } from "@/lib/expoPush-core";
import { deleteExpoToken, saveExpoToken } from "@/lib/push";

async function readToken(req: Request): Promise<string> {
  const token = ((await req.json().catch(() => null)) as { token?: unknown } | null)?.token;
  if (!isExpoPushToken(token)) throw new HttpError(400, "jeton de notification invalide");
  return token;
}

export const POST = route(async (ctx, req) => {
  await saveExpoToken(ctx.userId, await readToken(req));
  return { ok: true };
});

export const DELETE = route(async (ctx, req) => {
  await deleteExpoToken(ctx.userId, await readToken(req));
  return { ok: true };
});
