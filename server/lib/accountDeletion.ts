// Suppression de compte (ELIO-40, exigée par Apple) : tout ce qu'Elio garde sur l'utilisateur disparaît.
//
// Ordre : d'abord ce qui coûte ou donne accès ailleurs (abonnement Stripe, accès Google, jetons), puis les photos,
// enfin l'utilisateur Supabase Auth, dont la suppression efface en cascade toutes ses lignes (chaque table a
// `owner` ou `user_id` → auth.users on delete cascade, vérifié par tests/accountDeletion.test.ts). Chaque étape
// tolère d'être rejouée : tant que l'utilisateur Auth existe, il peut relancer et la suppression va au bout.

export { DELETE_CONFIRMATION } from "./accountDeletion-core";
import { closeStripeCustomer } from "./billing";
import { db, unwrap, type Profile } from "./db";
import { revokeToken } from "./gcal";
import { readGoogleToken } from "./googleToken";
import { PEOPLE_BUCKET } from "./peopleMedia-core";

export type DeletionDeps = {
  profile: (userId: string) => Promise<Profile | null>;
  /** Annule l'abonnement et supprime le client ; lève une erreur si Stripe refuse (on n'efface rien d'autre). */
  closeBilling: (customerId: string, subscriptionId: string | null) => Promise<"done" | "skipped">;
  /** Révoque l'accès chez Google ; false si Google n'a pas pu être joint. */
  revokeGoogle: (refreshToken: string) => Promise<boolean>;
  /** Efface les accès : jeton Google, comptes d'agenda (secrets Outlook / iCloud), jetons MCP, liaison Telegram. */
  cutAccess: (userId: string) => Promise<void>;
  /** Chemins de toutes les photos de l'utilisateur dans le Storage. */
  photoPaths: (userId: string) => Promise<string[]>;
  removePhotos: (paths: string[]) => Promise<void>;
  /** Retire son adresse de la liste d'attente du site (table sans propriétaire, reliée seulement par l'e-mail). */
  leaveWaitlist: (userId: string) => Promise<void>;
  /** Supprime l'utilisateur Auth (et ses lignes, en cascade) ; un utilisateur déjà absent n'est pas une erreur. */
  deleteAuthUser: (userId: string) => Promise<void>;
};

export type DeletionReport = {
  stripe: "none" | "done" | "skipped";
  /** null : Google n'était pas relié, ou son jeton était illisible (rien à révoquer). */
  googleRevoked: boolean | null;
  photosRemoved: number;
};

/** Le Storage refuse les listes trop longues d'un coup. */
export const REMOVE_BATCH = 100;

export async function deleteAccount(userId: string, deps: DeletionDeps): Promise<DeletionReport> {
  const profile = await deps.profile(userId);

  // 1. Plus aucun prélèvement. Un échec arrête tout : mieux vaut un compte intact qu'un abonnement orphelin.
  const stripe = profile?.stripe_customer_id
    ? await deps.closeBilling(profile.stripe_customer_id, profile.stripe_subscription_id)
    : "none";

  // 2. Accès Google révoqué chez Google (au mieux : un échec réseau n'empêche pas la suppression).
  const google = readGoogleToken(profile?.google_refresh_token ?? null);
  const googleRevoked = google.status === "ok" ? await deps.revokeGoogle(google.token).catch(() => false) : null;

  // 3. Jetons et secrets effacés tout de suite, même si la suite échoue.
  await deps.cutAccess(userId);

  // 4. Photos des fiches : le Storage n'est pas relié à auth.users, il faut les retirer à la main.
  const paths = await deps.photoPaths(userId);
  for (let i = 0; i < paths.length; i += REMOVE_BATCH) await deps.removePhotos(paths.slice(i, i + REMOVE_BATCH));

  // 5. Liste d'attente : à faire tant que l'utilisateur Auth existe, il porte l'adresse.
  await deps.leaveWaitlist(userId);

  // 6. En dernier : l'utilisateur et, en cascade, toutes ses lignes.
  await deps.deleteAuthUser(userId);
  return { stripe, googleRevoked, photosRemoved: paths.length };
}

// ---------- Implémentation réelle ----------

type StorageEntry = { name: string; id: string | null };

/**
 * Tous les fichiers sous `prefix`, sous-dossiers compris (le Storage ne liste qu'un niveau à la fois ;
 * un dossier a un id null). Pur : `list` est passé en paramètre.
 */
export async function listTree(
  prefix: string,
  list: (path: string, offset: number) => Promise<StorageEntry[]>,
  pageSize = 1000,
): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await list(prefix, offset);
    for (const entry of page) {
      const path = `${prefix}/${entry.name}`;
      if (entry.id) out.push(path);
      else out.push(...(await listTree(path, list, pageSize)));
    }
    if (page.length < pageSize) return out;
  }
}

const bucket = () => db().storage.from(PEOPLE_BUCKET);

export const realDeletionDeps: DeletionDeps = {
  profile: async (userId) =>
    unwrap<Profile | null>(await db().from("profiles").select("*").eq("user_id", userId).maybeSingle()),
  closeBilling: closeStripeCustomer,
  revokeGoogle: revokeToken,
  cutAccess: async (userId) => {
    unwrap(
      await db().from("profiles").update({ google_refresh_token: null, gmail_enabled: false }).eq("user_id", userId).select("user_id"),
    );
    for (const table of ["calendar_accounts", "mcp_tokens", "telegram_links", "telegram_link_tokens", "google_link_tokens"]) {
      unwrap(await db().from(table).delete().eq("owner", userId).select("owner"));
    }
  },
  photoPaths: async (userId) => {
    // Les objets du Storage (même sans ligne person_photos, envoi interrompu) et les lignes connues.
    const stored = await listTree(userId, async (path, offset) => {
      const { data, error } = await bucket().list(path, { limit: 1000, offset });
      if (error) throw new Error(error.message);
      return data ?? [];
    });
    const rows = unwrap<{ path: string }[]>(await db().from("person_photos").select("path").eq("owner", userId));
    return [...new Set([...stored, ...rows.map((r) => r.path).filter((p) => p.startsWith(`${userId}/`))])];
  },
  removePhotos: async (paths) => {
    const { error } = await bucket().remove(paths);
    if (error) throw new Error(error.message);
  },
  leaveWaitlist: async (userId) => {
    const { data, error } = await db().auth.admin.getUserById(userId);
    if (error && error.status !== 404) throw new Error(error.message);
    const email = data.user?.email?.toLowerCase(); // la liste ne garde que des adresses en minuscules (waitlist-core.ts)
    if (!email) return;
    const removed = await db().from("waitlist").delete().eq("email", email);
    // Migration 015 pas encore passée : il n'y a rien à retirer, et ça ne doit pas bloquer la suppression.
    if (removed.error && !["PGRST205", "42P01"].includes(removed.error.code)) throw new Error(removed.error.message);
  },
  deleteAuthUser: async (userId) => {
    const { error } = await db().auth.admin.deleteUser(userId);
    if (error && error.status !== 404) throw new Error(error.message);
  },
};
