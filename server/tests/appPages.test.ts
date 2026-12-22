import { describe, expect, it } from "vitest";
import { appHref, appPageRewrites } from "@/lib/appPages";
import { andList } from "@/lib/connectors";

describe("pages ouvertes par l'app", () => {
  it("garde ?app=1 et l'ancre, et refuse les pages avec menu", () => {
    expect(appHref("/confidentialite#ia")).toBe("/confidentialite?app=1#ia");
    expect(appHref("/cgv")).toBe("/cgv?app=1");
    expect(appHref("#ia")).toBe("#ia");
    for (const page of ["/compte", "/prix", "/", "/aide-autre"]) expect(appHref(page)).toBeNull();
  });

  it("ne réécrit que sur ?app=1", () => {
    for (const r of appPageRewrites()) {
      expect(r.has).toEqual([{ type: "query", key: "app", value: "1" }]);
      expect(r.destination).toBe(`/dans-app${r.source}`);
    }
  });

  it("écrit une liste en français", () => {
    expect(andList(["Gmail"])).toBe("Gmail");
    expect(andList(["Gmail", "Telegram"])).toBe("Gmail et Telegram");
  });
});
