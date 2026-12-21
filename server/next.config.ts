import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // node-ical et web-push tournent côté serveur uniquement.
  serverExternalPackages: ["node-ical", "web-push"],
};

export default nextConfig;
