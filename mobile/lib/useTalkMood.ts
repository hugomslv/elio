// Humeur d'Elio sur l'écran Parler : repos → écoute quand tu parles → réfléchit pendant l'appel →
// content à la réponse ; il dort la nuit ou après une longue pause. Le choix lui-même est dans pickMood().

import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "./chat";
import { CONTENT_MS, IDLE_MS, pickMood, type Mood } from "./mascot";
import { useNow } from "./useNow";

export function useTalkMood({
  listening,
  thinking,
  messages,
  draft,
}: {
  listening: boolean;
  thinking: boolean;
  messages: ChatMessage[];
  draft: string;
}): Mood {
  const now = useNow();
  const [lastReplyAt, setLastReplyAt] = useState<number | null>(null);
  const [lastActivityAt, setLastActivityAt] = useState(() => Date.now());
  // Rendu forcé quand « content » ou l'inactivité arrivent à échéance.
  const [, setTick] = useState(0);

  // Une nouvelle réponse d'Elio (pas celles déjà là en ouvrant l'écran).
  const lastElio = messages.findLast((m) => m.from === "elio")?.id ?? null;
  const seen = useRef(lastElio);
  useEffect(() => {
    if (lastElio === seen.current) return;
    seen.current = lastElio;
    setLastReplyAt(Date.now());
    const t = setTimeout(() => setTick((n) => n + 1), CONTENT_MS);
    return () => clearTimeout(t);
  }, [lastElio]);

  useEffect(() => {
    setLastActivityAt(Date.now());
    const t = setTimeout(() => setTick((n) => n + 1), IDLE_MS);
    return () => clearTimeout(t);
  }, [listening, thinking, draft, messages.length]);

  return pickMood({ listening, thinking, lastReplyAt, lastActivityAt, now: Date.now(), hour: now.getHours() });
}
