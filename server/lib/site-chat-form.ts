// Chat public d'Elio : ce que la page et le serveur partagent (sans zod, pour ne pas alourdir la page).

export const MAX_QUESTION = 300;
/** Questions libres par jour et par adresse IP. */
export const VISITOR_LIMIT = 3;
/** Échanges précédents renvoyés avec la question, pour qu'Elio comprenne « et pour Outlook ? ». */
export const MAX_HISTORY = 3;

export type Exchange = { q: string; a: string };
export type SiteChatBody = { question: string; history: Exchange[] };

/** `debit` : ce visiteur va trop vite. `visiteur` : il a posé ses questions du jour. `plafond` : plus de réponses de l'IA aujourd'hui. `panne` : tout le reste. */
export type SiteChatError = "invalide" | "debit" | "visiteur" | "plafond" | "panne";
export type SiteChatReply = { answer: string } | { error: SiteChatError };

/** Ce que dit Elio quand l'IA ne répond pas. Les questions à choisir marchent toujours. */
export const EXCUSES: Record<SiteChatError, string> = {
  invalide: "J'ai pas compris ta question. Tu peux la redire plus simplement ?",
  debit: "Doucement ! Laisse-moi souffler quelques minutes.",
  visiteur: `${VISITOR_LIMIT} questions par jour, c'est ma limite ici. Reviens demain ! Les questions toutes prêtes marchent toujours.`,
  plafond: "J'ai déjà beaucoup parlé aujourd'hui, je reprends demain. En attendant, il y a les questions fréquentes en bas de la page.",
  panne: "Oups, j'ai perdu le fil. Réessaie dans un instant.",
};
