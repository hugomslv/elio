// Tous les agendas d'un utilisateur : Google (dans profiles) + les comptes de calendar_accounts (iCloud, Outlook).
// Un seul agenda « principal » reçoit ce qu'Elio crée ; tous sont lus pour connaître ce qui est occupé.

import { db, unwrap } from "../db";
import type { GoogleAccount } from "../gcal";
import { icloudProvider, type IcloudConfig } from "./caldav";
import { googleProvider } from "./google";
import { iphoneProvider, withoutCopies } from "./iphone";
import { outlookProvider } from "./outlook";
import { open, seal } from "./secret";
import type { CalendarBusy, CalendarProvider, LinkedProviderId, ProviderId } from "./types";

export type CalendarAccountRow = {
  id: string;
  owner: string;
  provider: LinkedProviderId;
  /** Identifiant montré dans l'app : identifiant Apple ou compte Microsoft. Jamais un secret. */
  account_label: string | null;
  /** Chiffré (secret.ts) : mot de passe pour app iCloud, ou refresh token Microsoft. null : iPhone, l'accès reste sur le téléphone. */
  secret_enc: string | null;
  /** Agenda où écrire : URL de la collection CalDAV (iCloud) ; null = agenda par défaut (Outlook). */
  calendar_id: string | null;
  /** Agendas lus pour les conflits (iCloud). */
  read_calendars: string[];
  is_primary: boolean;
};

/**
 * Agenda principal : celui marqué par l'utilisateur, sinon Google s'il est relié (comportement d'avant),
 * sinon le premier compte relié, sinon aucun.
 */
export function choosePrimary(googleConnected: boolean, accounts: Pick<CalendarAccountRow, "provider" | "is_primary">[]): ProviderId | null {
  const marked = accounts.find((a) => a.is_primary);
  if (marked) return marked.provider;
  if (googleConnected) return "google";
  return accounts[0]?.provider ?? null;
}

/**
 * Union de ce qui est occupé dans tous les agendas. Une tâche d'Elio peut apparaître dans deux agendas
 * (créée avant un changement d'agenda principal) : on la garde une seule fois, de préférence celle de l'agenda interne
 * (elio_events ne rend que les tâches qu'il porte encore), puis celle du principal.
 */
export function mergeBusy(sources: { provider: ProviderId; busy: CalendarBusy[] }[], primary: ProviderId | null): CalendarBusy[] {
  const rank = (p: ProviderId) => (p === "iphone" ? 2 : p === primary ? 1 : 0);
  const ordered = [...sources].sort((a, b) => rank(b.provider) - rank(a.provider));
  const seenTasks = new Set<string>();
  const out: CalendarBusy[] = [];
  for (const source of ordered) {
    // L'app Calendrier montre aussi les comptes Google, iCloud ou Outlook déjà lus par le serveur.
    const busy = source.provider === "iphone" ? withoutCopies(source.busy, sources.filter((s) => s !== source).flatMap((s) => s.busy)) : source.busy;
    for (const b of busy) {
      if (b.kind === "flexible") {
        if (seenTasks.has(b.id)) continue;
        seenTasks.add(b.id);
      }
      // Un rendez-vous d'Elio garde l'agenda qui le porte, pour pouvoir le déplacer ou le supprimer (ELIO-39).
      out.push(b.elioEventId ? { ...b, provider: source.provider } : b);
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * Comptes reliés de l'utilisateur. Si la table n'existe pas encore (migration 013 pas collée) ou si la base
 * ne répond pas, on continue avec Google seul plutôt que de tout bloquer.
 */
export async function linkedAccounts(userId: string): Promise<CalendarAccountRow[]> {
  try {
    return unwrap<CalendarAccountRow[]>(await db().from("calendar_accounts").select("*").eq("owner", userId).order("created_at"));
  } catch (err) {
    console.error("calendar_accounts", (err as Error).message);
    return [];
  }
}

/** Fournisseur d'un compte relié (déchiffre son secret). */
export function providerFor(row: CalendarAccountRow): CalendarProvider {
  if (row.provider === "iphone") return iphoneProvider(row.owner);
  if (!row.secret_enc) throw new Error("secret manquant");
  const secret = open(row.secret_enc);
  if (row.provider === "icloud") {
    const config: IcloudConfig = { calendarUrl: row.calendar_id ?? "", readUrls: row.read_calendars ?? [] };
    return icloudProvider({ appleId: row.account_label ?? "", appPassword: secret }, config);
  }
  return outlookProvider({
    id: row.id,
    refreshToken: secret,
    onRefreshToken: async (token) => {
      unwrap(
        await db()
          .from("calendar_accounts")
          .update({ secret_enc: seal(token), updated_at: new Date().toISOString() })
          .eq("id", row.id)
          .eq("owner", row.owner)
          .select("id"),
      );
    },
  });
}

export { withoutCopies };

export type Calendars = { primary: CalendarProvider | null; all: CalendarProvider[] };

/** Les agendas utilisables. Un compte dont le secret ne se déchiffre plus est ignoré (et signalé dans les logs). */
export function buildCalendars(google: GoogleAccount | null, rows: CalendarAccountRow[]): Calendars {
  const all: CalendarProvider[] = google ? [googleProvider(google)] : [];
  for (const row of rows) {
    try {
      all.push(providerFor(row));
    } catch (err) {
      console.error("calendar account unusable", row.provider, (err as Error).message);
    }
  }
  const primaryId = choosePrimary(!!google, rows);
  return { primary: all.find((p) => p.id === primaryId) ?? null, all };
}

/**
 * Ce qui est occupé dans tous les agendas. Si l'agenda principal ne répond pas, on échoue (comme avant avec Google) ;
 * un agenda secondaire en panne est ignoré pour ne pas bloquer Elio.
 */
export async function listAllBusy(cals: Calendars, from: number, to: number): Promise<CalendarBusy[]> {
  const sources = await Promise.all(
    cals.all.map(async (p) => {
      try {
        return { provider: p.id, busy: await p.listBusy(from, to) };
      } catch (err) {
        if (p === cals.primary) throw err;
        console.error("calendar read failed", p.id, (err as Error).message);
        return { provider: p.id, busy: [] };
      }
    }),
  );
  return mergeBusy(sources, cals.primary?.id ?? null);
}
