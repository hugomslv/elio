// Comptes d'agenda reliés (table calendar_accounts) : enregistrer, délier, choisir l'agenda principal, état pour l'app.

import { db, unwrap } from "../db";
import { choosePrimary, type CalendarAccountRow } from ".";
import { gmailEnabled } from "../gmailSwitch";
import { icloudEnabled } from "../icloudSwitch";
import { parseKey, seal } from "./secret";
import { PROVIDER_LABELS, type LinkedProviderId, type ProviderId } from "./types";

/** Relie (ou remplace) le compte d'un fournisseur ; le secret est chiffré avant d'arriver en base. */
export async function saveAccount(
  userId: string,
  provider: LinkedProviderId,
  input: { label: string | null; secret: string | null; calendarId?: string | null; readCalendars?: string[] },
): Promise<void> {
  unwrap(
    await db()
      .from("calendar_accounts")
      .upsert(
        {
          owner: userId,
          provider,
          account_label: input.label,
          secret_enc: input.secret === null ? null : seal(input.secret),
          calendar_id: input.calendarId ?? null,
          read_calendars: input.readCalendars ?? [],
          updated_at: new Date().toISOString(),
        },
        { onConflict: "owner,provider" },
      )
      .select("id"),
  );
}

export async function removeAccount(userId: string, provider: LinkedProviderId): Promise<CalendarAccountRow[]> {
  return unwrap<CalendarAccountRow[]>(await db().from("calendar_accounts").delete().eq("owner", userId).eq("provider", provider).select("*"));
}

/** L'agenda principal devient `provider` ; « google » = aucun compte marqué (Google par défaut). */
export async function setPrimary(userId: string, provider: ProviderId): Promise<void> {
  unwrap(await db().from("calendar_accounts").update({ is_primary: false }).eq("owner", userId).eq("is_primary", true).select("id"));
  if (provider === "google") return;
  const rows = unwrap<{ id: string }[]>(
    await db().from("calendar_accounts").update({ is_primary: true }).eq("owner", userId).eq("provider", provider).select("id"),
  );
  if (!rows.length) throw new Error(`${PROVIDER_LABELS[provider]} n'est pas relié`);
}

export type CalendarsView = {
  primary: ProviderId | null;
  google: { connected: boolean };
  accounts: { provider: LinkedProviderId; account: string | null; primary: boolean }[];
  hyperplanningConnected: boolean;
  /** Ce que le serveur sait relier (clés présentes) : l'app n'affiche que ce qui peut marcher. */
  available: { google: boolean; gmail: boolean; icloud: boolean; outlook: boolean; iphone: boolean };
};

/** Ce que l'app voit : jamais un secret, seulement les identifiants et l'agenda principal. */
export function calendarsView(
  googleConnected: boolean,
  hyperplanningConnected: boolean,
  rows: CalendarAccountRow[],
  env: Record<string, string | undefined> = process.env,
): CalendarsView {
  const primary = choosePrimary(googleConnected, rows);
  const keyOk = !!parseKey(env.CALENDAR_SECRET_KEY);
  // Google demande ses deux clés et la clé de chiffrement des jetons (gtok:v1).
  const google = keyOk && !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET;
  return {
    primary,
    google: { connected: googleConnected },
    accounts: rows.map((r) => ({ provider: r.provider, account: r.account_label, primary: r.provider === primary })),
    hyperplanningConnected,
    available: {
      google,
      gmail: google && gmailEnabled(env),
      icloud: keyOk && icloudEnabled(env),
      outlook: keyOk && !!env.MICROSOFT_CLIENT_ID && !!env.MICROSOFT_CLIENT_SECRET,
      iphone: true,
    },
  };
}
