import { after } from "next/server";
import { handleWebhook } from "@/lib/telegramWebhook";

// Le traitement (Claude) continue après la réponse 200 : il lui faut le temps d'une requête normale.
export const maxDuration = 60;

/** Webhook du bot Telegram, protégé par l'en-tête X-Telegram-Bot-Api-Secret-Token (TELEGRAM_WEBHOOK_SECRET). */
export const POST = (req: Request) => handleWebhook(req, after);
