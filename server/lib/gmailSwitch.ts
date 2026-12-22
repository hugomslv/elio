/**
 * Gmail en service ? Non par défaut : la première version ne lit aucun mail et l'app n'en parle pas (Google Agenda reste possible).
 * GMAIL_ENABLED=1 rouvre la liaison, le Courrier et la lecture au tick. Éteint, rien n'est effacé et « Couper Gmail » marche encore.
 */
export const gmailEnabled = (env: Record<string, string | undefined> = process.env) => env.GMAIL_ENABLED === "1";

/** Gmail en service et activé par ce compte. */
export const gmailOn = (p: { gmail_enabled?: boolean }) => gmailEnabled() && !!p.gmail_enabled;
