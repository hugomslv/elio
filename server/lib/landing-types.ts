// Types partagés entre le serveur et le navigateur (aucune dépendance).

export type Variant = "a" | "b";

export type Landing = {
  variant: Variant;
  /** L'expérience tourne et ce visiteur compte dedans. */
  experiment: boolean;
  /** Version forcée par ?v= : aperçu, exclu de toutes les statistiques. */
  preview: boolean;
};

/** Cookie posé seulement après consentement, pour garder la même version d'un jour à l'autre. */
export const VARIANT_COOKIE = "elio_variante";
