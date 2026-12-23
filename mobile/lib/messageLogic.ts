// Messages WhatsApp à envoyer (ELIO-62), sans module natif : numéros, lien WhatsApp et notifs à poser.
// Testé dans tests/messageLogic.test.ts.

import { MAX_NUDGES, NUDGE_PREFIX, zonedMs, type Nudge } from "./nudgeLogic";
import type { PlannedMessage } from "./types";

/** Indicatif des pays où l'on retire le 0 du numéro national (l'Italie, par exemple, le garde). */
const DIAL_CODES: Record<string, string> = { ch: "41", li: "423", fr: "33", be: "32", de: "49", at: "43" };
const COUNTRY_OF_ZONE: Record<string, string> = {
  "Europe/Zurich": "ch",
  "Europe/Vaduz": "li",
  "Europe/Paris": "fr",
  "Europe/Brussels": "be",
  "Europe/Berlin": "de",
  "Europe/Vienna": "at",
};

export const countryOfZone = (tz: string | null | undefined): string | null => COUNTRY_OF_ZONE[tz ?? ""] ?? null;

/**
 * Numéro au format de WhatsApp : indicatif puis numéro, chiffres seulement (« 079 123 45 67 » en Suisse → « 41791234567 »).
 * null si on ne peut pas deviner l'indicatif : mieux vaut laisser choisir que d'écrire à quelqu'un d'autre.
 */
export function whatsappNumber(raw: string, country: string | null): string | null {
  const text = raw.replace(/\(0\)/g, "").trim();
  const digits = text.replace(/\D/g, "");
  const code = DIAL_CODES[country?.toLowerCase() ?? ""];
  let full: string | null = null;
  if (text.startsWith("+")) full = digits;
  else if (digits.startsWith("00")) full = digits.slice(2);
  else if (digits.startsWith("0") && code) full = code + digits.slice(1);
  return full && /^[1-9]\d{7,14}$/.test(full) ? full : null;
}

/** Lien officiel de WhatsApp ; sans numéro, WhatsApp demande à qui envoyer. */
export const whatsappUrl = (phone: string | null, text: string) => `https://wa.me/${phone ?? ""}?text=${encodeURIComponent(text)}`;

/** Numéros choisis dans les contacts, par nom. Gardés sur ce téléphone, jamais envoyés au serveur. */
export type Phones = Record<string, string>;
export const phonesKey = (userId: string) => `elio.phones.${userId}`;
export const phoneName = (name: string) => name.trim().toLowerCase();

export function parsePhones(raw: string | null): Phones {
  try {
    const saved = Object.entries(JSON.parse(raw ?? "{}") ?? {});
    return Object.fromEntries(saved.filter((e): e is [string, string] => typeof e[1] === "string" && /^\d+$/.test(e[1])));
  } catch {
    return {};
  }
}

/** Contenu d'une notif touchée ; null si ce n'est pas un message à envoyer. */
export function asMessage(v: unknown): { to: string; text: string } | null {
  const m = v as { to?: unknown; text?: unknown } | null | undefined;
  return typeof m?.to === "string" && typeof m.text === "string" ? { to: m.to, text: m.text } : null;
}

/** Au plus autant de messages en attente, pour laisser de la place aux notifs de la journée. */
const MAX_MESSAGES = 20;

/** Une notif par envoi. L'heure a été choisie pour ce message : les heures calmes ne s'appliquent pas. */
export function messageNudges(messages: PlannedMessage[], now: number, tz?: string | null): Nudge[] {
  return messages
    .flatMap((m) =>
      m.upcoming.map(({ date, text }) => ({
        id: `${NUDGE_PREFIX}message.${m.id}.${date}`,
        at: zonedMs(date, m.time, tz),
        title: `Hey boss, ton message à ${m.to}`,
        body: `${text}\nTouche pour ouvrir WhatsApp.`,
        message: { to: m.to, text },
      })),
    )
    .filter((n) => n.at > now)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_MESSAGES);
}

/** Messages et notifs de la journée ensemble, sous la limite d'iOS : les messages passent d'abord. */
export const withMessages = (messages: Nudge[], day: Nudge[]): Nudge[] =>
  [...messages, ...day.slice(0, MAX_NUDGES - messages.length)].sort((a, b) => a.at - b.at);
