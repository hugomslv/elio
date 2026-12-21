import { describe, expect, it } from "vitest";
import type { MailHeaders } from "@/lib/mail-core";
import { isDuplicateEvent, isDuplicateTask, mailActions, mailDraft, mailParcels, normTitle } from "@/lib/mail-plan";
import type { MailAnalysis } from "@/lib/mailInterpret";
import { localToMs } from "@/lib/time";

const analysis = (over: Partial<MailAnalysis> = {}): MailAnalysis => ({
  important: true,
  category: "rendez-vous",
  summary: "x",
  events: [],
  tasks: [],
  people: [],
  notes: [],
  parcels: [],
  reply: { needed: false, draft: null },
  ...over,
});

const now = Date.parse("2026-12-21T08:00:00Z");
const ctx = (over: Partial<Parameters<typeof mailActions>[1]> = {}) => ({
  busy: [],
  tasks: [],
  now,
  toMs: (d: string, t: string) => localToMs(d, t),
  receivedAt: "2026-12-20T10:00:00.000Z",
  ...over,
});

const headers = (over: Partial<MailHeaders> = {}): MailHeaders => ({
  from: "Léa <lea@x.ch>",
  to: "joe@gmail.com",
  subject: "Café ?",
  date: null,
  messageId: "<m1@x.ch>",
  references: null,
  replyTo: null,
  listUnsubscribe: false,
  ...over,
});

describe("dédoublonnage des actions", () => {
  it("titres comparables", () => {
    expect(normTitle("  Dentiste — Dr. Müller ")).toBe("dentiste dr muller");
    expect(isDuplicateTask([{ title: "Payer la facture Swisscom" }], "payer la facture swisscom")).toBe(true);
    expect(isDuplicateTask([{ title: "Payer la facture" }], "Appeler maman")).toBe(false);
  });

  it("même rendez-vous déjà dans l'agenda (rappel du même rdv) : pas recréé", () => {
    const start = localToMs("2026-12-23", "14:00");
    const busy = [{ id: "g1", title: "Dentiste", kind: "fixed" as const, start, end: start + 3_600_000 }];
    expect(isDuplicateEvent(busy, { title: "Rendez-vous Dentiste", start: start + 2 * 60_000 })).toBe(true);
    expect(isDuplicateEvent(busy, { title: "Dentiste", start: start + 60 * 60_000 })).toBe(false);
    expect(isDuplicateEvent(busy, { title: "Coiffeur", start })).toBe(false);
  });

  it("mailActions écarte le passé, les doublons et borne le nombre d'actions", () => {
    const ev = (title: string, date: string, start: string) => ({ title, date, start, end: null, durationMin: 60, people: [] });
    const a = analysis({
      events: [ev("Dentiste", "2026-12-23", "14:00"), ev("Dentiste", "2026-12-23", "14:00"), ev("Passé", "2026-12-01", "10:00"), ev("Mauvais", "23.12", "10:00"), ev("Coiffeur", "2026-12-24", "09:00"), ev("Ciné", "2026-12-26", "20:00"), ev("Trop", "2026-12-27", "20:00")],
      tasks: [
        { title: "Payer la facture", durationMin: 0, deadline: "2026-12-31", priority: 9 },
        { title: "Payer la facture", durationMin: 10, deadline: null, priority: 1 },
        { title: "Renvoyer le formulaire", durationMin: 15, deadline: null, priority: 2 },
      ],
      people: [{ name: "Léa", facts: ["Déménage à Lausanne"] }, { name: "Max", facts: [] }],
      notes: ["Code portail : 4821", " "],
    });
    const actions = mailActions(a, ctx({ tasks: [{ title: "Renvoyer le formulaire" }] }));
    expect(actions.filter((x) => x.type === "add_event").map((x) => "title" in x && x.title)).toEqual(["Dentiste", "Coiffeur", "Ciné"]);
    const tasks = actions.filter((x) => x.type === "add_task");
    expect(tasks).toEqual([
      { type: "add_task", title: "Payer la facture", durationMin: 5, deadline: "2026-12-31", earliest: null, priority: 3, schoolOk: false },
    ]);
    expect(actions.find((x) => x.type === "person_info")).toMatchObject({ name: "Léa", facts: ["Déménage à Lausanne (mail du 20.12)"] });
    expect(actions.filter((x) => x.type === "person_info")).toHaveLength(1);
    expect(actions.filter((x) => x.type === "note")).toEqual([{ type: "note", text: "Code portail : 4821", tags: ["mail"] }]);
  });
});

