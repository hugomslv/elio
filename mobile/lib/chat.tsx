// Conversation avec Elio (POST /api/message), gardée en mémoire le temps de la session.

import * as Haptics from "expo-haptics";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { api, ApiError } from "./api";
import { SITE_URL } from "./env";
import { chatNotice, errorMessage } from "./errors";
import { usePeople } from "./people";
import type { SavedItem } from "./shareLogic";
import { useToday } from "./today";

export type ChatMessage = {
  id: string;
  from: "me" | "elio" | "notice";
  text: string;
  /** Bouton facultatif sous un avis (ex. vers la page d'abonnement). */
  action?: { label: string; url: string };
  /** Réponse d'Elio : ce qu'il a rangé (cartes « J'ai compris » de l'écran Parler). */
  saved?: SavedItem[];
};

/** Issue d'un envoi : la réponse d'Elio et ce qu'il a rangé, ou l'avis d'erreur affiché. */
export type SendOutcome = { ok: true; reply: string; saved: SavedItem[] } | { ok: false; error: string };

type ChatState = {
  messages: ChatMessage[];
  thinking: boolean;
  /** Texte en cours dans la zone de saisie (partagé pour pouvoir la préremplir). */
  draft: string;
  setDraft: Dispatch<SetStateAction<string>>;
  /** Envoie un message ; en cas d'échec (ok: false), le texte peut être rendu à l'utilisateur. */
  send: (text: string) => Promise<SendOutcome>;
};

const KEEP = 12; // échanges affichés : les plus récents
const ChatContext = createContext<ChatState | null>(null);

let seq = 0;
const msg = (m: Omit<ChatMessage, "id">): ChatMessage => ({ ...m, id: `${Date.now()}-${seq++}` });

/** Transforme une erreur d'API en avis lisible. */
function noticeFor(err: unknown): ChatMessage {
  const notice =
    err instanceof ApiError
      ? chatNotice(err.status, err.body, SITE_URL)
      : { text: `Elio n'a pas pu répondre. ${errorMessage(500, {})}` };
  return msg({ from: "notice", ...notice });
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const { refresh } = useToday();
  const { refresh: refreshPeople } = usePeople();
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [thinking, setThinking] = useState(false);

  const push = useCallback((m: ChatMessage) => setMessages((list) => [...list, m].slice(-KEEP)), []);

  const send = useCallback(
    async (text: string): Promise<SendOutcome> => {
      const clean = text.trim();
      if (!clean) return { ok: false, error: "Message vide." };
      push(msg({ from: "me", text: clean }));
      setThinking(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      try {
        const { reply, saved = [] } = await api.send(clean);
        push(msg({ from: "elio", text: reply, saved }));
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        // Elio a pu planifier une tâche ou retenir quelqu'un : on recharge les deux.
        refresh();
        refreshPeople();
        return { ok: true, reply, saved };
      } catch (err) {
        const notice = noticeFor(err);
        push(notice);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        return { ok: false, error: notice.text };
      } finally {
        setThinking(false);
      }
    },
    [push, refresh, refreshPeople],
  );

  const value = useMemo(
    () => ({ messages, thinking, draft, setDraft, send }),
    [messages, thinking, draft, send],
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatState {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat doit être utilisé sous <ChatProvider>");
  return ctx;
}
