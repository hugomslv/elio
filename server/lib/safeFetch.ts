// Lecture d'une URL fournie par l'utilisateur (lien iCal) sans ouvrir de SSRF :
// https uniquement, ni localhost ni adresse privée, et chaque redirection est revérifiée.
// Limite connue : entre la résolution DNS et la connexion, un DNS malveillant pourrait changer d'avis (rebinding).

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class UnsafeUrl extends Error {}

const MAX_REDIRECTS = 3;

/** Vrai pour une IPv4 interne : boucle locale, réseau privé, lien local, CGNAT, multicast, réservée… */
function privateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/** Vrai si l'adresse IP (v4 ou v6) n'est pas publique. */
export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) return privateV4(ip);
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]);
  if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(v6)) {
    // ::ffff:7f00:1 = 127.0.0.1 écrit en hexadécimal
    const [hi, lo] = v6.slice(7).split(":").map((h) => parseInt(h, 16));
    return privateV4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  return (
    v6 === "::" ||
    v6 === "::1" ||
    /^f[cd]/.test(v6) || // fc00::/7, adresses uniques locales
    /^fe[89ab]/.test(v6) || // fe80::/10, lien local
    /^ff/.test(v6) || // multicast
    /^64:ff9b:/.test(v6) || // NAT64 vers de l'IPv4 éventuellement interne
    /^2002:/.test(v6) // 6to4
  );
}

/** Lève UnsafeUrl si l'URL n'est pas une adresse https publique. */
export async function assertPublicHttps(raw: string | URL): Promise<URL> {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new UnsafeUrl("https uniquement");
  if (url.username || url.password) throw new UnsafeUrl("identifiants dans l'URL");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new UnsafeUrl("adresse locale");
  }
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);
  if (!addresses.length || addresses.some(isPrivateIp)) throw new UnsafeUrl("adresse interne");
  return url;
}

/** fetch qui refuse les adresses internes, y compris après une redirection. */
export async function safeFetch(raw: string, init: RequestInit = {}): Promise<Response> {
  let url = await assertPublicHttps(raw);
  for (let hop = 0; ; hop++) {
    const res = await fetch(url, { ...init, redirect: "manual" });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!location) return res;
    if (hop >= MAX_REDIRECTS) throw new UnsafeUrl("trop de redirections");
    url = await assertPublicHttps(new URL(location, url));
  }
}
