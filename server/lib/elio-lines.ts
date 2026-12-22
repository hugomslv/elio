// Ce que dit Elio sur la page d'accueil. Tout est écrit à l'avance, sans IA ni coût. Les questions libres du chat passent par lib/site-chat-core.ts.
// Même règle que lib/site.ts : rien d'invérifiable, pas de prix, pas de prénom de vrais proches.

import type { SectionId } from "./analytics-events";
import type { Access } from "./app-link";
import type { Variant } from "./landing-types";

export type Mood = "pote" | "joie" | "ecoute" | "pense" | "dort";
export type Line = { text: string; mood: Mood };

const ENDINGS: Record<Access, Line[]> = {
  app: [
    { text: "Allez, on y va ? Je t'attends.", mood: "joie" },
    { text: "Raconte-moi ta semaine, je m'occupe du reste.", mood: "ecoute" },
  ],
  liste: [
    { text: "Laisse-moi ton adresse, je te fais signe.", mood: "ecoute" },
    { text: "Promis, un seul e-mail.", mood: "joie" },
  ],
  bientot: [{ text: "Je me prépare. À très vite !", mood: "joie" }],
};

/** Deux phrases au plus par section : la première en arrivant, la seconde si on reste. */
export function sectionLines(variant: Variant, access: Access): Partial<Record<SectionId, Line[]>> {
  const ending = ENDINGS[access];
  return {
    hero:
      variant === "a"
        ? [
            { text: "Dis-moi tout, même en vrac.", mood: "ecoute" },
            { text: "Une question ? Touche-moi.", mood: "pote" },
          ]
        : [
            { text: "Vas-y, vide ta tête. Je trie.", mood: "ecoute" },
            { text: "Une question ? Touche-moi.", mood: "pote" },
          ],
    comment: [
      { text: "Un resto tombe sur tes révisions ? Je les décale.", mood: "pense" },
      { text: "Et je te dis toujours ce que j'ai bougé.", mood: "pote" },
    ],
    etudiants: [
      { text: "Je pose rien sur tes cours.", mood: "pote" },
      { text: "Tout ce qui est bleu, c'est moi.", mood: "joie" },
    ],
    benefices: [
      { text: "Le matin, je t'envoie ta liste.", mood: "pote" },
      { text: "Zoé, c'est le 23. T'as pensé au cadeau ?", mood: "pense" },
    ],
    faq: [{ text: "Tu peux aussi me demander à moi. Touche-moi.", mood: "ecoute" }],
    liste_attente: ending,
    cta_final: ending,
  };
}

export const SIGNED_UP: Line = { text: "C'est noté ! À très vite.", mood: "joie" };

export type ChatEntry = { id: string; q: string; a: string };

/** Le petit chat : les mêmes questions que la FAQ (mêmes `id`), mais c'est Elio qui répond. */
export const chatEntries = (access: Access): readonly ChatEntry[] => [
  { id: "elio", q: "Tu fais quoi ?", a: "Tu me parles en vrac, je range. Les rendez-vous vont dans ton Google Agenda, les tâches dans un trou de ta semaine, et je retiens ce que tu me dis sur tes proches." },
  { id: "quand", q: "Je peux t'avoir quand ?", a: access === "app" ? "Maintenant ! Je suis prêt, il te faut juste un iPhone." : "Bientôt. Je suis pas encore ouvert au public, mon app iPhone est en préparation." },
  { id: "horaire", q: "Tu connais HyperPlanning ?", a: "Oui, si ton école autorise l'export iCal. Tu me colles ton lien une fois et je tiens compte de tes cours." },
  { id: "deplacer", q: "Tu touches à mes rendez-vous ?", a: "Jamais. Je bouge seulement ce qui est flexible, comme une révision ou des courses. Tes cours et tes rendez-vous restent où ils sont." },
  { id: "prix", q: "Tu coûtes combien ?", a: "Mon prix n'est pas encore fixé." },
  { id: "donnees", q: "Et mes données ?", a: "Elles servent à faire marcher ton assistant. Elles ne sont ni vendues ni utilisées pour de la pub. Tes messages sont analysés par Claude, l'IA d'Anthropic." },
];