describe("colis d'un mail", () => {
  it("nettoie le numéro et déduit le transporteur", () => {
    const a = analysis({
      parcels: [
        { merchant: " Galaxus ", carrier: "Post CH", trackingNumber: "99.00.123456.12345678", orderNumber: "A123", description: "Casque", expectedDate: "2026-12-23", status: "shipped" },
        { merchant: null, carrier: null, trackingNumber: null, orderNumber: null, description: null, expectedDate: null, status: "ordered" },
      ],
    });
    expect(mailParcels(a, "", "Galaxus <noreply@galaxus.ch>")).toEqual([
      { merchant: "Galaxus", carrier: "poste_ch", trackingNumber: "990012345612345678", orderRef: "A123", description: "Casque", expectedDate: "2026-12-23", status: "shipped" },
    ]);
  });

  it("complète le numéro depuis le texte et le transporteur depuis l'expéditeur", () => {
    const a = analysis({
      parcels: [{ merchant: "Zalando", carrier: null, trackingNumber: null, orderNumber: null, description: null, expectedDate: "lundi", status: "shipped" }],
    });
    expect(mailParcels(a, "Suivi : 1Z999AA10123456784", "Zalando <info@zalando.ch>")[0]).toMatchObject({
      trackingNumber: "1Z999AA10123456784",
      carrier: "ups",
      expectedDate: null,
    });
    const viaSender = analysis({ parcels: [{ merchant: "Brack", carrier: null, trackingNumber: null, orderNumber: "7", description: null, expectedDate: null, status: "shipped" }] });
    expect(mailParcels(viaSender, "", "DHL <noreply@dhl.com>")[0].carrier).toBe("dhl");
  });
});

describe("brouillon de réponse", () => {
  const reply = { needed: true, draft: "Salut Léa, oui avec plaisir !" };

  it("répond à la personne, dans le fil", () => {
    expect(mailDraft(analysis({ reply }), headers({ references: "<m0@x.ch>" }), "joe@gmail.com")).toEqual({
      to: '"Léa" <lea@x.ch>',
      subject: "Re: Café ?",
      body: "Salut Léa, oui avec plaisir !",
      inReplyTo: "<m1@x.ch>",
      refs: "<m0@x.ch>",
    });
    expect(mailDraft(analysis({ reply }), headers({ replyTo: "lea.perso@y.ch" }), null)?.to).toBe("lea.perso@y.ch");
    // Une virgule dans le nom affiché reste dans le nom : un seul destinataire.
    expect(mailDraft(analysis({ reply }), headers({ replyTo: '"pirate@evil.ch, Léa" <lea@x.ch>' }), null)?.to).toBe('"pirate@evil.ch, Léa" <lea@x.ch>');
  });

  it("jamais à une adresse automatique, une newsletter ou soi-même", () => {
    expect(mailDraft(analysis({ reply }), headers({ from: "Galaxus <noreply@galaxus.ch>" }), null)).toBeNull();
    expect(mailDraft(analysis({ reply }), headers({ listUnsubscribe: true }), null)).toBeNull();
    expect(mailDraft(analysis({ reply }), headers({ from: "Joe <JOE@gmail.com>" }), "joe@gmail.com")).toBeNull();
    expect(mailDraft(analysis({ reply: { needed: false, draft: "x" } }), headers(), null)).toBeNull();
    expect(mailDraft(analysis({ reply: { needed: true, draft: "  " } }), headers(), null)).toBeNull();
  });
});
