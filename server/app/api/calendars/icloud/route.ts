import { z } from "zod";
import { HttpError, route } from "@/lib/api";
import { linkedAccounts } from "@/lib/calendars";
import { defaultConfig, discover, IcloudAuthError } from "@/lib/calendars/caldav";
import { SecretKeyMissing, parseKey } from "@/lib/calendars/secret";
import { icloudEnabled } from "@/lib/icloudSwitch";
import { calendarsView, removeAccount, saveAccount } from "@/lib/calendars/store";

const Body = z
  .object({
    appleId: z.string().trim().min(3).max(200),
    // Mot de passe pour app (xxxx-xxxx-xxxx-xxxx) ; on tolère les espaces et majuscules d'un copier-coller.
    appPassword: z.string().trim().min(8).max(100),
  })
  .strict();

/**
 * Relie iCloud (seulement si ICLOUD_ENABLED=1, voir icloudSwitch.ts) : on vérifie l'identifiant Apple et le mot de passe pour app auprès d'iCloud (CalDAV), on trouve
 * les agendas, puis on enregistre le mot de passe chiffré. Il n'est jamais renvoyé.
 */
export const POST = route(async (ctx, req) => {
  if (!icloudEnabled()) throw new HttpError(503, "Relie plutôt le Calendrier de ton iPhone : il contient déjà iCloud.");
  if (!parseKey(process.env.CALENDAR_SECRET_KEY)) throw new HttpError(503, new SecretKeyMissing().message);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Identifiant Apple et mot de passe pour app attendus.");
  const appleId = parsed.data.appleId;
  const appPassword = parsed.data.appPassword.replace(/\s+/g, "").toLowerCase();

  let config;
  try {
    config = defaultConfig(await discover({ appleId, appPassword }));
  } catch (err) {
    if (err instanceof IcloudAuthError) throw new HttpError(400, err.message);
    console.error("iCloud discover", (err as Error).message);
    throw new HttpError(502, "iCloud ne répond pas pour l'instant. Réessaie dans un instant.");
  }
  if (!config) throw new HttpError(400, "Aucun agenda iCloud modifiable sur ce compte. Active Calendrier dans les réglages iCloud.");

  await saveAccount(ctx.userId, "icloud", { label: appleId, secret: appPassword, calendarId: config.calendarUrl, readCalendars: config.readUrls });
  return calendarsView(!!ctx.google, !!ctx.profile.hyperplanning_url, await linkedAccounts(ctx.userId));
});

/** Délie iCloud : le mot de passe pour app est effacé (le révoquer aussi sur account.apple.com). */
export const DELETE = route(async (ctx) => {
  await removeAccount(ctx.userId, "icloud");
  return calendarsView(!!ctx.google, !!ctx.profile.hyperplanning_url, await linkedAccounts(ctx.userId));
});
