import { describe, expect, it } from "vitest";
import type { Parcel, TodayPlan } from "../lib/types";
import {
  applyPending,
  buildWidgetProps,
  EMPTY_WIDGET,
  flushPending,
  MAX_WIDGET_ITEMS,
  nextMidnight,
  parcelsForDay,
  readPending,
  selectWidgetItems,
  widgetTimeline,
  withoutSent,
  withoutTask,
  zonedClock,
  type WidgetProps,
} from "../lib/widgetData";

const plan: TodayPlan = {
  date: "2026-12-21",
  googleConnected: true,
  events: [
    { title: "Maths", time: "08:15", end: "10:00", kind: "school" },
    { title: "Dentiste", time: "14:00", end: "14:30", kind: "fixed" },
  ],
  tasks: [
    { id: "a", title: "Réviser", time: "10:30", durationMin: 60, done: false },
    { id: "b", title: "Appeler Léa", time: "14:00", durationMin: 15, done: true },
    { id: "c", title: "Courses", time: "07:30", durationMin: 30, done: false },
  ],
};

const parcel = (p: Partial<Parcel>): Parcel => ({
  id: "p",
  label: "Zalando",
  merchant: null,
  carrier: null,
  trackingNumber: null,
  trackingUrl: null,
  description: null,
  expectedDate: null,
  status: "shipped",
  ...p,
});

/** Vrai si la valeur se range dans un plist (UserDefaults) : pas de null ni d'undefined. */
function plistSafe(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (Array.isArray(v)) return v.every(plistSafe);
  if (typeof v === "object") return Object.values(v as object).every(plistSafe);
  return ["string", "number", "boolean"].includes(typeof v);
}

describe("selectWidgetItems", () => {
  it("garde les tâches à faire et les rendez-vous pas finis, dans l'ordre de la journée", () => {
    const { items, more } = selectWidgetItems(plan, "09:00");
    expect(items.map((i) => [i.title, i.kind])).toEqual([
      ["Courses", "task"], // en retard mais pas faite : elle reste
      ["Maths", "school"],
      ["Réviser", "task"],
      ["Dentiste", "event"],
    ]);
    expect(more).toBe(0);
  });

  it("retire les tâches faites et les cours finis", () => {
    const titles = selectWidgetItems(plan, "11:00").items.map((i) => i.title);
    expect(titles).not.toContain("Appeler Léa");
    expect(titles).not.toContain("Maths");
  });

  it("garde l'identifiant de la tâche (le widget la coche avec)", () => {
    expect(selectWidgetItems(plan, "09:00").items.find((i) => i.title === "Réviser")?.id).toBe("a");
  });

  it("borne le nombre de lignes et compte le reste", () => {
    const many: TodayPlan = {
      ...plan,
      events: [],
      tasks: Array.from({ length: 9 }, (_, i) => ({ id: `t${i}`, title: `T${i}`, time: `1${i}:00`, durationMin: 10, done: false })),
    };
    const { items, more } = selectWidgetItems(many, "08:00");
    expect(items).toHaveLength(MAX_WIDGET_ITEMS);
    expect(more).toBe(9 - MAX_WIDGET_ITEMS);
  });

  it("raccourcit les titres trop longs et nettoie les espaces", () => {
    const long: TodayPlan = { ...plan, events: [], tasks: [{ id: "x", title: `  ${"a".repeat(80)}\n`, time: "10:00", durationMin: 5, done: false }] };
    const [item] = selectWidgetItems(long, "08:00").items;
    expect(item.title.length).toBe(60);
    expect(item.title.endsWith("…")).toBe(true);
  });

  it("ne renvoie rien quand tout est fait", () => {
    const done: TodayPlan = { ...plan, events: [], tasks: plan.tasks.map((t) => ({ ...t, done: true })) };
    expect(selectWidgetItems(done, "09:00")).toEqual({ items: [], more: 0 });
  });
});

describe("parcelsForDay", () => {
  it("garde les colis en livraison ou attendus ce jour, pas ceux déjà reçus", () => {
    const labels = parcelsForDay(
      [
        parcel({ label: "A", status: "out_for_delivery" }),
        parcel({ label: "B", expectedDate: "2026-12-21" }),
        parcel({ label: "C", expectedDate: "2026-12-22" }),
        parcel({ label: "D", expectedDate: "2026-12-21", status: "delivered" }),
      ],
      "2026-12-21",
    );
    expect(labels).toEqual(["A", "B"]);
  });

  it("en montre au plus deux", () => {
    expect(parcelsForDay([1, 2, 3].map((i) => parcel({ label: `P${i}`, status: "out_for_delivery" })), "2026-12-21")).toHaveLength(2);
  });
});

describe("buildWidgetProps", () => {
  it("assemble des données rangeables dans l'App Group (aucun null)", () => {
    const props = buildWidgetProps(plan, [parcel({ label: "Galaxus", status: "out_for_delivery" })], "09:00");
    expect(props.date).toBe("2026-12-21");
    expect(props.parcels).toEqual(["Galaxus"]);
    expect(props.pending).toEqual([]);
    expect(plistSafe(props)).toBe(true);
    expect(plistSafe(EMPTY_WIDGET)).toBe(true);
  });

  it("garde l'état des cases touchées dans le widget et pas encore envoyées", () => {
    const props = buildWidgetProps(plan, [], "09:00", [{ id: "a", done: true }]);
    expect(props.items.find((i) => i.id === "a")?.done).toBe(true);
    expect(props.pending).toEqual([{ id: "a", done: true }]);
  });

  it("survit à un aller-retour JSON (même forme que dans UserDefaults)", () => {
    const props = buildWidgetProps(plan, [], "09:00");
    expect(JSON.parse(JSON.stringify(props))).toEqual(props);
  });
});

