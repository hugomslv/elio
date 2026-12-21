// Profil et réglages (GET/PATCH /api/profile), et état de l'introduction (drapeau local).

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";
import { ONBOARDING_DONE_KEY, profilePatch, shouldShowOnboarding, type ProfileChanges } from "./onboarding";
import type { Profile } from "./types";

type ProfileState = {
  profile: Profile | null;
  error: string | null;
  /** Le profil et le drapeau local ont été lus (ou la lecture a échoué) : on peut décider. */
  ready: boolean;
  /** L'introduction doit s'afficher à la place des onglets. */
  showOnboarding: boolean;
  refresh: () => Promise<void>;
  /** Enregistre des changements ; lève une ApiError avec le message du serveur en cas de refus. */
  save: (changes: ProfileChanges) => Promise<Profile>;
  disconnectGoogle: () => Promise<void>;
  /** Fin de l'introduction (terminée ou passée) : on ne la remontre plus sur cet appareil. */
  finishOnboarding: () => void;
  /** « Revoir l'introduction » depuis les réglages. */
  replayOnboarding: () => void;
};

const ProfileContext = createContext<ProfileState | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [done, setDone] = useState<boolean | null>(null);
  // Introduction en cours (ou redemandée) : elle reste affichée jusqu'au bout, même une fois
  // le prénom enregistré à la deuxième étape.
  const [active, setActive] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setProfile(await api.profile());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger ton profil.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    AsyncStorage.getItem(ONBOARDING_DONE_KEY)
      .then((v) => setDone(v === "1"))
      .catch(() => setDone(false));
  }, [refresh]);

  const save = useCallback(async (changes: ProfileChanges) => {
    const next = await api.updateProfile(profilePatch(changes));
    setProfile(next);
    setError(null);
    return next;
  }, []);

  const disconnectGoogle = useCallback(async () => {
    await api.googleDisconnect();
    setProfile((p) => (p ? { ...p, googleConnected: false } : p));
  }, []);

  const finishOnboarding = useCallback(() => {
    setDone(true);
    setActive(false);
    AsyncStorage.setItem(ONBOARDING_DONE_KEY, "1").catch(() => {
      // Pas grave : au pire, l'introduction se proposera de nouveau tant que le prénom manque.
    });
  }, []);

  const replayOnboarding = useCallback(() => setActive(true), []);

  const ready = loaded && done !== null;
  const showOnboarding = shouldShowOnboarding({
    profileLoaded: ready && profile !== null,
    firstName: profile?.firstName,
    done: done ?? false,
    replay: active,
  });

  useEffect(() => {
    if (showOnboarding) setActive(true);
  }, [showOnboarding]);

  const value = useMemo(
    () => ({ profile, error, ready, showOnboarding, refresh, save, disconnectGoogle, finishOnboarding, replayOnboarding }),
    [profile, error, ready, showOnboarding, refresh, save, disconnectGoogle, finishOnboarding, replayOnboarding],
  );
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileState {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error("useProfile doit être utilisé sous <ProfileProvider>");
  return ctx;
}
