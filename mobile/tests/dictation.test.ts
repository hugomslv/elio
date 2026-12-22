import { describe, expect, it } from "vitest";
import {
  dictationMessage,
  dictationReducer,
  errorKind,
  IDLE,
  initialTalkMode,
  MAX_LISTEN_MS,
  NOTHING_HEARD_MS,
  shouldStop,
  SILENCE_MS,
  transcriptOf,
  VOICE_VOLUME,
  volumeToLevel,
  type DictationEvent,
  type DictationState,
} from "../lib/dictation";

const run = (events: DictationEvent[], from: DictationState = IDLE) => events.reduce(dictationReducer, from);
const listening = (at = 0) => run([{ type: "press", at }, { type: "started", at }]);

describe("dictationReducer", () => {
  it("appui → démarrage → écoute", () => {
    const s1 = run([{ type: "press", at: 10 }]);
    expect(s1.phase).toBe("starting");
    const s2 = dictationReducer(s1, { type: "started", at: 50 });
    expect(s2).toMatchObject({ phase: "listening", startedAt: 50, heardAt: 50 });
  });

  it("affiche le texte intermédiaire et date la dernière parole", () => {
    const s = run([{ type: "result", transcript: "Exam de maths", isFinal: false, at: 400 }], listening());
    expect(transcriptOf(s)).toBe("Exam de maths");
    expect(s.heardAt).toBe(400);
  });

  it("un même texte intermédiaire ne repousse pas le silence", () => {
    const s = run(
      [
        { type: "result", transcript: "Sport mardi", isFinal: false, at: 400 },
        { type: "result", transcript: "Sport mardi", isFinal: false, at: 1200 },
      ],
      listening(),
    );
    expect(s.heardAt).toBe(400);
  });

  it("assemble les segments définitifs (Android en écoute continue)", () => {
    const s = run(
      [
        { type: "result", transcript: "Sport mardi", isFinal: true, at: 100 },
        { type: "result", transcript: "et jeudi", isFinal: false, at: 200 },
      ],
      listening(),
    );
    expect(transcriptOf(s)).toBe("Sport mardi et jeudi");
  });

  it("une voix forte compte comme parole, un bruit faible non", () => {
    const base = listening();
    expect(dictationReducer(base, { type: "volume", value: VOICE_VOLUME, at: 900 }).heardAt).toBe(900);
    expect(dictationReducer(base, { type: "volume", value: 1, at: 900 }).heardAt).toBe(0);
  });

  it("silence après la phrase → arrêt, puis fin → envoi", () => {
    const s = run(
      [
        { type: "result", transcript: "Rappelle-moi l'anniv de Maya", isFinal: false, at: 1000 },
        { type: "tick", at: 1000 + SILENCE_MS - 1 },
      ],
      listening(),
    );
    expect(s.phase).toBe("listening");
    const stopping = dictationReducer(s, { type: "tick", at: 1000 + SILENCE_MS });
    expect(stopping.phase).toBe("stopping");
    const done = run(
      [
        { type: "result", transcript: "Rappelle-moi l'anniv de Maya.", isFinal: true, at: 2600 },
        { type: "end" },
      ],
      stopping,
    );
    expect(done.phase).toBe("done");
    expect(transcriptOf(done)).toBe("Rappelle-moi l'anniv de Maya.");
  });

  it("nouvel appui pendant l'écoute → arrêt et envoi", () => {
    const s = run(
      [
        { type: "result", transcript: "Sport", isFinal: false, at: 100 },
        { type: "press", at: 200 },
      ],
      listening(),
    );
    expect(s.phase).toBe("stopping");
    expect(dictationReducer(s, { type: "end" }).phase).toBe("done");
  });

  it("appui pendant le démarrage → annulé", () => {
    expect(run([{ type: "press", at: 0 }, { type: "press", at: 10 }])).toEqual(IDLE);
  });

  it("fin sans rien entendu → échec « rien entendu »", () => {
    expect(run([{ type: "end" }], listening())).toMatchObject({ phase: "failed", error: "nothing" });
  });

  it("permission refusée → échec", () => {
    expect(run([{ type: "press", at: 0 }, { type: "error", code: "not-allowed" }])).toMatchObject({
      phase: "failed",
      error: "permission",
    });
  });

  it("no-speech après des mots reconnus → on envoie quand même", () => {
    const s = run(
      [
        { type: "result", transcript: "Exam lundi", isFinal: false, at: 100 },
        { type: "error", code: "no-speech" },
      ],
      listening(),
    );
    expect(s.phase).toBe("done");
    expect(transcriptOf(s)).toBe("Exam lundi");
  });

  it("aborted est ignoré, et les événements tardifs après reset aussi", () => {
    const s = listening();
    expect(dictationReducer(s, { type: "error", code: "aborted" })).toBe(s);
    const reset = dictationReducer(s, { type: "reset" });
    expect(run([{ type: "result", transcript: "x", isFinal: true, at: 1 }, { type: "end" }], reset)).toEqual(IDLE);
  });

  it("on peut relancer après un envoi ou un échec", () => {
    const failed = run([{ type: "end" }], listening());
    expect(dictationReducer(failed, { type: "press", at: 5 })).toMatchObject({ phase: "starting", error: null, committed: "" });
  });
});

