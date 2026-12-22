import { cookies, headers } from "next/headers";
import { clientIp } from "./clientIp";
import { VARIANT_COOKIE, type Landing } from "./landing-types";
import { chooseLanding } from "./variant-core";

/**
 * Version de la page d'accueil pour cette requête, décidée avant le rendu (aucun clignotement).
 * Éteinte par défaut : LANDING_EXPERIMENT=1 et LANDING_AB_SALT l'allument. ?v=a et ?v=b marchent toujours.
 */
export async function readLanding(searchParams: Promise<Record<string, string | string[] | undefined>>): Promise<Landing> {
  const [params, h, c] = await Promise.all([searchParams, headers(), cookies()]);
  const enabled = process.env.LANDING_EXPERIMENT === "1";
  if (enabled && !process.env.LANDING_AB_SALT) console.error("LANDING_AB_SALT manque : le test A/B reste éteint");
  return chooseLanding({
    forced: params.v,
    cookie: c.get(VARIANT_COOKIE)?.value,
    ip: clientIp(h),
    userAgent: h.get("user-agent"),
    enabled,
    salt: process.env.LANDING_AB_SALT,
    now: Date.now(),
  });
}
