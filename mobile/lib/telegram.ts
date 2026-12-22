// Logique pure de la section Telegram des Réglages (ELIO-19b).

import type { TelegramStatus } from "./types";

/** Ce qu'on affiche à droite de la ligne « Telegram ». */
export function telegramLabel(status: TelegramStatus | null): string {
  if (!status) return "";
  if (!status.linked) return "Non relié";
  return status.username ? `@${status.username}` : "Relié";
}

/** La section n'apparaît que si le serveur a un bot, ou s'il reste un chat relié à délier. Rien tant qu'on ne sait pas. */
export function telegramVisible(status: TelegramStatus | null): status is TelegramStatus {
  return !!status && (status.linked || status.available !== false);
}

/** On n'ouvre que des liens vers le bot sur t.me : jamais une adresse inattendue renvoyée par le serveur. */
export function isTelegramLink(url: string): boolean {
  return /^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\?start=[A-Za-z0-9_-]{1,64}$/.test(url);
}
