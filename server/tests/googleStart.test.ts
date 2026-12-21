import { beforeEach, describe, expect, it, vi } from "vitest";
import { emailFromIdToken } from "@/lib/gcal";
import { escapeHtml, googleConfirmPage, googleResultPage, maskEmail } from "@/lib/googlePage";
import { sameOrigin } from "@/lib/googleOAuth";

describe("maskEmail", () => {
  it("ne garde que la première lettre avant l'@ et le domaine", () => {
    expect(maskEmail("xavier@gmail.com")).toBe("x•••@gmail.com");
    expect(maskEmail("a@b.ch")).toBe("a•••@b.ch");
    expect(maskEmail("élodie.muller@edu.ge.ch")).toBe("é•••@edu.ge.ch");
  });
  it("ne révèle rien d'une valeur qui n'est pas un e-mail", () => {
    expect(maskEmail("pas-un-mail")).toBe("•••");
    expect(maskEmail("@gmail.com")).toBe("•••");
  });
});

describe("escapeHtml", () => {
  it("neutralise les caractères spéciaux", () => {
    expect(escapeHtml(`<a href="x">'&`)).toBe("&#60;a href=&#34;x&#34;&#62;&#39;&#38;");
  });
});

const idToken = (claims: object) =>
  ["eyJhbGciOiJSUzI1NiJ9", Buffer.from(JSON.stringify(claims)).toString("base64url"), "signature"].join(".");

describe("emailFromIdToken", () => {
  it("lit l'e-mail vérifié du compte Google", () => {
    expect(emailFromIdToken(idToken({ email: "y@gmail.com", email_verified: true }))).toBe("y@gmail.com");
    expect(emailFromIdToken(idToken({ email: "ÿves@gmail.com" }))).toBe("ÿves@gmail.com");
  });
  it("renvoie null si l'e-mail manque, n'est pas vérifié ou si le jeton est illisible", () => {
    expect(emailFromIdToken(undefined)).toBeNull();
    expect(emailFromIdToken("abc")).toBeNull();
    expect(emailFromIdToken("a.%%%.c")).toBeNull();
    expect(emailFromIdToken(idToken({ sub: "1" }))).toBeNull();
    expect(emailFromIdToken(idToken({ email: "y@gmail.com", email_verified: false }))).toBeNull();
    expect(emailFromIdToken(idToken({ email: 42 }))).toBeNull();
  });
});

describe("sameOrigin", () => {
  const post = (headers: Record<string, string>) => new Request("http://localhost:3000/api/google/start", { method: "POST", headers });
  it("accepte une requête sans Origin ou venant du site", () => {
    expect(sameOrigin(post({}))).toBe(true);
    expect(sameOrigin(post({ origin: "http://localhost:3000" }))).toBe(true);
    expect(sameOrigin(post({ origin: "https://elio.app", "x-forwarded-host": "elio.app", "x-forwarded-proto": "https" }))).toBe(true);
  });
  it("refuse une autre origine, y compris « null »", () => {
    expect(sameOrigin(post({ origin: "https://evil.example" }))).toBe(false);
    expect(sameOrigin(post({ origin: "null" }))).toBe(false);
    expect(sameOrigin(post({ origin: "http://elio.app", "x-forwarded-host": "elio.app", "x-forwarded-proto": "https" }))).toBe(false);
  });
});

describe("pages Google", () => {
  it("la confirmation montre le compte Elio masqué et envoie le jeton en POST", async () => {
    const res = googleConfirmPage("tok\"en", "xavier@gmail.com");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("same-origin");
    const html = await res.text();
    expect(html).toContain("Tu vas connecter ton Google Agenda au compte Elio");
    expect(html).toContain("x•••@gmail.com");
    expect(html).not.toContain("xavier");
    expect(html).toContain('<form method="post" action="/api/google/start">');
    expect(html).toContain('name="t" value="tok&#34;en"');
    expect(html).toContain("Continuer avec Google");
    expect(html).toContain("Ce n'est pas moi");
  });

  it("le succès affiche le compte Google relié", async () => {
    const html = await googleResultPage("connected", "y<b>@gmail.com").text();
    expect(html).toContain("Google Agenda de");
    expect(html).toContain("y&#60;b&#62;@gmail.com");
    expect(html).toContain("connecté à Elio");
  });

  it("« Ce n'est pas moi » revient dans l'app comme une annulation", async () => {
    const res = googleResultPage("refused");
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("elio://google-connected?status=cancelled");
  });
});

