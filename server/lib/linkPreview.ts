// Aperçu d'un lien (titre, image) lu sur la page elle-même, sans jamais ouvrir de SSRF :
// safeFetch (https public seulement, redirections revérifiées), délai court, lecture bornée.
// Un aperçu raté n'empêche jamais d'enregistrer le lien : on renvoie alors un aperçu vide.

import {
  defaultSiteName,
  EMPTY_PREVIEW,
  linkKind,
  oembedUrl,
  parseOembed,
  parseOpenGraph,
  type LinkKind,
  type Preview,
} from "./peopleMedia-core";
import { safeFetch } from "./safeFetch";

export const PREVIEW_TIMEOUT_MS = 5_000;
/** On ne lit que le début de la page : les balises <meta> sont dans le <head>. */
export const PREVIEW_MAX_BYTES = 256 * 1024;

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** Lit au plus `max` octets du corps puis coupe la connexion. */
export async function readBounded(res: Response, max = PREVIEW_MAX_BYTES): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < max) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const all = new Uint8Array(Math.min(size, max));
  let offset = 0;
  for (const c of chunks) {
    const part = c.subarray(0, all.length - offset);
    all.set(part, offset);
    offset += part.length;
    if (offset >= all.length) break;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(all);
}

async function get(fetcher: Fetcher, url: string, accept: string, signal: AbortSignal): Promise<Response | null> {
  const res = await fetcher(url, {
    headers: { Accept: accept, "User-Agent": "Mozilla/5.0 (compatible; ElioPreview/1.0)" },
    signal,
  });
  return res.ok ? res : null;
}

/** Rejette dès que `signal` expire, même si la promesse n'écoute pas le signal (ex. résolution DNS de safeFetch). */
function before<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

async function fromOembed(fetcher: Fetcher, url: string, kind: LinkKind, signal: AbortSignal): Promise<Preview | null> {
  const endpoint = oembedUrl(url, kind);
  if (!endpoint) return null;
  const res = await get(fetcher, endpoint, "application/json", signal);
  if (!res) return null;
  const preview = parseOembed(JSON.parse(await readBounded(res, 64 * 1024)), url);
  return preview.title || preview.image ? preview : null;
}

async function fromPage(fetcher: Fetcher, url: string, signal: AbortSignal): Promise<Preview> {
  const res = await get(fetcher, url, "text/html,application/xhtml+xml", signal);
  if (!res || !/html/i.test(res.headers.get("content-type") ?? "")) return EMPTY_PREVIEW;
  return parseOpenGraph(await readBounded(res), url);
}

/**
 * Aperçu d'un lien déjà nettoyé (cleanUrl). TikTok et YouTube passent par leur oEmbed public,
 * plus fiable que leurs pages ; les autres par les balises Open Graph. Un lien en http est lu en https.
 * Un seul délai (PREVIEW_TIMEOUT_MS) pour tout : DNS, oEmbed, page et redirections compris.
 */
export async function fetchPreview(
  url: string,
  fetcher: Fetcher = safeFetch,
  timeoutMs = PREVIEW_TIMEOUT_MS,
): Promise<Preview & { kind: LinkKind }> {
  const kind = linkKind(url);
  const https = url.replace(/^http:/i, "https:");
  const signal = AbortSignal.timeout(timeoutMs);
  let preview: Preview = EMPTY_PREVIEW;
  try {
    const read = async () =>
      (await fromOembed(fetcher, https, kind, signal).catch(() => null)) ?? (await fromPage(fetcher, https, signal));
    preview = await before(read(), signal);
  } catch {
    preview = EMPTY_PREVIEW;
  }
  return { kind, ...preview, siteName: preview.siteName ?? defaultSiteName(kind, url) };
}
