// Logique pure des fiches personnes enrichies (ELIO-27) : validation, chemins Storage, type de lien, aperçu OG.
// Aucun appel réseau ni base ici : tout est testé dans tests/peopleMedia-core.test.ts.

import { z } from "zod";
import { relationInput } from "./relation";

export const PEOPLE_BUCKET = "people";
/** Durée de vie des URL signées de lecture : courte, l'app les redemande à chaque ouverture de fiche. */
export const READ_URL_TTL_S = 60 * 60;
/** Taille maximale d'une photo, comme file_size_limit du bucket (migration 014). */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const MAX_PHOTOS_PER_PERSON = 200;
export const MAX_IDEAS = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID.test(s);

/**
 * Les identifiants d'une route imbriquée, dans l'ordre de l'URL :
 * /api/people/<personne>/photos/<photo> -> [personne, photo]. Un segment qui n'est pas un uuid est ignoré.
 */
export function uuidSegments(req: Request): string[] {
  return new URL(req.url).pathname
    .split("/")
    .map((s) => decodeURIComponent(s))
    .filter(isUuid);
}

/** Chemin d'un objet dans le bucket : <owner>/<person>/<uuid>.jpg. */
export function photoPath(owner: string, personId: string, photoId: string): string {
  if (![owner, personId, photoId].every(isUuid)) throw new Error("identifiant invalide");
  return `${owner}/${personId}/${photoId}.jpg`;
}

/** Vrai si le chemin appartient bien à ce compte et à cette fiche (garde-fou avant toute suppression). */
export function pathBelongsTo(path: string, owner: string, personId: string): boolean {
  const [o, p, file, ...rest] = path.split("/");
  return !rest.length && o === owner && p === personId && /^[0-9a-f-]{36}\.jpg$/i.test(file ?? "");
}

/** Vrai si les octets commencent par la signature d'un JPEG (FF D8 FF) : le type déclaré à l'envoi ne suffit pas. */
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** Vrai si les métadonnées Storage d'un envoi sont acceptables : JPEG déclaré, non vide, 5 Mo au plus. */
export function photoMetaOk(info: { size?: unknown; contentType?: unknown }): boolean {
  const size = Number(info.size);
  return info.contentType === "image/jpeg" && Number.isFinite(size) && size > 0 && size <= MAX_PHOTO_BYTES;
}

// ---------- Parcours et suppression de fichiers ----------

/** Le Storage refuse les listes trop longues d'un coup. */
export const REMOVE_BATCH = 100;

export type StorageEntry = { name: string; id: string | null };

/**
 * Tous les fichiers sous `prefix`, sous-dossiers compris (le Storage ne liste qu'un niveau à la fois ;
 * un dossier a un id null). Pur : `list` est passé en paramètre.
 */
export async function listTree(
  prefix: string,
  list: (path: string, offset: number) => Promise<StorageEntry[]>,
  pageSize = 1000,
): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await list(prefix, offset);
    for (const entry of page) {
      const path = `${prefix}/${entry.name}`;
      if (entry.id) out.push(path);
      else out.push(...(await listTree(path, list, pageSize)));
    }
    if (page.length < pageSize) return out;
  }
}

// ---------- Validation des corps de requête ----------

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date AAAA-MM-JJ");

export const memoryInput = z.object({
  text: z.string().trim().min(1).max(2000),
  date: isoDate.nullable().optional(),
});
export type MemoryInput = z.infer<typeof memoryInput>;

export const linkInput = z.object({
  url: z.string().trim().min(1).max(2048),
  note: z.string().trim().max(300).nullable().optional(),
});
export type LinkInput = z.infer<typeof linkInput>;

export const photoInput = z.object({
  kind: z.enum(["avatar", "gallery"]),
  memoryId: z.string().regex(UUID).nullable().optional(),
});
export type PhotoInput = z.infer<typeof photoInput>;

/** Idées libres (cadeau, sortie, truc à faire ensemble) : stockées dans people.gift_ideas. */
export const ideasInput = z.object({
  ideas: z.array(z.string().trim().min(1).max(200)).max(MAX_IDEAS),
});

const lines = (max: number) => z.array(z.string().trim().min(1).max(max)).max(50).transform((l) => [...new Set(l)]);

/** Ce que l'utilisateur remplit lui-même sur la fiche ; chaque liste remplace l'ancienne. */
const detailsInput = z.object({
  /** « AAAA-MM-JJ », ou « MM-JJ » sans l'année ; null efface. */
  birthday: z
    .string()
    .regex(/^(\d{4}-)?\d{2}-\d{2}$/)
    .refine((b) => {
      const day = b.length === 5 ? `2000-${b}` : b;
      return !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
    })
    .nullable()
    .optional(),
  grp: z.string().trim().max(40).nullable().transform((g) => g || null).optional(),
  facts: lines(500).optional(),
  interests: lines(80).optional(),
});
export type PersonDetails = z.infer<typeof detailsInput>;

