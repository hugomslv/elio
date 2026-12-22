// Logique pure de la dictée dans l'écran Parler (ELIO-34) : écoute → envoi, détection du silence,
// niveau de voix pour le halo, messages d'erreur en français. Aucun module natif ici : le pont vers
// expo-speech-recognition est dans lib/speech.ts et le hook dans lib/useDictation.ts.
// Testée dans tests/dictation.test.ts.

/** Silence après la dernière parole entendue avant d'envoyer la phrase. */
export const SILENCE_MS = 1500;
/** Sans aucun mot reconnu au bout de ce délai, on arrête : « Je n'ai rien entendu ». */
export const NOTHING_HEARD_MS = 8000;
/** Garde-fou : une prise de parole ne dure jamais plus longtemps. */
export const MAX_LISTEN_MS = 60_000;
/** Volume (échelle -2..10 de expo-speech-recognition) à partir duquel on considère que tu parles encore. */
export const VOICE_VOLUME = 4;

export type DictationPhase =
  /** Rien en cours (le gros bouton Parler). */
  | "idle"
  /** Permissions demandées, reconnaissance en cours de démarrage. */
  | "starting"
  /** Elio écoute : texte intermédiaire en direct. */
  | "listening"
  /** Arrêt demandé (silence ou appui) : on attend le résultat final et la fin. */
  | "stopping"
  /** La phrase est prête à partir chez Elio (`text`). */
  | "done"
  /** Échec : `error` dit pourquoi ; l'écran repasse au clavier. */
  | "failed";

export type DictationState = {
  phase: DictationPhase;
  /** Morceaux définitifs (Android découpe une écoute continue en segments). */
  committed: string;
  /** Morceau en cours, encore susceptible de changer. */
  interim: string;
  startedAt: number;
  /** Dernière fois qu'on a entendu parler (mot reconnu ou volume de voix). */
  heardAt: number;
  error: DictationError | null;
};

export type DictationError = "permission" | "unavailable" | "nothing" | "network" | "language" | "interrupted" | "other";

export type DictationEvent =
  | { type: "press"; at: number }
  | { type: "started"; at: number }
  | { type: "result"; transcript: string; isFinal: boolean; at: number }
  | { type: "volume"; value: number; at: number }
  | { type: "tick"; at: number }
  | { type: "error"; code: string }
  | { type: "end" }
  /** Retour au repos sans rien envoyer (« Clavier », écran fermé, phrase envoyée, erreur affichée). */
  | { type: "reset" };

export const IDLE: DictationState = { phase: "idle", committed: "", interim: "", startedAt: 0, heardAt: 0, error: null };

const join = (a: string, b: string) => [a.trim(), b.trim()].filter(Boolean).join(" ");

/** Le texte entendu jusqu'ici, tel qu'on l'affiche et l'envoie. */
export const transcriptOf = (s: Pick<DictationState, "committed" | "interim">) => join(s.committed, s.interim);

const active = (phase: DictationPhase) => phase === "starting" || phase === "listening" || phase === "stopping";

/** Fin de l'écoute : la phrase part si on a entendu quelque chose, sinon « rien entendu ». */
function finish(s: DictationState): DictationState {
  const text = transcriptOf(s);
  return text ? { ...s, phase: "done", committed: text, interim: "" } : { ...s, phase: "failed", error: "nothing" };
}

/** Code d'erreur de expo-speech-recognition → raison affichable (null : on l'ignore). */
export function errorKind(code: string): DictationError | null {
  switch (code) {
    case "aborted":
      return null;
    case "not-allowed":
      return "permission";
    case "service-not-allowed":
      return "unavailable";
    case "no-speech":
    case "speech-timeout":
    case "nomatch":
      return "nothing";
    case "network":
      return "network";
    case "language-not-supported":
      return "language";
    case "interrupted":
      return "interrupted";
    default:
      return "other";
  }
}

