import { describe, expect, it } from "vitest";
import {
  buildMime,
  cleanMailText,
  decodeBase64Url,
  encodeHeader,
  extractBody,
  htmlToText,
  initialQuery,
  isNoReply,
  mailHeaders,
  parseAddress,
  receivedAt,
  replySubject,
  safeHeader,
  senderName,
  skipReason,
  stripQuoted,
  toBase64Url,
  uniqueIds,
  type GmailMessage,
} from "@/lib/mail-core";

const b64 = (s: string, enc: BufferEncoding = "utf8") => Buffer.from(s, enc).toString("base64url");

describe("choix des mails", () => {
  it("ignore promotions, réseaux sociaux, spam, corbeille, brouillons et envoyés", () => {
    expect(skipReason(["INBOX", "CATEGORY_PROMOTIONS"])).toBe("promotions");
    expect(skipReason(["CATEGORY_SOCIAL"])).toBe("réseaux sociaux");
    expect(skipReason(["SPAM"])).toBe("spam");
    expect(skipReason(["TRASH"])).toBe("corbeille");
    expect(skipReason(["SENT"])).toBe("envoyé par toi");
    expect(skipReason(["DRAFT"])).toBe("brouillon");
  });
  it("lit la boîte principale, les mises à jour (commandes, suivis) et les mails sans libellé", () => {
    expect(skipReason(["INBOX", "CATEGORY_PERSONAL", "IMPORTANT"])).toBeNull();
    expect(skipReason(["INBOX", "CATEGORY_UPDATES"])).toBeNull();
    expect(skipReason(undefined)).toBeNull();
  });
  it("premier import : 14 jours au plus, sans promos ni spam", () => {
    expect(initialQuery()).toContain("newer_than:14d");
    expect(initialQuery(60)).toContain("newer_than:14d");
    expect(initialQuery(3)).toContain("newer_than:3d");
    for (const part of ["-category:promotions", "-category:social", "-in:spam"]) expect(initialQuery()).toContain(part);
  });
  it("identifiants sans doublon et bornés", () => {
    expect(uniqueIds(["a", "b", "a", null, "c", undefined, "d"], 3)).toEqual(["a", "b", "c"]);
  });
});