// Base simulée : la table des jetons et le compte de l'utilisateur.
type Row = { token_hash: string; owner: string; purpose: string; expires_at: string };
const table: Row[] = [];
vi.mock("@/lib/db", () => {
  const filtered = (onResult: (rows: Row[]) => Row[]) => {
    const filters: ((r: Row) => boolean)[] = [];
    const run = () => ({ data: onResult(table.filter((r) => filters.every((f) => f(r)))), error: null });
    const q = {
      eq: (k: keyof Row, v: string) => (filters.push((r) => r[k] === v), q),
      in: (k: keyof Row, v: string[]) => (filters.push((r) => v.includes(r[k])), q),
      lt: (k: keyof Row, v: string) => (filters.push((r) => r[k] < v), q),
      select: async () => run(),
      then: (ok: (v: unknown) => void) => ok(run()),
    };
    return q;
  };
  return {
    unwrap: <T,>(res: { data: T }) => res.data,
    db: () => ({
      auth: { admin: { getUserById: async (id: string) => ({ data: { user: id === "victime" ? { email: "victime@gmail.com" } : { email: "attaquant@proton.me" } } }) } },
      from: () => ({
        insert: (row: Row) => ({ select: async () => (table.push(row), { data: [row], error: null }) }),
        select: () => filtered((rows) => rows),
        delete: () =>
          filtered((rows) => {
            for (const r of rows) table.splice(table.indexOf(r), 1);
            return rows;
          }),
      }),
    }),
  };
});

const { issueToken, peekToken } = await import("@/lib/googleLink");
const start = await import("@/app/api/google/start/route");

describe("/api/google/start", () => {
  beforeEach(() => {
    table.length = 0;
    process.env.GOOGLE_CLIENT_ID = "client-test";
  });
  const url = "http://localhost:3000/api/google/start";
  const submit = (body: Record<string, string>, headers: Record<string, string> = {}) =>
    start.POST(new Request(url, { method: "POST", body: new URLSearchParams(body), headers: { origin: "http://localhost:3000", ...headers } }));

  it("GET affiche la confirmation sans consommer le jeton", async () => {
    const { token } = await issueToken("attaquant", "link");
    const res = await start.GET(new Request(`${url}?t=${token}`));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("a•••@proton.me");
    expect(await peekToken(token, ["link"])).toEqual({ userId: "attaquant" });
    // Afficher la page plusieurs fois ne change rien.
    expect((await start.GET(new Request(`${url}?t=${token}`))).status).toBe(200);
  });

  it("GET avec un jeton absent, inconnu ou expiré : page « lien expiré »", async () => {
    expect((await start.GET(new Request(url))).status).toBe(400);
    expect((await start.GET(new Request(`${url}?t=inconnu`))).status).toBe(400);
    const { token } = await issueToken("victime", "link", Date.now() - 11 * 60_000);
    expect((await start.GET(new Request(`${url}?t=${token}`))).status).toBe(400);
  });

  it("POST « Continuer » consomme le jeton et part chez Google en GET (303)", async () => {
    const { token } = await issueToken("victime", "link");
    const res = await submit({ t: token, action: "continue" });
    expect(res.status).toBe(303);
    const location = new URL(res.headers.get("location")!);
    expect(location.host).toBe("accounts.google.com");
    expect(location.searchParams.get("scope")).toContain("email");
    // Le state est un nouveau jeton « app » de la même personne, posé aussi en cookie.
    const state = location.searchParams.get("state")!;
    expect(res.headers.get("set-cookie")).toContain(`elio_oauth_state=${state}`);
    expect(await peekToken(state, ["app"])).toEqual({ userId: "victime" });
    // Le lien ne sert plus.
    expect(await peekToken(token, ["link"])).toBeNull();
    expect((await submit({ t: token, action: "continue" })).status).toBe(400);
  });

  it("POST « Ce n'est pas moi » brûle le jeton sans partir chez Google", async () => {
    const { token } = await issueToken("attaquant", "link");
    const res = await submit({ t: token, action: "refuse" });
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("Rien n'a été connecté");
    expect(await peekToken(token, ["link"])).toBeNull();
  });

  it("POST refusé depuis une autre origine, sans jeton, ou avec un jeton d'un autre usage", async () => {
    const { token } = await issueToken("victime", "link");
    expect((await submit({ t: token }, { origin: "https://evil.example" })).status).toBe(400);
    expect(await peekToken(token, ["link"])).toEqual({ userId: "victime" });
    expect((await submit({})).status).toBe(400);
    const state = await issueToken("victime", "app");
    expect((await submit({ t: state.token })).status).toBe(400);
  });

  it("le jeton ne passe jamais dans l'URL du POST", async () => {
    const { token } = await issueToken("victime", "link");
    const res = await start.POST(new Request(`${url}?t=${token}`, { method: "POST" }));
    expect(res.status).toBe(400);
  });
});
