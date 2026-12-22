// « J'ai compris » (écran Parler, ELIO-47) : chaque élément rangé par Elio devient une carte
// icône + titre + détail, comme sur la maquette. Logique pure, testée dans tests/heard.test.ts.
// Les libellés viennent de `saved` (POST /api/message, server/lib/share-core.ts summarizeSaved) :
// « Titre, 18.1 à 08:00 » pour un rendez-vous, « Titre (avant le 20.1) » pour une tâche avec échéance.

import type { IconName } from "../components/Icon";
import type { ChatMessage } from "./chat";
import type { SavedItem } from "./shareLogic";

/** Couleur de la carte : violet pour l'agenda, cyan pour la to-do, gris pour le reste (DA v2). */
export type HeardTone = "school" | "accent" | "neutral";

export type HeardCard = { icon: IconName; tone: HeardTone; title: string; detail: string };

const EVENT = /^(.+), (\S+) à (\d{1,2}:\d{2})$/;
const TASK = /^(.+) \(avant le (\S+)\)$/;

export function heardCard(item: SavedItem): HeardCard {
  switch (item.kind) {
    case "event": {
      const m = EVENT.exec(item.label);
      return m
        ? { icon: "cal", tone: "school", title: m[1], detail: `${m[2]} · ${m[3]}` }
        : { icon: "cal", tone: "school", title: item.label, detail: "Dans ton agenda" };
    }
    case "task": {
      const m = TASK.exec(item.label);
      return m
        ? { icon: "clock", tone: "accent", title: m[1], detail: `Dans ta to-do · avant le ${m[2]}` }
        : { icon: "clock", tone: "accent", title: item.label, detail: "Dans ta to-do" };
    }
    case "person":
      return { icon: "user", tone: "neutral", title: item.label, detail: "Retenu dans tes proches" };
    case "note":
      return { icon: "note", tone: "neutral", title: item.label, detail: "Ajouté à tes notes" };
  }
}

/**
 * Le dernier échange, seul affiché sur l'écran Parler : ce que tu as dit (citation en grand),
 * puis les réponses d'Elio et les avis qui ont suivi. null tant que tu n'as rien dit.
 */
export function lastExchange(messages: readonly ChatMessage[]): { said: ChatMessage; after: ChatMessage[] } | null {
  const i = messages.findLastIndex((m) => m.from === "me");
  return i === -1 ? null : { said: messages[i], after: messages.slice(i + 1) };
}
