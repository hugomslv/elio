import { describe, expect, it } from "vitest";
import { parseConsent, proposalText, stillFree } from "@/lib/moveConsent";
import type { Busy } from "@/lib/planner";
import { localToMs } from "@/lib/time";

describe("parseConsent : réponse à une proposition de déplacement", () => {
  it.each(["oui", "Oui !", "ok", "OK.", "vas-y", "Vas y", "ouais vas-y merci", "d'accord", "D’accord 👍", "c'est bon", "ça marche", "👍🏽", "oui stp", "Oui, vas-y !"])(
    "« %s » = oui",
    (text) => expect(parseConsent(text)).toBe("yes"),
  );

  it.each(["non", "Non.", "nan", "non merci", "laisse tomber", "Non, ne touche à rien", "annule", "pas maintenant", "👎"])(
    "« %s » = non",
    (text) => expect(parseConsent(text)).toBe("no"),
  );

  it.each(["", "   ", "oui mais plutôt vendredi", "ok et ajoute un rdv chez le dentiste", "oui non", "non c'est bon", "merci", "pas sûr", "ok pour demain mais pas jeudi"])(
    "« %s » n'est pas une simple réponse",
    (text) => expect(parseConsent(text)).toBeNull(),
  );
});

describe("proposalText", () => {
  const start = localToMs("2026-12-31", "18:00");

  it("propose un déplacement et demande confirmation", () => {
    expect(proposalText([{ title: "Réviser l'allemand", start }])).toBe(
      "Je peux déplacer « Réviser l'allemand » jeudi 31 décembre à 18 h.\nTu confirmes ?",
    );
  });

  it("regroupe plusieurs déplacements dans une seule question", () => {
    const text = proposalText([
      { title: "A", start },
      { title: "B", start: start + 3_600_000 },
    ]);
    expect(text.split("\n")).toHaveLength(3);
    expect(text).toMatch(/Tu confirmes ces déplacements \?$/);
  });
});

describe("stillFree", () => {
  const slot = { start: localToMs("2026-12-31", "18:00"), end: localToMs("2026-12-31", "19:00") };
  const cours: Busy = { id: "c", title: "Cours", kind: "school", ...slot };
  const self: Busy = { id: "t1", title: "Moi", kind: "flexible", ...slot };

  it("ignore la tâche elle-même", () => expect(stillFree(slot, [self], "t1", false)).toBe(true));
  it("détecte un nouvel élément sur le créneau", () => expect(stillFree(slot, [cours], "t1", false)).toBe(false));
  it("laisse passer un cours pour une petite tâche autorisée à l'école", () => expect(stillFree(slot, [cours], "t1", true)).toBe(true));
});
