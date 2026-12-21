// Profil et réglages (GET/PATCH /api/profile), et état de l'introduction (drapeau local et drapeau du compte).

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";
import {
  ONBOARDING_DONE_KEY,
  onboardingSync,
  PROFILE_FIRST_LOAD_MS,
  profilePatch,
  shouldShowOnboarding,
  withTimeout,
  type ProfileChanges,
} from "./onboarding";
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
  /** Coupe Gmail : Elio ne lit plus les mails et oublie ce qu'il en avait tiré. */
  disconnectGmail: () => Promise<void>;
  /** Fin de l'introduction (terminée ou passée) : on ne la remontre plus, sur aucun appareil du compte. */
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
  // La décision automatique se prend une seule fois, au lancement. Si le profil arrive plus tard
  // (réseau lent, nouvel essai depuis les Réglages), on ne bascule pas l'app dans l'introduction
  // sous les doigts de l'utilisateur.
  const [decided, setDecided] = useState(false);
  // Enregistrements en file : le serveur fusionne les réglages à partir de ce qu'il a lu, deux PATCH
  // simultanés (rythme puis mode de déplacement) s'écraseraient.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const load = useCallback(async (timeoutMs?: number) => {
    try {
      const next = await (timeoutMs ? withTimeout(api.profile(), timeoutMs) : api.profile());
      setProfile(next);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger ton profil.");
    } finally {
      setLoaded(true);
    }
  }, []);
  const refresh = useCallback(() => load(), [load]);

  useEffect(() => {
    // Au lancement, l'écran de lancement attend le profil : jamais plus de quelques secondes.
    load(PROFILE_FIRST_LOAD_MS);
    AsyncStorage.getItem(ONBOARDING_DONE_KEY)
      .then((v) => setDone(v === "1"))
      .catch(() => setDone(false));
  }, [load]);

  const save = useCallback((changes: ProfileChanges) => {
    const run = queue.current.catch(() => undefined).then(() => api.updateProfile(profilePatch(changes)));
    queue.current = run;
    return run.then((next) => {
      setProfile(next);
      setError(null);
      return next;
    });
  }, []);

  const disconnectGoogle = useCallback(async () => {
    await api.googleDisconnect();
    setProfile((p) => (p ? { ...p, googleConnected: false, gmailConnected: false } : p));
  }, []);

  const disconnectGmail = useCallback(async () => {
    await api.gmailDisconnect();
    setProfile((p) => (p ? { ...p, gmailConnected: false } : p));
  }, []);

  const rememberLocally = useCallback(() => {
    setDone(true);
    AsyncStorage.setItem(ONBOARDING_DONE_KEY, "1").catch(() => {
      // Pas grave : au pire, l'introduction se proposera de nouveau tant que le prénom manque.
    });
  }, []);

  const finishOnboarding = useCallback(() => {
    rememberLocally();
    setActive(false);
    // Le compte s'en souvient pour les autres appareils ; hors ligne, ce sera fait au prochain lancement.
    save({ onboarded: true }).catch(() => undefined);
  }, [rememberLocally, save]);

  // Une fois le profil lu, on accorde le drapeau local et celui du compte (une seule fois par lancement).
  const synced = useRef(false);
  useEffect(() => {
    if (!profile || done === null || synced.current) return;
    synced.current = true;
    const step = onboardingSync(done, profile.onboarded);
    if (step === "remember") rememberLocally();
    else if (step === "upload") save({ onboarded: true }).catch(() => undefined);
  }, [profile, done, rememberLocally, save]);

  const replayOnboarding = useCallback(() => setActive(true), []);

  const ready = loaded && done !== null;
  const firstLaunch = !decided && shouldShowOnboarding({
    profileLoaded: ready && profile !== null,
    firstName: profile?.firstName,
    done: done ?? false,
    onboarded: profile?.onboarded,
  });
  const showOnboarding = active || firstLaunch;

  useEffect(() => {
    if (!ready || decided) return;
    if (firstLaunch) setActive(true);
    setDecided(true);
  }, [ready, decided, firstLaunch]);

  const value = useMemo(
    () => ({ profile, error, ready, showOnboarding, refresh, save, disconnectGoogle, disconnectGmail, finishOnboarding, replayOnboarding }),
    [profile, error, ready, showOnboarding, refresh, save, disconnectGoogle, disconnectGmail, finishOnboarding, replayOnboarding],
  );
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileState {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error("useProfile doit être utilisé sous <ProfileProvider>");
  return ctx;
}
