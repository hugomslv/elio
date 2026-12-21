// Conversation avec Elio (POST /api/message), gardée en mémoire le temps de la session.

import * as Haptics from "expo-haptics";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";
import { SITE_URL } from "./env";
import { useToday } from "./today";

export type ChatMessage = {
  id: string;
  from: "me" | "elio" | "notice";
  text: string;
  /** Bouton facultatif sous un avis (ex. vers la page d'abonnement). */
  action?: { label: string; url: string };
};

type ChatState = {
  messages: ChatMessage[];
  thinking: boolean;
  /** Envoie un message ; renvoie false en cas d'échec (le texte peut être rendu à l'utilisateur). */
  send: (text: string) => Promise<boolean>;
};

const KEEP = 12; // échanges affichés : les plus récents
const ChatContext = createContext<ChatState | null>(null);

let seq = 0;
const msg = (m: Omit<ChatMessage, "id">): ChatMessage => ({ ...m, id: `${Date.now()}-${seq++}` });

/** Transforme une erreur d'API en avis lisible. */
function noticeFor(err: unknown): ChatMessage {
  if (err instanceof ApiError && err.status === 402) {
    const url = typeof err.body.url === "string" ? err.body.url : `${SITE_URL}/pricing`;
    return msg({
      from: "notice",
      text: "Pour continuer à parler à Elio, il te faut un abonnement. Ça prend une minute.",
      action: { label: "Voir les abonnements", url },
    });
  }
  if (err instanceof ApiError && err.status === 429) {
    return msg({ from: "notice", text: "Tu as atteint ta limite de messages pour le moment. Réessaie un peu plus tard." });
  }
  const detail = err instanceof ApiError ? err.message : "Erreur inattendue.";
  return msg({ from: "notice", text: `Elio n'a pas pu répondre. ${detail}` });
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const { refresh } = useToday();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [thinking, setThinking] = useState(false);

  const push = useCallback((m: ChatMessage) => setMessages((list) => [...list, m].slice(-KEEP)), []);

  const send = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return false;
      push(msg({ from: "me", text: clean }));
      setThinking(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      try {
        const { reply } = await api.send(clean);
        push(msg({ from: "elio", text: reply }));
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        refresh();
        return true;
      } catch (err) {
        push(noticeFor(err));
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        return false;
      } finally {
        setThinking(false);
      }
    },
    [push, refresh],
  );

  const value = useMemo(() => ({ messages, thinking, send }), [messages, thinking, send]);
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat(): ChatState {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat doit être utilisé sous <ChatProvider>");
  return ctx;
}
