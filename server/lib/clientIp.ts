/** Adresse du visiteur. Sur Vercel, ces en-têtes sont réécrits par la plateforme : on ne peut pas les falsifier. */
export function clientIp(headers: Pick<Headers, "get">): string | null {
  return headers.get("x-real-ip")?.trim() || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
}
