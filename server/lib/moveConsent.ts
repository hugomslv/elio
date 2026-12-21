// Mode « demander avant de déplacer » : la partie pure (comprendre oui/non, formuler la proposition).
// La partie base de données est dans pendingMoves.ts.

import { overlaps, type Busy, type Interval } from "./planner";
import { humanSlot } from "./time";

/** Une proposition reste valable 6 heures, et seulement jusqu'au message suivant. */
export const PENDING_TTL_MS = 6 * 3_600_000;

export type Consent = "yes" | "no";

// Formes normalisées (minuscules, sans accents ni ponctuation) : « vas-y » s'écrit « vas y ».
const YES = [
  "oui", "ouais", "ouaip", "ok", "okay", "oki", "okok", "yes", "yep", "go", "vas y", "va y", "allez y", "allez",
  "d accord", "dac", "daccord", "carrement", "parfait", "je confirme", "confirme", "c est bon", "c est ok",
  "ca marche", "ca roule", "top", "nickel", "volontiers", "bien sur", "fais le", "valide", "👍",
];
const NO = [
  "non", "nan", "nope", "no", "annule", "annuler", "laisse", "laisse tomber", "pas maintenant", "surtout pas",
  "pas question", "ne bouge rien", "touche a rien", "ne touche a rien", "ne change rien", "👎",
];
const FILLER = ["merci", "stp", "svp", "s il te plait", "beaucoup", "elio", "bah", "ben", "euh", "oh", "ah", "alors"];

function normalize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // accents
    .replace(/[\u{1F3FB}-\u{1F3FF}\uFE0F]/gu, "") // couleurs de peau, sélecteurs de variante
    .replace(/[^\p{L}\p{N}\p{Extended_Pictographic}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

type Phrase = { words: string[]; kind: Consent | "filler" };

const PHRASES: Phrase[] = [
  ...YES.map((p) => ({ words: normalize(p), kind: "yes" as const })),
  ...NO.map((p) => ({ words: normalize(p), kind: "no" as const })),
  ...FILLER.map((p) => ({ words: normalize(p), kind: "filler" as const })),
].sort((a, b) => b.words.length - a.words.length); // la plus longue d'abord : « laisse tomber » avant « laisse »

/**
 * Le message est-il une simple réponse oui ou non ? « Oui vas-y merci » = yes, « non laisse tomber » = no.
 * Tout le reste (« oui mais plutôt vendredi », « oui non ») = null : c'est un vrai message, Claude s'en occupe.
 */
export function parseConsent(text: string): Consent | null {
  const words = normalize(text);
  const seen = new Set<Consent>();
  let i = 0;
  while (i < words.length) {
    const match = PHRASES.find((p) => p.words.every((w, k) => words[i + k] === w));
    if (!match) return null;
    if (match.kind !== "filler") seen.add(match.kind);
    i += match.words.length;
  }
  return seen.size === 1 ? [...seen][0] : null;
}

/** « Je peux déplacer « X » jeudi 27 décembre à 18 h. Tu confirmes ? » */
export function proposalText(moves: { title: string; start: number }[]): string {
  const lines = moves.map((m) => `Je peux déplacer « ${m.title} » ${humanSlot(m.start)}.`);
  return [...lines, moves.length > 1 ? "Tu confirmes ces déplacements ?" : "Tu confirmes ?"].join("\n");
}

/** Le créneau proposé est-il toujours libre au moment où l'utilisateur dit oui ? */
export function stillFree(slot: Interval, busy: Busy[], taskId: string, duringSchool: boolean): boolean {
  return !busy.some((b) => b.id !== taskId && !(duringSchool && b.kind === "school") && overlaps(b, slot));
}
