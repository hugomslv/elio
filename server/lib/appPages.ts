// Pages du site que l'app ouvre dans son navigateur intégré, avec ?app=1 : même texte, sans menu, pied de page ni mesure
// d'audience (Apple 3.1.1, détails de confidentialité). next.config.ts les sert depuis app/(app)/dans-app/[page].

export const APP_PAGES = ["confidentialite", "aide", "cgv", "mentions-legales"] as const;
export type AppPage = (typeof APP_PAGES)[number];

/** Réécritures vers la version sans habillage. L'adresse affichée ne change pas. */
export const appPageRewrites = () =>
  APP_PAGES.map((page) => ({
    source: `/${page}`,
    has: [{ type: "query" as const, key: "app", value: "1" }],
    destination: `/dans-app/${page}`,
  }));

/** Le même lien en gardant ?app=1, ou null si la page n'existe pas sans habillage (compte, prix, accueil). */
export function appHref(href: string): string | null {
  const [path, hash] = href.split("#");
  if (path === "") return href; // ancre de la même page
  if (!APP_PAGES.some((page) => path === `/${page}`)) return null;
  return `${path}?app=1${hash ? `#${hash}` : ""}`;
}
