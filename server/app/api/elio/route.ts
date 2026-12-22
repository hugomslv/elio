// Chat public d'Elio sur la page d'accueil : un visiteur sans compte pose une question, Claude répond à partir de la fiche du site.
// Chaque réponse coûte à Elio. Deux plafonds par jour, comptés en base : par visiteur et pour tout le site.
// Un débit en mémoire évite en plus de solliciter la base pour rien. Rien de ce qui est écrit n'est enregistré ni mis dans les journaux.

import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { appLink, pageAccess } from "@/lib/app-link";
import { clientIp } from "@/lib/clientIp";
import { db } from "@/lib/db";
import { sameOrigin } from "@/lib/googleOAuth";
import { createRateLimit } from "@/lib/rateLimit";
import { parseQuestion, siteChatDailyLimit, siteChatOpen, siteChatSystem, visitorKey } from "@/lib/site-chat-core";
import { VISITOR_LIMIT, type SiteChatBody, type SiteChatError, type SiteChatReply } from "@/lib/site-chat-form";
import { todayLocal } from "@/lib/time";
import { waitlistOpen } from "@/lib/waitlist-form";

/** Fixé ici et pas par CLAUDE_MODEL : le plafond de dépense annoncé dans docs/landing.md dépend de ce modèle. */
const MODEL = "claude-haiku-5-5";
/** Réflexion comprise. Une réponse de trois phrases en prend une petite partie. */
const MAX_TOKENS = 1024;

/** Large : beaucoup de téléphones partagent la même adresse chez un opérateur mobile. */
const allow = createRateLimit({ max: 30, windowMs: 10 * 60_000 });
const MAX_BODY = 12_000;

const reply = (status: number, body: SiteChatReply) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (status: number, error: SiteChatError) => reply(status, { error });

let client: Anthropic | null = null;
// Pas de nouvel essai automatique : une question réservée au compteur égale au plus un appel payé.
const anthropic = () => (client ??= new Anthropic({ maxRetries: 0, timeout: 20_000 }));

async function answer({ question, history }: SiteChatBody): Promise<string | null> {
  const response = await anthropic().messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    output_config: { effort: "low" },
    system: siteChatSystem(pageAccess(appLink(), waitlistOpen())),
    messages: [
      ...history.flatMap(({ q, a }): Anthropic.MessageParam[] => [
        { role: "user", content: q },
        { role: "assistant", content: a },
      ]),
      { role: "user", content: question },
    ],
  });
  // Refus ou réponse coupée : mieux vaut l'excuse prévue qu'une demi-phrase.
  if (response.stop_reason !== "end_turn") {
    console.error("elio", response.stop_reason);
    return null;
  }
  return response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim() || null;
}

/** Ce qu'on peut écrire dans les journaux : le message d'erreur, lui, pourrait contenir la question. */
function cause(err: unknown): unknown[] {
  if (!(err instanceof Anthropic.APIError)) return [(err as Error).name];
  // Un compte sans crédit et une demande mal formée donnent tous deux un 400 : seul le message les distingue.
  const noCredit = err.message.includes("credit balance");
  return [err.name, err.status, err.type, ...(noCredit ? ["crédit épuisé : platform.claude.com > Billing"] : [])];
}

export async function POST(req: Request) {
  if (!siteChatOpen()) return fail(503, "plafond");
  if (!sameOrigin(req)) return fail(403, "invalide");
  const ip = clientIp(req.headers) ?? "inconnue";
  if (!allow(ip)) return fail(429, "debit");

  let body: unknown = null;
  try {
    const raw = await req.text();
    if (raw.length <= MAX_BODY) body = JSON.parse(raw);
  } catch {
    // illisible : traité comme invalide
  }
  const asked = parseQuestion(body);
  if (!asked) return fail(400, "invalide");

  try {
    // Base injoignable : on n'appelle pas Claude, sinon le plafond ne vaudrait plus rien.
    const slot = await db().rpc("take_site_chat_answer", {
      p_visitor: visitorKey(ip, todayLocal(), process.env.SUPABASE_SERVICE_ROLE_KEY!),
      p_visitor_limit: VISITOR_LIMIT,
      p_limit: siteChatDailyLimit(),
    });
    if (slot.error) {
      console.error("elio", slot.error.code); // PGRST202 : la migration 017 manque
      return fail(502, "panne");
    }
    if (slot.data === "visiteur") return fail(429, "visiteur");
    if (slot.data !== "ok") return fail(503, "plafond");
    const text = await answer(asked);
    return text ? reply(200, { answer: text }) : fail(502, "panne");
  } catch (err) {
    console.error("elio", ...cause(err));
    return fail(502, "panne");
  }
}
