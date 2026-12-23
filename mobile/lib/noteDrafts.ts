// Brouillons de notes sur le téléphone (ELIO-16) : lecture, écriture et envoi de ceux qu'une fermeture de l'app
// a laissés. La logique est dans noteDraftLogic.ts.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, ApiError } from "./api";
import { afterFlush, draftKey, DRAFT_PREFIX, parseDraft, isBlankDraft, type NoteDraft } from "./noteDraftLogic";

/** Notes ouvertes dans l'éditeur : c'est lui qui enregistre leur brouillon, l'envoi groupé n'y touche pas. */
const editing = new Set<string>();

export async function readDraft(id: string): Promise<NoteDraft | null> {
  return parseDraft(await AsyncStorage.getItem(draftKey(id)).catch(() => null));
}

export function writeDraft(id: string, draft: NoteDraft): Promise<void> {
  return AsyncStorage.setItem(draftKey(id), JSON.stringify(draft)).catch(() => undefined);
}

export function clearDraft(id: string): Promise<void> {
  return AsyncStorage.removeItem(draftKey(id)).catch(() => undefined);
}

/** L'éditeur prend la main sur le brouillon d'une note ; la fonction rendue la lui reprend. */
export function holdDraft(id: string): () => void {
  editing.add(id);
  return () => {
    editing.delete(id);
  };
}

const statusOf = (err: unknown) => (err instanceof ApiError ? err.status : 0);

let running: Promise<boolean> | null = null;

/**
 * Envoie au serveur les brouillons restés sur le téléphone (app fermée avant l'enregistrement).
 * Une note supprimée entre-temps est recréée si son brouillon a du contenu. Renvoie vrai si une note a changé.
 */
export function flushDrafts(): Promise<boolean> {
  running ??= flush().finally(() => {
    running = null;
  });
  return running;
}

async function flush(): Promise<boolean> {
  const keys = (await AsyncStorage.getAllKeys().catch(() => [] as readonly string[])).filter((k) => k.startsWith(DRAFT_PREFIX));
  let changed = false;
  for (const key of keys) {
    const id = key.slice(DRAFT_PREFIX.length);
    if (editing.has(id)) continue;
    const draft = await readDraft(id);
    // Illisible ou vide : rien à envoyer (un brouillon vide n'efface jamais une note qui a du contenu).
    if (!draft || isBlankDraft(draft)) {
      await clearDraft(id);
      continue;
    }
    const body = { title: draft.title.trim() || null, text: draft.text };
    let next = afterFlush(
      draft,
      await api.updateNote(id, body).then(
        () => "ok" as const,
        (err: unknown) => statusOf(err),
      ),
    );
    if (next === "create") {
      next = await api.createNote(body).then(
        () => "drop" as const,
        () => "keep" as const,
      );
    }
    if (next === "keep") continue;
    // Brouillon envoyé (ou à oublier) : il ne doit pas revenir, sauf si l'éditeur l'a repris entre-temps.
    if (!editing.has(id)) await clearDraft(id);
    changed = true;
  }
  return changed;
}
