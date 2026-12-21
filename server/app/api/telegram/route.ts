import { HttpError, route } from "@/lib/api";
import { sendText, setNotify, telegramStatus, unlinkOwner } from "@/lib/telegram";
import { TEXTS } from "@/lib/telegram-core";

/** Le chat Telegram relié au compte, et si les notifications y partent aussi. */
export const GET = route(async (ctx) => telegramStatus(ctx.userId));

/** Active ou coupe les notifications sur Telegram : { notify: boolean }. */
export const PATCH = route(async (ctx, req) => {
  const body = (await req.json().catch(() => null)) as { notify?: unknown } | null;
  if (typeof body?.notify !== "boolean") throw new HttpError(400, "notify doit valoir true ou false");
  if (!(await setNotify(ctx.userId, body.notify))) throw new HttpError(404, "Aucun chat Telegram n'est relié à ton compte.");
  return telegramStatus(ctx.userId);
});

/** Délie le chat Telegram, et le lui dit (sans bloquer si Telegram ne répond pas). */
export const DELETE = route(async (ctx) => {
  const chatId = await unlinkOwner(ctx.userId);
  if (chatId !== null) await sendText(chatId, TEXTS.unlinked).catch((err) => console.error("telegram: avis de déliaison", err));
  return telegramStatus(ctx.userId);
});
