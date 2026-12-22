// Session Supabase partagée dans toute l'app.

import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { clearDeviceToken } from "./deviceToken";
import { clearNudges } from "./nudgeDevice";
import { ONBOARDING_DONE_KEY } from "./onboarding";
import { supabase } from "./supabase";

type SessionState = { session: Session | null; ready: boolean };

const SessionContext = createContext<SessionState>({ session: null, ready: false });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ session: null, ready: false });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setState({ session: data.session, ready: true }));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setState({ session, ready: true });
      // Session expirée sans passer par la déconnexion de l'app (jeton de rafraîchissement refusé) :
      // plus moyen de prévenir le serveur, on oublie au moins le jeton de notification ici.
      // Le drapeau local de l'introduction appartient au compte qui part : sinon un autre compte
      // connecté ensuite sur ce téléphone le verrait comme « déjà vue » et l'enverrait au serveur.
      if (event === "SIGNED_OUT") {
        clearDeviceToken().catch(() => undefined);
        clearNudges().catch(() => undefined);
        AsyncStorage.removeItem(ONBOARDING_DONE_KEY).catch(() => undefined);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
