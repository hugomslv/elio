import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  firstOnSite,
  geocode,
  getJson,
  isRemote,
  pickTrain,
  trainLine,
  weatherLine,
  type Connection,
  type Fetch,
  type Forecast,
} from "@/lib/brief-core";
import type { Profile } from "@/lib/db";
import type { Ctx } from "@/lib/orchestrator";
import { DEFAULT_SETTINGS } from "@/lib/planner";

// ELIO-55 : météo et train du brief du matin, avec des services simulés (aucun réseau).

const store = vi.hoisted(() => ({ updates: [] as Record<string, unknown>[], error: null as { code: string; message: string } | null }));

vi.mock("@/lib/db", () => ({
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
  db: () => ({
    from: () => ({
      update: (fields: Record<string, unknown>) => ({
        eq: () => ({
          select: () => ({
            single: async () => {
              if (store.error) return { data: null, error: store.error };
              store.updates.push(fields);
              return { data: { ...base, ...fields }, error: null };
            },
          }),
        }),
      }),
    }),
  }),
}));

const { BriefPatch, briefExtras, saveBrief, NOT_READY } = await import("@/lib/brief");

const TZ = "Europe/Zurich";
/** Heure de Zurich (UTC+1 en décembre) le 23.12.2026, en ms. */
const at = (hhmm: string) => Date.parse(`2026-12-23T${hhmm}:00+01:00`);
const sec = (hhmm: string) => at(hhmm) / 1000;
const NOW = at("06:00");

const base: Profile = {
  user_id: "u1",
  first_name: "Joe",
  timezone: TZ,
  google_refresh_token: null,
  google_calendar_id: "primary",
  hyperplanning_url: null,
  settings: {},
  onboarded_at: null,
  stripe_customer_id: null,
  stripe_subscription_id: null,
  subscription_status: "none",
  subscription_plan: null,
  current_period_end: null,
  past_due_since: null,
  trial_ends_at: null,
};

const ctxOf = (p: Partial<Profile> = {}): Ctx => ({ userId: "u1", profile: { ...base, ...p }, google: null, settings: DEFAULT_SETTINGS });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const forecast: Forecast = {
  daily: { temperature_2m_min: [2.6], temperature_2m_max: [8.7] },
  hourly: {
    time: Array.from({ length: 24 }, (_, h) => `2026-12-23T${String(h).padStart(2, "0")}:00`),
    precipitation_probability: Array.from({ length: 24 }, (_, h) => (h === 3 ? 90 : h >= 14 ? 70 : 10)),
  },
};

const train = (dep: string, arr: string, extra: Partial<Connection> & { delay?: number; cancelled?: boolean } = {}): Connection => ({
  from: { station: { name: "Fribourg" }, departureTimestamp: sec(dep), platform: "2", delay: extra.delay ?? null, cancelled: extra.cancelled ?? null },
  to: { station: { name: "Lausanne" }, arrivalTimestamp: sec(arr), delay: extra.delay ?? null },
  products: ["IR 15"],
});

/** Services simulés : chaque hôte répond ce qu'on lui donne (ou lève). Les URL appelées sont gardées. */
function services(answers: Record<string, () => Promise<Response>>) {
  const calls: string[] = [];
  const fetchFn: Fetch = async (url) => {
    calls.push(url);
    const host = new URL(url).host;
    const answer = answers[host];
    if (!answer) throw new Error(`hôte inattendu : ${host}`);
    return answer();
  };
  return { fetchFn, calls };
}

beforeEach(() => {
  store.updates = [];
  store.error = null;
});

describe("ligne météo", () => {
  it("min et max arrondis, première heure de pluie probable de la journée, veste", () => {
    expect(weatherLine("Fribourg", forecast)).toBe("Météo à Fribourg : 3 à 9 °C, pluie probable vers 14 h, prends une veste.");
  });

  it("sans pluie et doux : ni pluie ni veste", () => {
    const f: Forecast = { daily: { temperature_2m_min: [14], temperature_2m_max: [24] }, hourly: { time: ["2026-12-23T12:00"], precipitation_probability: [20] } };
    expect(weatherLine("Lausanne", f)).toBe("Météo à Lausanne : 14 à 24 °C.");
  });

  it("froid sans pluie : la veste reste utile", () => {
    const f: Forecast = { daily: { temperature_2m_min: [-3], temperature_2m_max: [4] } };
    expect(weatherLine("Bulle", f)).toBe("Météo à Bulle : -3 à 4 °C, prends une veste.");
  });

  it("données incomplètes : pas de ligne", () => {
    expect(weatherLine("Bulle", { daily: { temperature_2m_min: [null], temperature_2m_max: [4] } })).toBeNull();
    expect(weatherLine("Bulle", {})).toBeNull();
  });
});

