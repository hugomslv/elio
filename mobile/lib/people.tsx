// Les personnes de l'entourage (GET /api/people), partagées entre la liste et la fiche.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";
import type { Person } from "./types";

type PeopleState = {
  people: Person[] | null;
  error: string | null;
  refreshing: boolean;
  refresh: (pull?: boolean) => Promise<void>;
};

const PeopleContext = createContext<PeopleState | null>(null);

export function PeopleProvider({ children }: { children: ReactNode }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    try {
      setPeople(await api.people());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger tes proches.");
    } finally {
      if (pull) setRefreshing(false);
    }
  }, []);

  const value = useMemo(() => ({ people, error, refreshing, refresh }), [people, error, refreshing, refresh]);
  return <PeopleContext.Provider value={value}>{children}</PeopleContext.Provider>;
}

export function usePeople(): PeopleState {
  const ctx = useContext(PeopleContext);
  if (!ctx) throw new Error("usePeople doit être utilisé sous <PeopleProvider>");
  return ctx;
}
