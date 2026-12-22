import type { Landing } from "@/lib/landing-types";

/** Dit à <Analytics /> quelle version vient d'être rendue. À poser une fois dans chaque version de la page d'accueil. */
export function LandingMarker({ landing }: { landing: Landing }) {
  return <span hidden data-landing={landing.variant} data-experiment={landing.experiment} data-preview={landing.preview} />;
}