describe("applyPending", () => {
  it("ne touche que les tâches", () => {
    const items = selectWidgetItems(plan, "09:00").items;
    const maths = items.find((i) => i.kind === "school")!;
    const out = applyPending(items, [{ id: maths.id, done: true }, { id: "c", done: true }]);
    expect(out.find((i) => i.id === maths.id)?.done).toBe(false);
    expect(out.find((i) => i.id === "c")?.done).toBe(true);
  });
});

describe("readPending", () => {
  it("réunit la file de toutes les entrées, la dernière touche l'emporte", () => {
    const entries = [
      { props: { pending: [{ id: "a", done: true }, { id: "b", done: true }] } },
      { props: { pending: [{ id: "a", done: false }] } },
    ];
    expect(readPending(entries)).toEqual([
      { id: "b", done: true },
      { id: "a", done: false },
    ]);
  });

  it("ignore ce qui n'a pas la bonne forme", () => {
    const entries = [{ props: { pending: [null, { id: 3, done: true }, { id: "", done: true }, { id: "a", done: "oui" }, { id: "ok", done: false }] } }, { props: undefined }, {}];
    expect(readPending(entries)).toEqual([{ id: "ok", done: false }]);
  });
});

describe("withoutSent", () => {
  it("garde une case retouchée pendant l'envoi", () => {
    const pending = [
      { id: "a", done: false }, // retouchée : l'envoi disait done: true
      { id: "b", done: true },
    ];
    expect(withoutSent(pending, [{ id: "a", done: true }, { id: "b", done: true }])).toEqual([{ id: "a", done: false }]);
  });
});

describe("flushPending", () => {
  it("retire les envois réussis et les refus définitifs, garde les échecs passagers", async () => {
    const sent: string[] = [];
    const handled = await flushPending(
      [
        { id: "ok", done: true },
        { id: "gone", done: true },
        { id: "offline", done: false },
      ],
      async (t) => {
        if (t.id === "gone") throw new Error("404");
        if (t.id === "offline") throw new Error("réseau");
        sent.push(t.id);
      },
      (err) => err instanceof Error && err.message === "404",
    );
    expect(sent).toEqual(["ok"]);
    expect(handled.map((t) => t.id)).toEqual(["ok", "gone"]);
  });
});

describe("widgetTimeline", () => {
  it("montre la journée maintenant puis un widget vide à minuit", () => {
    const now = new Date(2026, 11, 21, 9, 30);
    const [first, second] = widgetTimeline(plan, [], [], now);
    expect(first).toEqual({ date: now, props: buildWidgetProps(plan, [], "09:30") });
    expect(second.date).toEqual(new Date(2026, 11, 22, 0, 0));
    expect(second.props).toEqual(EMPTY_WIDGET);
  });

  it("compte l'heure et minuit dans le fuseau de l'utilisateur", () => {
    // 22 h 30 UTC le 20 = 23 h 30 à Zurich le 20 : la journée du 21 n'est pas encore là.
    const now = new Date(Date.UTC(2026, 11, 20, 22, 30));
    expect(zonedClock(now, "Europe/Zurich")).toEqual({ date: "2026-12-20", time: "23:30" });
    expect(nextMidnight(now, "Europe/Zurich")).toEqual(new Date(Date.UTC(2026, 11, 20, 23, 0)));
    // À 23 h 05 UTC, il est 0 h 05 le 21 à Zurich.
    const after = new Date(Date.UTC(2026, 11, 20, 23, 5));
    const [first, second] = widgetTimeline(plan, [], [], after, "Europe/Zurich");
    expect(first.props.items.length).toBeGreaterThan(0);
    expect(second.date).toEqual(new Date(Date.UTC(2026, 11, 21, 23, 0)));
  });

  it("gère les changements d'heure", () => {
    // Nuit du 28 au 29 mars 2026 à Zurich (passage à l'heure d'été) : minuit du 29 = 23 h UTC le 28.
    expect(nextMidnight(new Date(Date.UTC(2026, 2, 28, 12)), "Europe/Zurich")).toEqual(new Date(Date.UTC(2026, 2, 28, 23)));
    // Le 29 dure 23 heures : minuit du 30 = 22 h UTC le 29.
    expect(nextMidnight(new Date(Date.UTC(2026, 2, 29, 12)), "Europe/Zurich")).toEqual(new Date(Date.UTC(2026, 2, 29, 22)));
    expect(nextMidnight(new Date(Date.UTC(2026, 10, 1, 12)), "America/New_York")).toEqual(new Date(Date.UTC(2026, 10, 2, 5)));
  });

  it("n'affiche pas une journée qui n'est plus celle d'aujourd'hui, mais garde la file", () => {
    const pending = [{ id: "a", done: true }];
    const [first] = widgetTimeline(plan, [], pending, new Date(Date.UTC(2026, 11, 22, 8)), "Europe/Zurich");
    expect(first.props).toEqual({ ...EMPTY_WIDGET, pending });
  });

  it("prend le fuseau de l'appareil si celui du profil est inconnu", () => {
    const now = new Date(2026, 11, 31, 23, 59);
    expect(nextMidnight(now, "Pas/UnFuseau")).toEqual(new Date(2027, 0, 1));
    expect(nextMidnight(now)).toEqual(new Date(2027, 0, 1));
    expect(zonedClock(now, "Pas/UnFuseau")).toEqual({ date: "2026-12-31", time: "23:59" });
  });
});

describe("withoutTask", () => {
  it("oublie la touche du widget quand l'app change la tâche", () => {
    expect(withoutTask([{ id: "a", done: true }, { id: "b", done: false }], "a")).toEqual([{ id: "b", done: false }]);
  });
});
