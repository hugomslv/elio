// Brouillons de notes (ELIO-16), logique pure : ce qui est tapé dans l'éditeur est gardé sur le téléphone
// jusqu'à ce que le serveur l'ait reçu, pour survivre à une fermeture de l'app. Testé dans tests/noteDrafts.test.ts.

/** Ce que l'éditeur modifie d'une note (le titre tel qu'affiché, voir editorTitle). */
export type NoteDraft = { title: string; text: string };

/**
 * Clés AsyncStorage, une par compte et par note : « elio.noteDraft.<compte>.<note> ». Le compte est dans la clé :
 * sur un téléphone partagé, le brouillon de A n'est jamais envoyé avec la session de B, et A le retrouve en revenant.
 */
export const DRAFT_PREFIX = "elio.noteDraft.";

const accountPrefix = (userId: string) => `${DRAFT_PREFIX}${userId}.`;

export const draftKey = (userId: string, noteId: string) => `${accountPrefix(userId)}${noteId}`;

/** Les notes qui ont un brouillon du compte connecté, parmi toutes les clés du téléphone. */
export function draftIdsOf(keys: readonly string[], userId: string): string[] {
  const prefix = accountPrefix(userId);
  return keys.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)).filter((id) => id && !id.includes("."));
}

/** Lit un brouillon enregistré ; null s'il est illisible. */
export function parseDraft(raw: string | null): NoteDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as unknown;
    if (d && typeof d === "object" && typeof (d as NoteDraft).title === "string" && typeof (d as NoteDraft).text === "string") {
      return { title: (d as NoteDraft).title, text: (d as NoteDraft).text };
    }
  } catch {
    // brouillon abîmé : on l'ignore
  }
  return null;
}

/** Un brouillon sans titre ni texte : rien à garder. */
export const isBlankDraft = (d: NoteDraft) => !d.title.trim() && !d.text.trim();

/**
 * À l'ouverture de la note : le brouillon à reprendre, s'il diffère de ce que le serveur a. Il gagne : ce sont
 * des frappes que le serveur n'a jamais reçues. Un brouillon vide n'efface jamais une note : il est ignoré.
 */
export function draftToRestore(server: NoteDraft, draft: NoteDraft | null): NoteDraft | null {
  if (!draft || isBlankDraft(draft)) return null;
  return draft.title === server.title && draft.text === server.text ? null : draft;
}

/**
 * Envoi d'un brouillon resté sur le téléphone (app fermée avant l'enregistrement), selon la réponse du serveur
 * au PATCH : « drop » l'oublie, « create » recrée la note (supprimée entre-temps, mais il y avait du contenu),
 * « keep » le garde pour un prochain essai (réseau, panne).
 */
export function afterFlush(draft: NoteDraft, status: "ok" | number): "drop" | "create" | "keep" {
  if (status === "ok") return "drop";
  if (status === 404) return isBlankDraft(draft) ? "drop" : "create";
  // Note refusée par le serveur (invalide, trop longue) : la renvoyer telle quelle échouerait toujours.
  if (status === 400 || status === 413 || status === 422) return "drop";
  // Réseau, panne, session expirée, limite : on réessaiera.
  return "keep";
}