/** PATCH d'une fiche : les idées, la relation pour l'utilisateur (ELIO-49), les informations ; au moins un champ. */
export const personPatchInput = detailsInput
  .extend({ ideas: ideasInput.shape.ideas.optional(), relationToMe: relationInput.optional() })
  .refine((b) => Object.values(b).some((v) => v !== undefined), "rien à modifier");

/** Lit et valide un corps JSON ; null s'il est absent ou invalide. */
export async function readBody<T>(req: Request, schema: z.ZodType<T>): Promise<T | null> {
  const parsed = schema.safeParse(await req.json().catch(() => undefined));
  return parsed.success ? parsed.data : null;
}

// ---------- Liens ----------

export type LinkKind = "tiktok" | "instagram" | "youtube" | "other";

/**
 * Adresse propre d'un lien donné par l'utilisateur : http(s) seulement, sans identifiants,
 * « tiktok.com/... » sans schéma accepté. null si ce n'est pas une adresse web.
 */
export function cleanUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || !url.hostname.includes(".")) return null;
  url.hash = "";
  return url.toString();
}

/**
 * Vrai si le lien figure bien dans le texte (même adresse une fois nettoyée) : Elio ne range jamais
 * un lien que Claude aurait inventé ou déformé.
 */
export function urlMentioned(url: string, text: string): boolean {
  const wanted = cleanUrl(url);
  if (!wanted) return false;
  return text
    .split(/[\s<>"'«»()[\]]+/)
    .map((t) => t.replace(/[.,;:!?…]+$/, ""))
    .some((t) => t.includes(".") && cleanUrl(t) === wanted);
}

const hostIs = (host: string, domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));

/** Reconnaît TikTok, Instagram et YouTube d'après le domaine. */
export function linkKind(url: string): LinkKind {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "other";
  }
  if (hostIs(host, ["tiktok.com"])) return "tiktok";
  if (hostIs(host, ["instagram.com", "instagr.am"])) return "instagram";
  if (hostIs(host, ["youtube.com", "youtu.be", "youtube-nocookie.com"])) return "youtube";
  return "other";
}

export type Preview = { title: string | null; image: string | null; siteName: string | null };
export const EMPTY_PREVIEW: Preview = { title: null, image: null, siteName: null };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Texte court et propre : entités décodées, espaces réduits, coupé à `max` caractères ; null si vide. */
export function cleanText(s: string | null | undefined, max = 200): string | null {
  if (!s) return null;
  const text = decodeEntities(s).replace(/\s+/g, " ").trim();
  if (!text) return null;
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : text;
}

/** Adresse d'image absolue en https, résolue depuis la page ; null sinon (pas de http ni de data:). */
export function cleanImageUrl(raw: string | null | undefined, base: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(decodeEntities(raw.trim()), base);
    return url.protocol === "https:" && url.toString().length <= 2048 ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Attributs d'une balise <meta ...> : nom en minuscules -> valeur. */
function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z:_-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? "";
  }
  return out;
}

/** Aperçu d'une page HTML : og:title / twitter:title / <title>, og:image, og:site_name. */
export function parseOpenGraph(html: string, pageUrl: string): Preview {
  const meta = new Map<string, string>();
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attributes(m[0]);
    const key = (a.property ?? a.name ?? "").toLowerCase();
    if (key && a.content !== undefined && !meta.has(key)) meta.set(key, a.content);
  }
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  return {
    title: cleanText(meta.get("og:title") ?? meta.get("twitter:title") ?? titleTag),
    image: cleanImageUrl(meta.get("og:image:secure_url") ?? meta.get("og:image") ?? meta.get("twitter:image"), pageUrl),
    siteName: cleanText(meta.get("og:site_name"), 80),
  };
}

/** Adresse oEmbed publique (sans clé) pour TikTok et YouTube ; null pour les autres. */
export function oembedUrl(url: string, kind: LinkKind): string | null {
  const q = encodeURIComponent(url);
  if (kind === "tiktok") return `https://www.tiktok.com/oembed?url=${q}`;
  if (kind === "youtube") return `https://www.youtube.com/oembed?format=json&url=${q}`;
  return null;
}

/** Aperçu tiré d'une réponse oEmbed (title, thumbnail_url, provider_name). */
export function parseOembed(json: unknown, pageUrl: string): Preview {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  return {
    title: cleanText(str(o.title)),
    image: cleanImageUrl(str(o.thumbnail_url), pageUrl),
    siteName: cleanText(str(o.provider_name), 80),
  };
}

/** Nom lisible par défaut du site d'un lien. */
export function defaultSiteName(kind: LinkKind, url: string): string {
  if (kind === "tiktok") return "TikTok";
  if (kind === "instagram") return "Instagram";
  if (kind === "youtube") return "YouTube";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Lien";
  }
}
