// Services reliables à un compte Elio et allumés sur ce serveur, pour que la page de confidentialité ne présente que ceux
// que l'app propose. Mêmes conditions que l'app : lib/calendars/store.ts (available) et le bot Telegram. Lu au build.

import { parseKey } from "./calendars/secret";
import { gmailEnabled } from "./gmailSwitch";

export type Connectors = { google: boolean; gmail: boolean; outlook: boolean; icloud: boolean; telegram: boolean };

export function connectors(env: Record<string, string | undefined> = process.env): Connectors {
  const key = !!parseKey(env.CALENDAR_SECRET_KEY);
  const google = key && !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET;
  return {
    google,
    gmail: google && gmailEnabled(env),
    outlook: key && !!env.MICROSOFT_CLIENT_ID && !!env.MICROSOFT_CLIENT_SECRET,
    icloud: key && env.ICLOUD_ENABLED === "1",
    telegram: !!env.TELEGRAM_BOT_TOKEN && !!env.TELEGRAM_WEBHOOK_SECRET,
  };
}

/** « a », « a et b », « a, b et c ». */
export const andList = (items: string[]) => items.join(", ").replace(/, ([^,]*)$/, " et $1");