describe("texte du mail", () => {
  it("décode le base64url en UTF-8 et en Latin-1", () => {
    expect(decodeBase64Url(b64("Réunion à 10 h — ok"))).toBe("Réunion à 10 h — ok");
    expect(decodeBase64Url(b64("Préféré", "latin1"), "ISO-8859-1")).toBe("Préféré");
    expect(decodeBase64Url(b64("x"), "charset-inconnu")).toBe("x");
  });

  it("préfère la version texte, en profondeur, hors pièces jointes", () => {
    const msg: GmailMessage = {
      id: "m1",
      payload: {
        mimeType: "multipart/mixed",
        parts: [
          { mimeType: "text/plain", filename: "facture.txt", body: { data: b64("pièce jointe") } },
          {
            mimeType: "multipart/alternative",
            parts: [
              { mimeType: "text/html", body: { data: b64("<p>HTML</p>") } },
              { mimeType: "text/plain", headers: [{ name: "Content-Type", value: 'text/plain; charset="utf-8"' }], body: { data: b64("Bonjour Joe") } },
            ],
          },
        ],
      },
    };
    expect(extractBody(msg)).toBe("Bonjour Joe");
  });

  it("convertit le HTML quand il n'y a que lui, sinon prend l'aperçu", () => {
    const html: GmailMessage = { id: "m", payload: { mimeType: "text/html", body: { data: b64("<style>p{}</style><p>Colis&nbsp;expédié</p><br>Suivi&#58; 123") } } };
    expect(extractBody(html).replace(/\s+/g, " ").trim()).toBe("Colis expédié Suivi: 123");
    expect(extractBody({ id: "m", snippet: "Aperçu" })).toBe("Aperçu");
  });

  it("htmlToText enlève scripts, commentaires et décode les entités", () => {
    const t = htmlToText("<script>alert(1)</script><!-- x --><div>A &amp; B&#x21;</div><li>&eacute;t&eacute;</li>");
    expect(t).not.toContain("alert");
    expect(t).toContain("A & B!");
    expect(t).toContain("été");
  });

  it("coupe l'historique cité", () => {
    const text = "Oui pour samedi !\n\nLe 20 déc. 2026 à 10:00, Léa <lea@x.ch> a écrit :\n> On se voit samedi ?";
    expect(stripQuoted(text)).toBe("Oui pour samedi !");
    expect(stripQuoted("Salut\r\n> cité\r\nfin")).toBe("Salut\nfin");
    expect(stripQuoted("A\n-----Original Message-----\nB")).toBe("A");
    expect(stripQuoted("On Sat, Dec 20, 2026 Bob wrote:\nB")).toBe("");
  });

  it("borne l'extrait envoyé à Claude", () => {
    const msg: GmailMessage = { id: "m", payload: { mimeType: "text/plain", body: { data: b64("x".repeat(10_000)) } } };
    const out = cleanMailText(msg, 100);
    expect(out).toHaveLength(101);
    expect(out.endsWith("…")).toBe(true);
  });

  it("lit les en-têtes sans tenir compte de la casse, et la date de réception", () => {
    const msg: GmailMessage = {
      id: "m",
      internalDate: String(Date.parse("2026-12-20T09:00:00Z")),
      payload: {
        headers: [
          { name: "FROM", value: "Léa <lea@x.ch>" },
          { name: "subject", value: "Café ?" },
          { name: "Message-ID", value: "<a@x.ch>" },
          { name: "List-Unsubscribe", value: "<mailto:u@x.ch>" },
        ],
      },
    };
    expect(mailHeaders(msg)).toMatchObject({ from: "Léa <lea@x.ch>", subject: "Café ?", messageId: "<a@x.ch>", listUnsubscribe: true, replyTo: null });
    expect(receivedAt(msg)).toBe("2026-12-20T09:00:00.000Z");
    expect(receivedAt({ id: "m" })).toBeNull();
    expect(mailHeaders({ id: "m" }).subject).toBe("(sans objet)");
  });
});

describe("adresses", () => {
  it("lit le nom et l'adresse", () => {
    expect(parseAddress('"Dupont, Jean" <Jean.Dupont@X.ch>')).toEqual({ name: "Dupont, Jean", email: "jean.dupont@x.ch" });
    expect(parseAddress("lea@x.ch")).toEqual({ name: null, email: "lea@x.ch" });
    expect(parseAddress("pas une adresse")).toBeNull();
    expect(senderName("Galaxus <info@galaxus.ch>")).toBe("Galaxus");
    expect(senderName("info@galaxus.ch")).toBe("info");
  });
  it("reconnaît les adresses automatiques", () => {
    for (const a of ["noreply@x.ch", "no-reply@galaxus.ch", "do-not-reply@post.ch", "notifications@github.com", "ne-pas-repondre@sbb.ch"]) {
      expect(isNoReply(a)).toBe(true);
    }
    for (const a of ["lea@x.ch", "norbert@x.ch", "support@galaxus.ch"]) expect(isNoReply(a)).toBe(false);
  });
});

/** Relit un message MIME : en-têtes et corps décodé. */
function readMime(mime: string) {
  const [head, body] = mime.split("\r\n\r\n");
  const headers = Object.fromEntries(
    head
      .replace(/\r\n /g, " ")
      .split("\r\n")
      .map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 2)]),
  );
  return { headers, body: Buffer.from(body.replace(/\r\n/g, ""), "base64").toString("utf8") };
}

const decodeWords = (v: string) =>
  v.replace(/=\?UTF-8\?B\?([^?]+)\?=(?:\s+(?==\?UTF-8))?/g, (_, b: string) => Buffer.from(b, "base64").toString("utf8"));

