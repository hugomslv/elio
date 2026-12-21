// Webhook Telegram : vérifie le secret, ignore les doublons, répond 200 tout de suite
// et traite le message après la réponse (Claude peut prendre plusieurs secondes).

import { NextResponse } from "next/server";
import { HttpError } from "./api";
import { requireAccess } from "./billing";
import { handleMessage, loadCtx } from "./orchestrator";
import { classify, parseUpdate, SECRET_HEADER, secretMatches, TEXTS, type Incoming } from "./telegram-core";
import { consumeLinkToken, firstDelivery, linkChat, ownerOfChat, pruneUpdates, sendText, sendTyping, unlinkChat } from "./telegram";
import { checkLimits, limitsFromEnv, loadUsageState } from "./usage";

/** Lance une tâche après la réponse HTTP (`after` de next/server en production). */
export type Defer = (task: () => Promise<void>) => void;

export async function handleWebhook(req: Request, defer: Defer): Promise<Response> {
  if (!secretMatches(req.headers.get(SECRET_HEADER), process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "secret invalide" }, { status: 401 });
  }
  const update = parseUpdate(await req.json().catch(() => null));
  // Corps illisible : 200 quand même, sinon Telegram le renverrait sans fin.
  if (!update) return NextResponse.json({ ok: true });

  if (!(await firstDelivery(update.update_id))) return NextResponse.json({ ok: true, duplicate: true });

  const incoming = classify(update);
  if (incoming.kind !== "ignore") {
    defer(async () => {
      try {
        await processIncoming(incoming);
      } catch (err) {
        // La réponse 200 est déjà partie : Telegram ne renverra pas ce message. On prévient au moins la personne.
        console.error("telegram: traitement impossible", err);
        await sendText(incoming.chatId, TEXTS.failed).catch(() => undefined);
      }
      await pruneUpdates();
    });
  }
  return NextResponse.json({ ok: true });
}

/** Ce qu'Elio répond à un message reçu sur Telegram. */
export async function processIncoming(incoming: Exclude<Incoming, { kind: "ignore" }>): Promise<void> {
  const { chatId } = incoming;

  if (incoming.kind === "start") {
    const current = await ownerOfChat(chatId);
    // /start seul : rien à consommer.
    if (!incoming.token) return sendText(chatId, current ? TEXTS.linked : TEXTS.notLinked);
    const userId = await consumeLinkToken(incoming.token);
    if (!userId) return sendText(chatId, TEXTS.badToken);
    // Un chat déjà relié ne passe jamais à un autre compte par un simple lien (ex. lien reçu d'un tiers) :
    // il faut d'abord /stop. Le jeton est consommé quand même, il ne resservira pas.
    if (current && current !== userId) return sendText(chatId, TEXTS.otherAccount);
    // Même compte : déjà relié, on garde le réglage des rappels.
    if (!current) await linkChat(userId, chatId, incoming.username);
    return sendText(chatId, TEXTS.linked);
  }

  if (incoming.kind === "stop") {
    return sendText(chatId, (await unlinkChat(chatId)) ? TEXTS.unlinked : TEXTS.notLinked);
  }

  const userId = await ownerOfChat(chatId);
  if (!userId) return sendText(chatId, TEXTS.notLinked);
  if (incoming.kind === "voice") return sendText(chatId, TEXTS.voice);
  if (incoming.kind === "unsupported") return sendText(chatId, TEXTS.unsupported);

  await sendTyping(chatId);
  try {
    await sendText(chatId, await answer(userId, incoming.text));
  } catch (err) {
    console.error("telegram: message non traité", err);
    await sendText(chatId, TEXTS.failed);
  }
}

/** Même parcours que POST /api/message : abonnement, limites, puis Elio. */
async function answer(userId: string, text: string): Promise<string> {
  const ctx = await loadCtx(userId);
  try {
    requireAccess(ctx.profile);
  } catch (err) {
    if (err instanceof HttpError) return [err.body.error, typeof err.body.url === "string" ? err.body.url : ""].filter(Boolean).join("\n");
    throw err;
  }
  const limit = checkLimits(await loadUsageState(userId), limitsFromEnv());
  if (!limit.ok) return limit.message;
  return handleMessage(ctx, text);
}
