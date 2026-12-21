// Comptes utilisateurs : Supabase Auth, connexion par code reçu par e-mail.
// Le code (plutôt qu'un lien magique) marche aussi dans l'app installée sur l'écran d'accueil de l'iPhone.

import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { cronSecretMatches } from "./cronSecret";
import { db } from "./db";

export async function authClient() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const c of list) store.set(c.name, c.value, c.options);
        } catch {
          // Appelé depuis un composant serveur : le proxy rafraîchit déjà la session.
        }
      },
    },
  });
}

/**
 * Identifiant de l'utilisateur connecté, ou null.
 * Le site utilise le cookie de session ; l'app mobile envoie « Authorization: Bearer <jeton Supabase> ».
 */
export async function currentUserId(): Promise<string | null> {
  const auth = (await headers()).get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const { data } = await db().auth.getUser(auth.slice(7));
    return data.user?.id ?? null;
  }
  const { data } = await (await authClient()).auth.getUser();
  return data.user?.id ?? null;
}

export class Unauthorized extends Error {}

export async function requireUser(): Promise<string> {
  const id = await currentUserId();
  if (!id) throw new Unauthorized("non connecté");
  return id;
}

/** Les tâches programmées (Vercel Cron) s'authentifient avec CRON_SECRET. */
export function isCron(req: Request): boolean {
  return cronSecretMatches(req.headers.get("authorization"), process.env.CRON_SECRET);
}
