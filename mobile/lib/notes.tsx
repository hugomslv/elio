// Les notes (GET /api/notes), partagées entre la liste, l'éditeur et le graphe.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";
import { flushDrafts } from "./noteDrafts";
import type { Note } from "./types";

type NotesState = {
  notes: Note[] | null;
  error: string | null;
  refreshing: boolean;
  refresh: (pull?: boolean) => Promise<void>;
  /** Met une note à jour (ou l'ajoute) en tête de liste, sans recharger. */
  upsert: (note: Note) => void;
  remove: (id: string) => void;
};

const NotesContext = createContext<NotesState | null>(null);

export function NotesProvider({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    try {
      // Brouillons laissés par une fermeture de l'app (ELIO-16) : envoyés d'abord, la liste les montre déjà.
      await flushDrafts().catch(() => false);
      setNotes(await api.notes());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger tes notes.");
    } finally {
      if (pull) setRefreshing(false);
    }
  }, []);

  const upsert = useCallback((note: Note) => setNotes((xs) => [note, ...(xs ?? []).filter((n) => n.id !== note.id)]), []);
  const remove = useCallback((id: string) => setNotes((xs) => xs && xs.filter((n) => n.id !== id)), []);

  const value = useMemo(
    () => ({ notes, error, refreshing, refresh, upsert, remove }),
    [notes, error, refreshing, refresh, upsert, remove],
  );
  return <NotesContext.Provider value={value}>{children}</NotesContext.Provider>;
}

export function useNotes(): NotesState {
  const ctx = useContext(NotesContext);
  if (!ctx) throw new Error("useNotes doit être utilisé sous <NotesProvider>");
  return ctx;
}