describe("shouldStop", () => {
  const s = (committed: string, startedAt: number, heardAt: number) => ({ committed, interim: "", startedAt, heardAt });
  it("attend le silence après la parole", () => {
    expect(shouldStop(s("salut", 0, 1000), 1000 + SILENCE_MS - 1)).toBe(false);
    expect(shouldStop(s("salut", 0, 1000), 1000 + SILENCE_MS)).toBe(true);
  });
  it("laisse le temps de commencer à parler", () => {
    expect(shouldStop(s("", 0, 0), SILENCE_MS * 2)).toBe(false);
    expect(shouldStop(s("", 0, 0), NOTHING_HEARD_MS)).toBe(true);
  });
  it("coupe une écoute trop longue", () => {
    expect(shouldStop(s("bla", 0, MAX_LISTEN_MS), MAX_LISTEN_MS)).toBe(true);
  });
});

describe("volumeToLevel", () => {
  it("borne -2..10 vers 0..1", () => {
    expect(volumeToLevel(-2)).toBe(0);
    expect(volumeToLevel(0)).toBe(0);
    expect(volumeToLevel(10)).toBe(1);
    expect(volumeToLevel(25)).toBe(1);
    expect(volumeToLevel(Number.NaN)).toBe(0);
  });
  it("croît avec le volume et fait vivre une voix normale", () => {
    expect(volumeToLevel(2)).toBeLessThan(volumeToLevel(5));
    expect(volumeToLevel(4)).toBeGreaterThan(0.5);
  });
});

describe("errorKind / dictationMessage", () => {
  it("traduit les codes natifs", () => {
    expect(errorKind("aborted")).toBeNull();
    expect(errorKind("not-allowed")).toBe("permission");
    expect(errorKind("no-speech")).toBe("nothing");
    expect(errorKind("network")).toBe("network");
    expect(errorKind("busy")).toBe("other");
  });
  it("messages en français", () => {
    expect(dictationMessage("nothing")).toMatch(/rien entendu/);
    expect(dictationMessage("permission")).toMatch(/Réglages/);
    expect(dictationMessage("network")).toMatch(/connexion/);
  });
});

describe("initialTalkMode", () => {
  it("un brouillon ouvre la saisie, même avec listen=1", () => {
    expect(initialTalkMode({ draft: "Maya aime le thé", listen: "1", dictation: true })).toBe("text");
  });
  it("listen=1 lance l'écoute, ou le micro du clavier sans vraie dictée", () => {
    expect(initialTalkMode({ draft: "", listen: "1", dictation: true })).toBe("listen");
    expect(initialTalkMode({ draft: " ", listen: ["true"], dictation: false })).toBe("voice");
  });
  it("sans paramètre : le gros bouton", () => {
    expect(initialTalkMode({ draft: "", listen: undefined, dictation: true })).toBeNull();
    expect(initialTalkMode({ draft: "", listen: "0", dictation: true })).toBeNull();
  });
});
