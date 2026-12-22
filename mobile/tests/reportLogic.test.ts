import { describe, expect, it } from "vitest";
import { REPORT_MAX, reportMailUrl } from "../lib/reportLogic";

const bodyOf = (url: string | null) => new URL(url!).searchParams.get("body")!;

describe("reportMailUrl", () => {
  it("prépare un mail lisible, avec la réponse citée", () => {
    const url = reportMailUrl(" aide@exemple.test ", "C'est noté & rangé : 100 % à 15 h ?");
    expect(url).toMatch(/^mailto:aide@exemple\.test\?subject=Signaler%20une%20r/);
    expect(url).not.toContain("+"); // « + » s'afficherait tel quel dans Mail
    expect(bodyOf(url)).toContain("« C'est noté & rangé : 100 % à 15 h ? »");
  });

  it("sans adresse valide, rien : l'app ouvre l'aide", () => {
    for (const a of [null, undefined, "", "  ", "pas une adresse", "a@b.ch?bcc=x@y.z"]) expect(reportMailUrl(a, "Bonjour")).toBeNull();
  });

  it("coupe une réponse trop longue sans casser un emoji", () => {
    const body = bodyOf(reportMailUrl("aide@exemple.test", "🎉".repeat(REPORT_MAX + 5)));
    expect(body).toContain(`${"🎉".repeat(REPORT_MAX)}… »`);
  });
});