describe("choix du train", () => {
  const arriveBy = at("08:20"); // cours à 08:30, 10 min de marge

  it("le dernier train qui arrive à temps", () => {
    const list = [train("06:34", "07:20"), train("07:04", "07:50"), train("07:34", "08:20"), train("08:04", "08:50")];
    expect(pickTrain(list, arriveBy, NOW)?.train.from.departureTimestamp).toBe(sec("07:34"));
  });

  it("un retard qui fait arriver trop tard : le train d'avant", () => {
    const list = [train("07:04", "07:50"), train("07:34", "08:20", { delay: 5 })];
    expect(pickTrain(list, arriveBy, NOW)?.train.from.departureTimestamp).toBe(sec("07:04"));
  });

  it("le train idéal est supprimé : le précédent, et on le signale", () => {
    const list = [train("07:04", "07:50"), train("07:34", "08:20", { cancelled: true })];
    const choice = pickTrain(list, arriveBy, NOW)!;
    expect(choice.train.from.departureTimestamp).toBe(sec("07:04"));
    expect(trainLine(choice, { title: "Maths", start: at("08:30") }, TZ)).toBe(
      "Train : IR 15 à 07:04 de Fribourg (voie 2), arrivée 07:50 à Lausanne, pour « Maths » à 08:30. Le train de 07:34 est supprimé.",
    );
  });

  it("déjà parti ou aucun à temps : rien", () => {
    expect(pickTrain([train("05:30", "06:16")], arriveBy, NOW)).toBeNull();
    expect(pickTrain([train("08:04", "08:50")], arriveBy, NOW)).toBeNull();
    expect(pickTrain([], arriveBy, NOW)).toBeNull();
  });

  it("ligne avec retard annoncé et voie du pronostic", () => {
    const t = train("07:04", "07:50", { delay: 3 });
    t.from.prognosis = { platform: "3" };
    expect(trainLine({ train: t, cancelled: null }, { title: "Atelier", start: at("08:30") }, TZ)).toBe(
      "Train : IR 15 à 07:04 de Fribourg (voie 3), arrivée 07:50 à Lausanne, pour « Atelier » à 08:30. Retard annoncé : +3 min.",
    );
  });

  it("premier rendez-vous sur place : ni à distance ni déjà commencé", () => {
    expect(isRemote("Cours à distance")).toBe(true);
    expect(isRemote("Réunion Teams")).toBe(true);
    expect(isRemote("Maths")).toBe(false);
    const events = [
      { title: "Réveil yoga", start: at("05:30") },
      { title: "Cours en ligne", start: at("08:00") },
      { title: "Maths", start: at("10:15") },
      { title: "Anglais", start: at("09:00") },
    ];
    expect(firstOnSite(events, NOW)?.title).toBe("Anglais");
    expect(firstOnSite([{ title: "Visio avec le prof", start: at("09:00") }], NOW)).toBeNull();
  });
});

describe("appels externes", () => {
  it("délai dépassé, erreur HTTP ou JSON illisible : null", async () => {
    const slow: Fetch = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("abort"))));
    expect(await getJson("https://x.test/", slow, 20)).toBeNull();
    expect(await getJson("https://x.test/", async () => json({}, 500))).toBeNull();
    expect(await getJson("https://x.test/", async () => new Response("pas du json"))).toBeNull();
  });

  it("géocodage : la Suisse d'abord, puis partout, sinon ville inconnue", async () => {
    const urls: string[] = [];
    const answers = [json({}), json({ results: [{ name: "Annecy", latitude: 45.9, longitude: 6.12 }] })];
    const found = await geocode("Annecy", async (url) => (urls.push(url), answers.shift()!));
    expect(found).toEqual({ name: "Annecy", lat: 45.9, lon: 6.12 });
    expect(urls[0]).toContain("countryCode=CH");
    expect(urls[1]).not.toContain("countryCode");
    expect(await geocode("Xyzzy", async () => json({}))).toBe("unknown");
    expect(await geocode("Fribourg", async () => json({}, 503))).toBeNull();
  });
});

