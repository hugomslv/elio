// Courrier vu depuis Aujourd'hui et la to-do : colis et réponses à valider, relus à chaque retour sur l'écran.

import { useFocusEffect } from "expo-router";
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { api } from "./api";
import { useProfile } from "./profile";
import type { MailOverview } from "./types";

export function useMail(): {
  gmail: boolean;
  mail: MailOverview | null;
  setMail: Dispatch<SetStateAction<MailOverview | null>>;
  reload: () => void;
} {
  const { profile } = useProfile();
  const gmail = !!profile?.gmailConnected;
  const [mail, setMail] = useState<MailOverview | null>(null);

  const reload = useCallback(() => {
    if (!gmail) return setMail(null);
    api
      .mail()
      .then(setMail)
      .catch(() => undefined); // le courrier est un plus : la to-do reste utilisable sans lui
  }, [gmail]);
  useFocusEffect(reload);

  return { gmail, mail, setMail, reload };
}
