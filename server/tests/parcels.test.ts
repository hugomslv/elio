import { describe, expect, it } from "vitest";
import {
  carrierFromText,
  carrierFromTracking,
  findTrackingNumbers,
  matchParcel,
  mergeParcel,
  normalizeTracking,
  parcelKey,
  parcelLabel,
  parcelNotice,
  parcelsToNotify,
  trackingUrl,
  type ParcelInput,
  type ParcelRow,
} from "@/lib/parcels-core";

const row = (over: Partial<ParcelRow> = {}): ParcelRow => ({
  id: "p1",
  dedupe_key: "o:galaxus:123",
  merchant: "Galaxus",
  carrier: null,
  tracking_number: null,
  order_ref: "123",
  description: "Casque audio",
  expected_date: "2026-12-23",
  status: "ordered",
  notified_eve_at: null,
  notified_day_at: null,
  received_at: null,
  ...over,
});

const input = (over: Partial<ParcelInput> = {}): ParcelInput => ({
  merchant: "Galaxus",
  carrier: null,
  trackingNumber: null,
  orderRef: null,
  description: null,
  expectedDate: null,
  status: "shipped",
  ...over,
});

describe("numéros de suivi", () => {
  it("normalise : majuscules, sans espaces, points ni tirets", () => {
    expect(normalizeTracking("99.00.123456.12345678")).toBe("990012345612345678");
    expect(normalizeTracking(" 1z 999 aa1 01 2345 6784 ")).toBe("1Z999AA10123456784");
    expect(normalizeTracking("abc")).toBeNull();
    expect(normalizeTracking(null)).toBeNull();
  });

  it("devine le transporteur depuis le format", () => {
    expect(carrierFromTracking("990012345612345678")).toBe("poste_ch");
    expect(carrierFromTracking("RR123456789CH")).toBe("poste_ch");
    expect(carrierFromTracking("1Z999AA10123456784")).toBe("ups");
    expect(carrierFromTracking("JJD0001234567890")).toBe("dhl");
    expect(carrierFromTracking("00340434161234567890")).toBe("dhl");
    expect(carrierFromTracking("TBA123456789012")).toBe("amazon");
    expect(carrierFromTracking("01234567890123")).toBe("dpd");
    expect(carrierFromTracking("12345678")).toBeNull();
  });

  it("trouve les numéros sans ambiguïté dans un texte", () => {
    const text = "Ton colis 99.00.123456.12345678 est en route. Commande 4455667788. UPS : 1Z999AA10123456784, encore 99.00.123456.12345678";
    expect(findTrackingNumbers(text)).toEqual([
      { number: "990012345612345678", carrier: "poste_ch" },
      { number: "1Z999AA10123456784", carrier: "ups" },
    ]);
    expect(findTrackingNumbers("Commande n° 4455667788")).toEqual([]);
  });

  it("reconnaît le transporteur dans un texte libre", () => {
    expect(carrierFromText("La Poste")).toBe("poste_ch");
    expect(carrierFromText("Swiss Post")).toBe("poste_ch");
    expect(carrierFromText("Livraison Planzer")).toBe("planzer");
    expect(carrierFromText("DPD Schweiz <noreply@dpd.ch>")).toBe("dpd");
    expect(carrierFromText("groups")).toBeNull();
    expect(carrierFromText(null)).toBeNull();
  });

  it("donne un lien de suivi quand le transporteur en a un", () => {
    expect(trackingUrl("poste_ch", "990012345612345678")).toBe("https://service.post.ch/ekp-web/ui/entry/search/990012345612345678");
    expect(trackingUrl("ups", "1Z999AA10123456784")).toContain("tracknum=1Z999AA10123456784");
    expect(trackingUrl("planzer", "X")).toBeNull();
    expect(trackingUrl(null, "X")).toBeNull();
  });
});

