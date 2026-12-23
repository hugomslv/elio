import { describe, expect, it } from "vitest";
import { buildTodo, mailSummary, parcelInTodo, parcelTitle, reportedLabel, todoCount } from "../lib/todo";
import type { MailDraft, Parcel, PlanTask } from "../lib/types";

const today = "2027-01-12";
const task = (id: string, time: string, done = false): PlanTask => ({ id, title: id, time, durationMin: 30, done });
const parcel = (id: string, expectedDate: string | null, status: Parcel["status"] = "shipped", merchant: string | null = "Zalando"): Parcel => ({
  id,
  label: `Colis ${id}`,
  merchant,
  carrier: null,
  trackingNumber: null,
  trackingUrl: null,
  description: null,
  expectedDate,
  status,
});
const draft = (id: string, toName: string): MailDraft => ({
  id,
  to: "a@b.ch",
  toName,
  subject: "Re",
  body: "Oui",
  status: "pending",
  createdAt: "2027-01-12T08:00:00Z",
  original: null,
});

describe("parcelInTodo", () => {
  it("garde ce qui arrive aujourd'hui, demain, en retard, en livraison ou livré", () => {
    expect(parcelInTodo(parcel("a", today), today)).toBe(true);
    expect(parcelInTodo(parcel("b", "2027-01-13"), today)).toBe(true);
    expect(parcelInTodo(parcel("c", "2027-01-10"), today)).toBe(true);
    expect(parcelInTodo(parcel("d", null, "out_for_delivery"), today)).toBe(true);
    expect(parcelInTodo(parcel("e", null, "delivered"), today)).toBe(true);
  });
  it("laisse au Courrier ce qui arrive plus tard ou sans date", () => {
    expect(parcelInTodo(parcel("f", "2027-01-15"), today)).toBe(false);
    expect(parcelInTodo(parcel("g", null, "ordered"), today)).toBe(false);
  });
});

describe("buildTodo", () => {
  it("met les tâches à faire d'abord, puis colis, réponses, et ce qui est coché à la fin", () => {
    const items = buildTodo(
      [task("réviser", "20:30"), task("rapport", "08:00", true), task("mamie", "10:00")],
      [parcel("z", today), parcel("loin", "2027-02-01")],
      [draft("d1", "Prof. Keller")],
      today,
    );
    expect(items.map((i) => i.key)).toEqual(["t:mamie", "t:réviser", "p:z", "d:d1", "t:rapport"]);
    expect(items[2]).toMatchObject({ kind: "parcel", title: "Colis Zalando", right: "Aujourd'hui" });
    expect(items[3]).toMatchObject({ kind: "draft", title: "Répondre à Prof. Keller" });
  });

  it("compte ce qui est coché sur le total", () => {
    const items = buildTodo([task("a", "08:00", true), task("b", "09:00")], [parcel("z", today)], [], today);
    expect(todoCount(items)).toEqual({ done: 1, total: 3, ratio: 1 / 3 });
    expect(todoCount([])).toEqual({ done: 0, total: 0, ratio: 0 });
  });

  it("nomme un colis par sa boutique, sinon par son libellé", () => {
    expect(parcelTitle({ merchant: "Galaxus", label: "x" })).toBe("Colis Galaxus");
    expect(parcelTitle({ merchant: null, label: "Baskets" })).toBe("Baskets");
  });
});

describe("tâches reportées (ELIO-63)", () => {
  it("« hier » pour la veille, « le 20 » plus tôt, rien sinon", () => {
    expect(reportedLabel("2027-01-11", "2027-01-12")).toBe("hier");
    expect(reportedLabel("2026-12-31", "2027-01-01")).toBe("hier");
    expect(reportedLabel("2027-01-01", "2027-01-12")).toBe("le 1er");
    expect(reportedLabel("2026-12-20", "2027-01-12")).toBe("le 20");
    expect(reportedLabel(null, "2027-01-12")).toBeNull();
    expect(reportedLabel(undefined, "2027-01-12")).toBeNull();
    expect(reportedLabel("2027-01-12", "2027-01-12")).toBeNull();
  });

  it("l'étiquette remplace l'heure dans la to-do", () => {
    const yesterday = { ...task("mamie", "10:00"), from: "2027-01-11", movedByElio: true };
    const [item] = buildTodo([yesterday], [], [], "2027-01-12");
    expect(item).toMatchObject({ kind: "task", title: yesterday.title, right: "hier" });
    expect(buildTodo([task("maths", "20:30")], [], [], "2027-01-12")[0].right).toBe("20:30");
  });
});

describe("mailSummary", () => {
  it("invite à relier Gmail", () => {
    expect(mailSummary(false, null, today)).toBe("Connecte Gmail : colis et mails dans ta to-do");
  });

  it("résume réponses et colis de la to-do", () => {
    const mail = { drafts: [draft("d1", "Karim"), draft("d2", "Léa")], parcels: [parcel("p1", "2027-01-13"), parcel("p2", "2027-02-01")] };
    expect(mailSummary(true, mail, today)).toBe("2 réponses à valider · 1 colis demain");
    expect(mailSummary(true, { drafts: [], parcels: [parcel("p1", today), parcel("p3", "2027-01-13")] }, today)).toBe("2 colis");
    expect(mailSummary(true, { drafts: [], parcels: [] }, today)).toBe("Rien d'important dans tes mails");
    expect(mailSummary(true, null, today)).toBe("Mails et colis");
  });
});
