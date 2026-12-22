// Le lien pour installer l'app. Une seule variable, NEXT_PUBLIC_APP_LINK, fait passer toute la page d'accueil de
// « bientôt » à « disponible ». Sans elle, ou si elle n'est pas un vrai lien Apple, rien n'annonce de téléchargement.

/** `store` : page de l'App Store. `beta` : invitation publique TestFlight. */
export type AppLink = { kind: "store" | "beta"; url: string; /** Numéro App Store, null pour une bêta. */ id: string | null };

export function parseAppLink(value: string | undefined): AppLink | null {
  const url = URL.parse(value?.trim() ?? "");
  if (!url || url.protocol !== "https:") return null;
  if (url.hostname === "apps.apple.com") {
    const id = /\/id(\d+)\/?$/.exec(url.pathname)?.[1];
    return id ? { kind: "store", url: url.href, id } : null;
  }
  if (url.hostname === "testflight.apple.com" && /^\/join\/\w+\/?$/.test(url.pathname)) return { kind: "beta", url: url.href, id: null };
  return null;
}

export const appLink = () => parseAppLink(process.env.NEXT_PUBLIC_APP_LINK);

/** Ce que la page propose : installer l'app, s'inscrire à la liste d'attente, ou rien encore. */
export type Access = "app" | "liste" | "bientot";

export const pageAccess = (app: AppLink | null, waitlist: boolean): Access => (app ? "app" : waitlist ? "liste" : "bientot");
