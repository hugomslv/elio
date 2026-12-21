import { describe, expect, it } from "vitest";
import { APP_RETURN_URL, googleResultPage } from "@/lib/googlePage";

describe("page de fin de connexion Google", () => {
  it("invite à revenir dans l'app après succès", async () => {
    const res = googleResultPage("connected");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(APP_RETURN_URL).toBe("elio://google-connected");
    expect(html).toContain(`href="elio://google-connected"`);
    expect(html).toContain("Google Agenda est connecté");
  });

  it("signale un lien expiré à l'app", async () => {
    const res = googleResultPage("expired");
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("elio://google-connected?status=expired");
  });
});