describe("dédoublonnage des colis", () => {
  it("clé : suivi, sinon commande, sinon marchand et objet", () => {
    expect(parcelKey(input({ trackingNumber: "990012345612345678", orderRef: "1" }))).toBe("t:990012345612345678");
    expect(parcelKey(input({ orderRef: "A-12 3", merchant: "Digitec Galaxus" }))).toBe("o:digitecgalaxus:a123");
    expect(parcelKey(input({ description: "Pull en laine" }))).toBe("m:galaxus:pullenlaine");
    expect(parcelKey(input({ merchant: null }))).toBeNull();
  });

  it("la confirmation de commande et l'avis d'expédition sont le même colis", () => {
    const existing = [row(), row({ id: "p2", dedupe_key: "t:1Z999AA10123456784", tracking_number: "1Z999AA10123456784", order_ref: null, merchant: "Zalando" })];
    expect(matchParcel(existing, input({ orderRef: "123", trackingNumber: "990012345612345678" }))?.id).toBe("p1");
    expect(matchParcel(existing, input({ merchant: null, trackingNumber: "1Z999AA10123456784" }))?.id).toBe("p2");
    expect(matchParcel(existing, input({ orderRef: "123", merchant: "Zalando" }))).toBeNull();
    expect(matchParcel(existing, input({ orderRef: "999" }))).toBeNull();
  });

  it("fusion : complète, le statut avance seulement, la nouvelle date relance les rappels", () => {
    const e = row({ status: "shipped", notified_eve_at: "x", notified_day_at: "y" });
    expect(mergeParcel(e, input({ status: "ordered", trackingNumber: "990012345612345678", carrier: "poste_ch" }))).toMatchObject({
      status: "shipped",
      tracking_number: "990012345612345678",
      carrier: "poste_ch",
      expected_date: "2026-12-23",
    });
    expect(mergeParcel(e, input({ status: "ordered" }))).not.toHaveProperty("notified_eve_at");
    expect(mergeParcel(e, input({ status: "out_for_delivery", expectedDate: "2026-12-24" }))).toMatchObject({
      status: "out_for_delivery",
      expected_date: "2026-12-24",
      notified_eve_at: null,
      notified_day_at: null,
    });
  });
});

describe("rappels de colis", () => {
  const list = [
    row({ id: "today", expected_date: "2026-12-21" }),
    row({ id: "tomorrow", expected_date: "2026-12-22" }),
    row({ id: "done", expected_date: "2026-12-21", status: "delivered" }),
    row({ id: "got", expected_date: "2026-12-22", received_at: "2026-12-20" }),
    row({ id: "sent", expected_date: "2026-12-22", notified_eve_at: "2026-12-21T18:00:00Z" }),
  ];

  it("la veille dès 18 h, le jour même dès l'heure du matin, une seule fois", () => {
    expect(parcelsToNotify(list, { date: "2026-12-21", time: "06:30" }, "2026-12-22", "07:00")).toEqual({ eve: [], day: [] });
    const morning = parcelsToNotify(list, { date: "2026-12-21", time: "07:15" }, "2026-12-22", "07:00");
    expect(morning.day.map((p) => p.id)).toEqual(["today"]);
    expect(morning.eve).toEqual([]);
    const evening = parcelsToNotify(list, { date: "2026-12-21", time: "18:30" }, "2026-12-22", "07:00");
    expect(evening.eve.map((p) => p.id)).toEqual(["tomorrow"]);
  });

  it("texte des notifications", () => {
    expect(parcelLabel(row({ carrier: "poste_ch" }))).toBe("Galaxus (La Poste)");
    expect(parcelLabel(row({ merchant: null, carrier: "dhl", description: null }))).toBe("Colis DHL");
    expect(parcelLabel(row({ merchant: null, carrier: null, description: null }))).toBe("Ton colis");
    expect(parcelNotice([row()], "day")).toEqual({ title: "Ton colis arrive aujourd'hui", body: "Galaxus : livraison prévue aujourd'hui." });
    expect(parcelNotice([row(), row({ merchant: "Zalando" })], "eve").title).toBe("2 colis arrivent demain");
  });
});
