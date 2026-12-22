import type { NextConfig } from "next";
import { appPageRewrites } from "./lib/appPages";

const nextConfig: NextConfig = {
  // node-ical et web-push tournent côté serveur uniquement.
  serverExternalPackages: ["node-ical", "web-push"],
  // Avant les fichiers : la page normale existe à la même adresse.
  rewrites: async () => ({ beforeFiles: appPageRewrites(), afterFiles: [], fallback: [] }),
};

export default nextConfig;