describe("brief du matin : météo et train", () => {
  const commute = { home_place: "Fribourg", home_lat: 46.8, home_lon: 7.15, commute_from: "Fribourg", commute_to: "Lausanne" };
  const events = [{ title: "Maths", start: at("08:30") }];

  it("une ligne météo puis une ligne train", async () => {
    const { fetchFn, calls } = services({
      "api.open-meteo.com": async () => json(forecast),
      "transport.opendata.ch": async () => json({ connections: [train("07:04", "07:50"), train("07:34", "08:20")] }),
    });
    expect(await briefExtras(ctxOf(commute), events, NOW, fetchFn)).toEqual([
      "Météo à Fribourg : 3 à 9 °C, pluie probable vers 14 h, prends une veste.",
      "Train : IR 15 à 07:34 de Fribourg (voie 2), arrivée 08:20 à Lausanne, pour « Maths » à 08:30.",
    ]);
    const trainUrl = new URL(calls.find((c) => c.includes("transport"))!);
    expect(Object.fromEntries(trainUrl.searchParams)).toMatchObject({ from: "Fribourg", to: "Lausanne", date: "2026-12-23", time: "08:20", isArrivalTime: "1" });
  });

  it("sans rendez-vous sur place, sans trajet ni ville : aucun appel, aucune ligne", async () => {
    const { fetchFn, calls } = services({ "api.open-meteo.com": async () => json(forecast) });
    expect(await briefExtras(ctxOf({ ...commute, home_place: null }), [{ title: "Cours à distance", start: at("08:30") }], NOW, fetchFn)).toEqual([]);
    expect(await briefExtras(ctxOf(), events, NOW, fetchFn)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("un service en panne ou qui lève : sa ligne est omise, l'autre reste", async () => {
    const down = services({
      "api.open-meteo.com": async () => {
        throw new Error("réseau");
      },
      "transport.opendata.ch": async () => json({ connections: [train("07:34", "08:20")] }),
    });
    expect(await briefExtras(ctxOf(commute), events, NOW, down.fetchFn)).toEqual([
      "Train : IR 15 à 07:34 de Fribourg (voie 2), arrivée 08:20 à Lausanne, pour « Maths » à 08:30.",
    ]);
    const bad = services({ "api.open-meteo.com": async () => json(forecast), "transport.opendata.ch": async () => json({ error: "x" }, 500) });
    expect(await briefExtras(ctxOf(commute), events, NOW, bad.fetchFn)).toEqual([
      "Météo à Fribourg : 3 à 9 °C, pluie probable vers 14 h, prends une veste.",
    ]);
  });

  it("ville sans coordonnées : géocodée au passage et gardée", async () => {
    const { fetchFn } = services({
      "geocoding-api.open-meteo.com": async () => json({ results: [{ name: "Fribourg", latitude: 46.8, longitude: 7.15 }] }),
      "api.open-meteo.com": async () => json(forecast),
    });
    const lines = await briefExtras(ctxOf({ home_place: "Fribourg" }), [], NOW, fetchFn);
    expect(lines).toEqual(["Météo à Fribourg : 3 à 9 °C, pluie probable vers 14 h, prends une veste."]);
    expect(store.updates).toEqual([{ home_lat: 46.8, home_lon: 7.15 }]);
  });
});

describe("enregistrement de la ville et du trajet", () => {
  it("nouvelle ville géocodée, trajet enregistré tel quel", async () => {
    const ctx = ctxOf();
    const fetchFn: Fetch = async () => json({ results: [{ name: "Fribourg", latitude: 46.8, longitude: 7.15 }] });
    const saved = await saveBrief(ctx, { homePlace: "Fribourg", commuteFrom: "Fribourg", commuteTo: "Lausanne" }, fetchFn);
    expect(store.updates).toEqual([{ home_place: "Fribourg", home_lat: 46.8, home_lon: 7.15, commute_from: "Fribourg", commute_to: "Lausanne" }]);
    expect(ctx.profile).toBe(saved);
  });

  it("ville inconnue : refusée ; service muet : gardée sans coordonnées", async () => {
    await expect(saveBrief(ctxOf(), { homePlace: "Xyzzy" }, async () => json({}))).rejects.toThrow("Je ne trouve pas la ville « Xyzzy ».");
    expect(store.updates).toEqual([]);
    await saveBrief(ctxOf(), { homePlace: "Fribourg" }, async () => json({}, 503));
    expect(store.updates).toEqual([{ home_place: "Fribourg", home_lat: null, home_lon: null }]);
  });

  it("base sans la migration 022 : message clair", async () => {
    store.error = { code: "PGRST204", message: "column not found" };
    await expect(saveBrief(ctxOf(), { commuteTo: "Berne" })).rejects.toThrow(NOT_READY);
  });
});

describe("saisie de l'app", () => {
  it("nettoie, vide = effacé, refuse l'inconnu et le trop long", () => {
    expect(BriefPatch.parse({ homePlace: "  Fribourg\n ", commuteTo: "" })).toEqual({ homePlace: "Fribourg", commuteTo: null });
    expect(BriefPatch.safeParse({ city: "Berne" }).success).toBe(false);
    expect(BriefPatch.safeParse({ commuteFrom: "x".repeat(81) }).success).toBe(false);
  });
});