describe("réponse MIME", () => {
  it("encode les en-têtes non ASCII en mots RFC 2047 de moins de 76 caractères", () => {
    expect(encodeHeader("Hello")).toBe("Hello");
    const long = "Réponse à ta question sur le déménagement de samedi prochain à Lausanne 🙂";
    const enc = encodeHeader(long);
    for (const word of enc.split("\r\n ")) expect(word.length).toBeLessThanOrEqual(75);
    expect(decodeWords(enc.replace(/\r\n /g, ""))).toBe(long);
  });

  it("ajoute « Re: » une seule fois", () => {
    expect(replySubject("Café samedi")).toBe("Re: Café samedi");
    expect(replySubject("RE: Café")).toBe("RE: Café");
    expect(replySubject("AW: Termin")).toBe("AW: Termin");
    expect(replySubject("")).toBe("Re: (sans objet)");
  });

  it("construit une réponse UTF-8 dans le fil, lisible une fois décodée", () => {
    const mime = buildMime({
      from: "Joe <joe@gmail.com>",
      to: "Léa Müller <lea@x.ch>",
      subject: "Re: Café à 10 h",
      body: "Salut Léa,\nOui, ça marche pour samedi !\n\nJoe",
      inReplyTo: "<abc@x.ch>",
      references: "<prev@x.ch>",
    });
    expect(mime).toMatch(/\r\n\r\n/);
    expect(mime.replace(/\r\n/g, "")).not.toMatch(/\n/);
    const { headers, body } = readMime(mime);
    expect(headers["From"]).toBe("Joe <joe@gmail.com>");
    expect(decodeWords(headers["To"])).toBe("Léa Müller <lea@x.ch>");
    expect(decodeWords(headers["Subject"])).toBe("Re: Café à 10 h");
    expect(headers["In-Reply-To"]).toBe("<abc@x.ch>");
    expect(headers["References"]).toBe("<prev@x.ch> <abc@x.ch>");
    expect(headers["Content-Type"]).toBe("text/plain; charset=UTF-8");
    expect(headers["Content-Transfer-Encoding"]).toBe("base64");
    expect(body).toBe("Salut Léa,\r\nOui, ça marche pour samedi !\r\n\r\nJoe");
    for (const line of mime.split("\r\n\r\n")[1].split("\r\n")) expect(line.length).toBeLessThanOrEqual(76);
  });

  it("empêche d'injecter des en-têtes par un retour à la ligne", () => {
    expect(safeHeader("Salut\r\nBcc: tous@x.ch")).toBe("Salut Bcc: tous@x.ch");
    const mime = buildMime({ to: "lea@x.ch", subject: "Hi\r\nBcc: evil@x.ch", body: "x" });
    expect(mime.split("\r\n\r\n")[0]).not.toMatch(/^Bcc:/m);
    expect(mime).not.toContain("From:");
  });

  it("un seul destinataire, même avec une virgule ou un piège dans le nom affiché", () => {
    const to = (raw: string) => readMime(buildMime({ to: raw, subject: "x", body: "x" })).headers["To"];
    expect(to('"Dupont, Jean" <jean@x.ch>')).toBe('"Dupont, Jean" <jean@x.ch>');
    expect(to('"pirate@evil.ch, Maman" <maman@x.ch>')).toBe('"pirate@evil.ch, Maman" <maman@x.ch>');
    expect(to("Léa <lea@x.ch,pirate@evil.ch>")).toBe("lea@x.ch");
    expect(parseAddress("<a@x.ch,b@y.ch>")).toEqual({ name: null, email: "a@x.ch" });
    expect(() => buildMime({ to: "personne", subject: "x", body: "x" })).toThrow();
  });

  it("encode en base64url pour Gmail (sans +, / ni =)", () => {
    const raw = toBase64Url(buildMime({ to: "lea@x.ch", subject: "Été ?", body: "àéî~~~???>>>" }));
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Buffer.from(raw, "base64url").toString("utf8")).toContain("To: lea@x.ch");
  });
});