/** Message affiché au-dessus du clavier quand la dictée n'a pas marché. */
export function dictationMessage(error: DictationError): string {
  switch (error) {
    case "permission":
      return "Elio n'a pas accès au micro ou à la reconnaissance vocale. Autorise-les dans Réglages > Elio, ou écris-lui.";
    case "unavailable":
      return "La dictée n'est pas disponible sur ce téléphone (active Siri et Dictée dans Réglages). Écris à Elio en attendant.";
    case "nothing":
      return "Je n'ai rien entendu. Réessaie ou écris-moi.";
    case "network":
      return "La dictée a besoin d'internet. Vérifie ta connexion ou écris-moi.";
    case "language":
      return "La dictée en français n'est pas disponible sur ce téléphone. Écris-moi plutôt.";
    case "interrupted":
      return "La dictée a été interrompue (appel, Siri…). Réessaie ou écris-moi.";
    case "other":
      return "La dictée n'a pas marché. Écris-moi plutôt.";
  }
}

/**
 * Machine d'état de la dictée. Le hook appelle stop() quand on passe à « stopping », envoie la phrase
 * en « done » et ouvre le clavier en « failed », puis remet à zéro avec « reset ».
 */
export function dictationReducer(s: DictationState, e: DictationEvent): DictationState {
  switch (e.type) {
    case "press":
      if (s.phase === "idle" || s.phase === "done" || s.phase === "failed") {
        return { ...IDLE, phase: "starting", startedAt: e.at, heardAt: e.at };
      }
      // Appui pendant le démarrage : on annule. Pendant l'écoute : on envoie ce qui a été dit
      // (si rien, finish() dira « rien entendu »).
      if (s.phase === "starting") return IDLE;
      return s.phase === "listening" ? { ...s, phase: "stopping" } : s;
    case "started":
      return s.phase === "starting" ? { ...s, phase: "listening", startedAt: e.at, heardAt: e.at } : s;
    case "result": {
      if (!active(s.phase)) return s;
      const before = transcriptOf(s);
      const next = e.isFinal
        ? { ...s, committed: join(s.committed, e.transcript), interim: "" }
        : { ...s, interim: e.transcript };
      return transcriptOf(next) !== before ? { ...next, heardAt: e.at } : next;
    }
    case "volume":
      return active(s.phase) && e.value >= VOICE_VOLUME ? { ...s, heardAt: Math.max(s.heardAt, e.at) } : s;
    case "tick":
      return s.phase === "listening" && shouldStop(s, e.at) ? { ...s, phase: "stopping" } : s;
    case "error": {
      if (!active(s.phase)) return s;
      const kind = errorKind(e.code);
      if (kind === null) return s;
      // « Rien entendu » après des mots reconnus (fin d'écoute iOS) : on garde la phrase.
      if (kind === "nothing" && transcriptOf(s)) return finish(s);
      return { ...s, phase: "failed", error: kind };
    }
    case "end":
      return active(s.phase) ? finish(s) : s;
    case "reset":
      return IDLE;
  }
}

/** Faut-il arrêter l'écoute maintenant ? (silence après la phrase, rien entendu, ou trop long) */
export function shouldStop(s: Pick<DictationState, "committed" | "interim" | "startedAt" | "heardAt">, now: number): boolean {
  if (now - s.startedAt >= MAX_LISTEN_MS) return true;
  if (!transcriptOf(s)) return now - s.startedAt >= NOTHING_HEARD_MS;
  return now - s.heardAt >= SILENCE_MS;
}

/**
 * Volume de expo-speech-recognition (-2..10, 0 ou moins = inaudible) → niveau du halo (0..1).
 * Courbe en racine : une voix normale (3-6) fait déjà bien vivre le halo.
 */
export function volumeToLevel(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.sqrt(Math.min(value, 10) / 10);
}

/** Comment ouvrir l'écran Parler : brouillon à relire, écoute directe (elio://talk?listen=1) ou gros bouton. */
export function initialTalkMode({
  draft,
  listen,
  dictation,
}: {
  draft: string;
  listen: string | string[] | undefined;
  dictation: boolean;
}): "text" | "listen" | "voice" | null {
  if (draft.trim()) return "text";
  const wanted = Array.isArray(listen) ? listen[0] : listen;
  if (wanted !== "1" && wanted !== "true") return null;
  // Sans vraie dictée (Expo Go), « écoute » = la saisie ouverte pour le micro du clavier, comme le bouton Parler.
  return dictation ? "listen" : "voice";
}
