// Brouillons de notes sur le téléphone (ELIO-16) : lecture, écriture et envoi de ceux qu'une fermeture de l'app
// a laissés. Chaque brouillon appartient au compte qui l'a tapé. La logique est dans noteDraftLogic.ts.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, ApiError } from "./api";
import { afterFlush, draftIdsOf, draftKey, isBlankDraft, parseDraft, type NoteDraft } from "./noteDraftLogic";
import { supabase } from "./supabase";

/** Notes ouvertes dans l'éditeur : c'est lui qui enregistre leur brouillon, l'envoi groupé n'y touche pas. */
const editing = new Set<string>();

/** Le compte connecté ; null sans session (rien n'est lu ni écrit). */
async function accountId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  return data.session?.user.id ?? null;
}

export async function readDraft(id: string): Promise<NoteDraft | null> {
  const user = await accountId();
  return user ? parseDraft(await AsyncStorage.getItem(draftKey(user, id)).catch(() => null)) : null;
}

export async function writeDraft(id: string, draft: NoteDraft): Promise<void> {
  const user = await accountId();
  if (user) await AsyncStorage.setItem(draftKey(user, id), JSON.stringify(draft)).catch(() => undefined);
}

export async function clearDraft(id: string): Promise<void> {
  const user = await accountId();
  if (user) await AsyncStorage.removeItem(draftKey(user, id)).catch(() => undefined);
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
 * Envoie au serveur les brouillons du compte connecté restés sur le téléphone (app fermée avant l'enregistrement).
 * Une note supprimée entre-temps est recréée si son brouillon a du contenu. Renvoie vrai si une note a changé.
 */
export function flushDrafts(): Promise<boolean> {
  running ??= flush().finally(() => {
    running = null;
  });
  return running;
}

async function flush(): Promise<boolean> {
  const user = await accountId();
  if (!user) return false;
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  let changed = false;
  for (const id of draftIdsOf(keys, user)) {
    if (editing.has(id)) continue;
    // Changement de compte en cours de route : on s'arrête, le reste attendra son propriétaire.
    if ((await accountId()) !== user) break;
    const key = draftKey(user, id);
    const draft = parseDraft(await AsyncStorage.getItem(key).catch(() => null));
    // Illisible ou vide : rien à envoyer (un brouillon vide n'efface jamais une note qui a du contenu).
    if (!draft || isBlankDraft(draft)) {
      await AsyncStorage.removeItem(key).catch(() => undefined);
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
      if ((await accountId()) !== user) break;
      next = await api.createNote(body).then(
        () => "drop" as const,
        () => "keep" as const,
      );
    }
    if (next === "keep") continue;
    // Brouillon envoyé (ou à oublier) : il ne doit pas revenir, sauf si l'éditeur l'a repris entre-temps.
    if (!editing.has(id)) await AsyncStorage.removeItem(key).catch(() => undefined);
    changed = true;
  }
  return changed;
}
