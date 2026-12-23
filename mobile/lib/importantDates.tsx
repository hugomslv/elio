// Les dates importantes de la personne connectée, partagées entre l'agenda, l'accueil et les notifs.
// Relues au lancement, à chaque changement de région et de jour ; gardées sur le téléphone pour le hors-ligne.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import { datesKey, parseDates, type ImportantDate } from "./dates";
import { useProfile } from "./profile";
import { useToday } from "./today";

/** null tant que rien n'a été lu, ni sur le téléphone ni sur le serveur. */
const DatesContext = createContext<ImportantDate[] | null>(null);

export function DatesProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [dates, setDates] = useState<ImportantDate[] | null>(null);
  const region = JSON.stringify(useProfile().profile?.settings.region ?? null);
  const day = useToday().plan?.date;

  useEffect(() => {
    let alive = true;
    api.dates().then(
      (r) => {
        if (!alive) return;
        setDates(r.dates);
        AsyncStorage.setItem(datesKey(userId), JSON.stringify(r.dates)).catch(() => undefined);
      },
      async () => {
        // Hors ligne, ou serveur pas encore à jour : les dernières dates connues.
        const raw = await AsyncStorage.getItem(datesKey(userId)).catch(() => null);
        if (alive) setDates((d) => d ?? parseDates(raw) ?? []);
      },
    );
    return () => {
      alive = false;
    };
  }, [userId, region, day]);

  return <DatesContext.Provider value={dates}>{children}</DatesContext.Provider>;
}

export const useDates = () => useContext(DatesContext);
