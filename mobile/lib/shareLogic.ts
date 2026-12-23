// Logique pure du partage vers Elio (ELIO-19) : ce qui arrive du bouton Partager d'iOS,
// la taille des captures avant envoi et le corps de POST /api/share. Testée dans tests/shareLogic.test.ts.

import type { ShareIntent } from "expo-share-intent";

/** Bornes alignées sur le serveur (server/lib/share-core.ts). */
export const SHARE_LIMITS = { maxImages: 3, maxTextChars: 8000, maxNoteChars: 1000 } as const;

/** Côté le plus long d'une capture envoyée : assez pour lire une conversation, léger à envoyer (~300 Ko). */
export const MAX_IMAGE_SIDE = 1568;
export const JPEG_QUALITY = 0.7;

export type SharedImage = { uri: string; width: number | null; height: number | null };

/** Contenu partagé, nettoyé : ce que l'écran « Partagé avec Elio » montre et envoie. */
export type SharedContent = { text: string | null; url: string | null; images: SharedImage[] };

/** Ce que renvoie POST /api/share. */
/** `date` (« AAAA-MM-JJ ») : jour du rendez-vous ou échéance de la tâche (ELIO-58 ; absent d'un ancien serveur). */
export type SavedItem = { kind: "event" | "task" | "person" | "note"; label: string; date?: string };
export type ShareResult = { source: string | null; saved: SavedItem[]; reply: string; draft: string | null };

/** Corps de POST /api/share. */
export type ShareBody = { text?: string; url?: string; note?: string; images?: { data: string }[] };

/** Types d'images que l'on sait lire (HEIC est converti en JPEG avant l'envoi). */
const IMAGE_TYPES = /^image\/(jpe?g|png|heic|heif|webp|gif)$/i;

const clean = (s: string | null | undefined) => s?.replace(/\r\n?/g, "\n").trim() || null;

/**
 * Transforme ce que livre expo-share-intent en contenu affichable.
 * Le texte qui n'est que le lien est retiré (iOS envoie souvent l'URL en double) ; on garde au plus 3 images.
 * Renvoie null s'il n'y a rien d'exploitable (vidéo, PDF…).
 */
export function normalizeShare(intent: Pick<ShareIntent, "text" | "webUrl" | "files">): SharedContent | null {
  const url = clean(intent.webUrl);
  let text = clean(intent.text);
  if (text && url && text === url) text = null;
  if (text && text.length > SHARE_LIMITS.maxTextChars) text = text.slice(0, SHARE_LIMITS.maxTextChars);
  const images = (intent.files ?? [])
    .filter((f) => IMAGE_TYPES.test(f.mimeType) && !!f.path)
    .slice(0, SHARE_LIMITS.maxImages)
    .map((f) => ({ uri: f.path.startsWith("/") ? `file://${f.path}` : f.path, width: f.width, height: f.height }));
  if (!text && !url && !images.length) return null;
  return { text, url, images };
}

/**
 * Taille à donner à une capture avant l'envoi : on réduit le côté le plus long à MAX_IMAGE_SIDE.
 * null si l'image est déjà assez petite (ou de taille inconnue : on la garde, compressée).
 */
export function resizeFor(width: number | null, height: number | null, max = MAX_IMAGE_SIDE): { width: number } | { height: number } | null {
  if (!width || !height || (width <= max && height <= max)) return null;
  return width >= height ? { width: max } : { height: max };
}

/** Corps de la requête : champs vides omis, mot de l'utilisateur nettoyé et borné. */
export function buildShareBody(content: SharedContent, note: string, imagesBase64: string[]): ShareBody {
  const body: ShareBody = {};
  if (content.text) body.text = content.text;
  if (content.url) body.url = content.url;
  const n = clean(note);
  if (n) body.note = n.slice(0, SHARE_LIMITS.maxNoteChars);
  if (imagesBase64.length) body.images = imagesBase64.map((data) => ({ data }));
  return body;
}

/** Titre de l'aperçu, selon ce qui a été partagé. */
export function shareTitle(content: SharedContent): string {
  const n = content.images.length;
  if (n > 1) return `${n} captures`;
  if (n === 1) return "Une capture";
  if (content.text) return "Un message";
  return "Un lien";
}

/** Le lien sans « https:// » ni « www. », pour l'aperçu. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
}

/** Lien ouvert par l'extension de partage (« elio://dataUrl=elioShareKey ») : on le renvoie vers l'accueil, l'app ouvre ensuite l'écran de partage. */
export function redirectSharePath(path: string): string {
  return path.includes("dataUrl=") ? "/" : path;
}

/** Titre de la réponse, selon ce qui a été rangé. */
export function resultTitle(result: Pick<ShareResult, "saved">): string {
  if (!result.saved.length) return "C'est lu";
  return result.saved.length === 1 ? "C'est rangé" : `${result.saved.length} choses rangées`;
}
