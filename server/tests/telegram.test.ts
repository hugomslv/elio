import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  classify,
  forwardedText,
  notificationText,
  parseUpdate,
  secretMatches,
  splitMessage,
  startLink,
  TEXTS,
  type TgMessage,
  type TgUpdate,
} from "@/lib/telegram-core";

describe("secret du webhook", () => {
  it("accepte seulement le secret exact", () => {
    expect(secretMatches("s3cret_-", "s3cret_-")).toBe(true);
    expect(secretMatches("s3cret", "s3cret_-")).toBe(false);
    expect(secretMatches("", "s3cret")).toBe(false);
    expect(secretMatches(null, "s3cret")).toBe(false);
  });
  it("refuse tout quand aucun secret n'est configuré", () => {
    expect(secretMatches("x", undefined)).toBe(false);
    expect(secretMatches("", "")).toBe(false);
  });
});

const msg = (m: Partial<TgMessage>): TgUpdate => ({
  update_id: 1,
  message: { message_id: 1, chat: { id: 42, type: "private" }, from: { id: 42, first_name: "Joe", username: "joe" }, ...m },
});

describe("classify", () => {
  it("reconnaît /start avec ou sans jeton, et /stop", () => {
    expect(classify(msg({ text: "/start abc_DEF-1" }))).toEqual({ kind: "start", chatId: 42, token: "abc_DEF-1", username: "joe" });
    expect(classify(msg({ text: "/start" }))).toEqual({ kind: "start", chatId: 42, token: null, username: "joe" });
    expect(classify(msg({ text: "/stop@elio_bot" }))).toEqual({ kind: "stop", chatId: 42 });
  });
  it("transmet le texte et la légende d'une photo", () => {
    expect(classify(msg({ text: "  dentiste jeudi 14h " }))).toEqual({ kind: "text", chatId: 42, text: "dentiste jeudi 14h" });
    expect(classify(msg({ caption: "ticket du concert" }))).toEqual({ kind: "text", chatId: 42, text: "ticket du concert" });
  });
  it("présente un message transféré comme du contenu à ranger, même s'il ressemble à une commande", () => {
    const origin = { type: "user" as const, date: 0, sender_user: { id: 7, first_name: "Léa", last_name: "Martin" } };
    expect(classify(msg({ text: "On se voit samedi à 18h ?", forward_origin: origin }))).toEqual({
      kind: "text",
      chatId: 42,
      text: "Message transféré de Léa Martin (à ranger) :\n« On se voit samedi à 18h ? »",
    });
    expect(classify(msg({ text: "/stop", forward_origin: origin })).kind).toBe("text");
    expect(forwardedText({ type: "hidden_user", date: 0, sender_user_name: "Tom" }, "salut")).toContain("de Tom");
    expect(forwardedText({ type: "channel", date: 0, chat: { id: 1, type: "channel", title: "Infos HES" }, message_id: 3 }, "x")).toContain("de Infos HES");
    expect(
      forwardedText({ type: "chat", date: 0, sender_chat: { id: 1, type: "group", title: "Coloc" }, author_signature: "Max" }, "x"),
    ).toContain("de Max (Coloc)");
  });
  it("repère les vocaux, ignore les groupes et les bots, signale le reste", () => {
    expect(classify(msg({ voice: {} }))).toEqual({ kind: "voice", chatId: 42 });
    expect(classify(msg({ video_note: {} }))).toEqual({ kind: "voice", chatId: 42 });
    expect(classify(msg({}))).toEqual({ kind: "unsupported", chatId: 42 });
    expect(classify(msg({ text: "hey", chat: { id: -5, type: "group" } }))).toEqual({ kind: "ignore" });
    expect(classify(msg({ text: "hey", from: { id: 9, is_bot: true, first_name: "b" } }))).toEqual({ kind: "ignore" });
    expect(classify({ update_id: 3 })).toEqual({ kind: "ignore" });
  });
});

describe("mise en forme", () => {
  it("lit seulement un corps de mise à jour valide", () => {
    expect(parseUpdate({ update_id: 5 })).toEqual({ update_id: 5 });
    expect(parseUpdate({ update_id: "5" })).toBeNull();
    expect(parseUpdate(null)).toBeNull();
  });
  it("construit le lien de liaison", () => {
    expect(startLink("elio_bot", "abc-_1")).toBe("https://t.me/elio_bot?start=abc-_1");
  });
  it("découpe les longs messages, de préférence à un saut de ligne", () => {
    expect(splitMessage("court")).toEqual(["court"]);
    const parts = splitMessage(`${"a".repeat(8)}\n${"b".repeat(8)}`, 10);
    expect(parts).toEqual(["aaaaaaaa", "bbbbbbbb"]);
    expect(splitMessage("x".repeat(25), 10)).toEqual(["x".repeat(10), "x".repeat(10), "x".repeat(5)]);
  });
  it("échappe la notification en HTML", () => {
    expect(notificationText("Anniv <Léa>", "a & b")).toEqual({ text: "<b>Anniv &lt;Léa&gt;</b>\na &amp; b", html: true });
  });
  it("envoie une notification trop longue en texte brut, pour ne jamais couper une balise", () => {
    const body = "<&>".repeat(2000);
    expect(notificationText("Ta journée", body)).toEqual({ text: `Ta journée\n${body}`, html: false });
  });
});

// ---------- Webhook avec base simulée ----------

type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({ tables: {} as Record<string, Row[]> }));

vi.mock("@/lib/db", () => {
  type Filter = (r: Row) => boolean;
  const builder = (table: string) => {
    const rows = () => (store.tables[table] ??= []);
    const filters: Filter[] = [];
    let run: () => Row[] = () => rows().filter((r) => filters.every((f) => f(r)));
    const q: Record<string, unknown> = {
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      lt: (k: string, v: string) => (filters.push((r) => String(r[k]) < v), q),
      select: () => q,
      then: (ok: (v: unknown) => unknown) => ok({ data: run(), error: null }),
    };
    return {
      select: () => q,
      insert: (row: Row) => ((run = () => (rows().push(row), [row])), q),
      update: (patch: Row) => (
        (run = () => {
          const hit = rows().filter((r) => filters.every((f) => f(r)));
          for (const r of hit) Object.assign(r, patch);
          return hit;
        }),
        q
      ),
      delete: () => (
        (run = () => {
          const hit = rows().filter((r) => filters.every((f) => f(r)));
          store.tables[table] = rows().filter((r) => !hit.includes(r));
          return hit;
        }),
        q
      ),
      upsert: (row: Row, opts: { onConflict: string; ignoreDuplicates?: boolean }) => (
        (run = () => {
          const existing = rows().find((r) => r[opts.onConflict] === row[opts.onConflict]);
          if (existing && opts.ignoreDuplicates) return [];
          if (existing) return [Object.assign(existing, row)];
          rows().push({ received_at: new Date().toISOString(), ...row });
          return [row];
        }),
        q
      ),
    };
  };
  return {
    unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
      if (res.error) throw new Error(res.error.message);
      return res.data;
    },
    db: () => ({ from: builder }),
  };
});

const app = vi.hoisted(() => ({
  handleMessage: vi.fn(async (_ctx: unknown, text: string) => `Elio a rangé : ${text}`),
  access: true,
  messagesToday: 0,
}));
vi.mock("@/lib/orchestrator", () => ({
  loadCtx: async (userId: string) => ({ userId, profile: { access: app.access } }),
  handleMessage: app.handleMessage,
}));
vi.mock("@/lib/billing", async () => {
  const { HttpError } = await import("@/lib/api");
  return {
    requireAccess: () => {
      if (!app.access) throw new HttpError(402, { error: "Ton essai est terminé.", url: "https://elio.ch/prix" });
    },
  };
});
vi.mock("@/lib/usage", () => ({
  loadUsageState: async () => ({ messagesToday: app.messagesToday, monthCostUsd: 0 }),
  limitsFromEnv: () => ({ dailyMessages: 150, monthlyCostUsd: 3 }),
  checkLimits: (s: { messagesToday: number }) =>
    s.messagesToday >= 150 ? { ok: false, reason: "daily", message: "Limite du jour atteinte." } : { ok: true },
}));

// Bot API simulée : on garde chaque appel.
const sent: { method: string; payload: Record<string, unknown> }[] = [];
let blocked = false;
vi.stubGlobal(
  "fetch",
  vi.fn(async (url: string, init: { body: string }) => {
    const method = url.split("/").pop()!;
    sent.push({ method, payload: JSON.parse(init.body) });
    if (blocked) return new Response(JSON.stringify({ ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" }), { status: 403 });
    const result = method === "getMe" ? { username: "elio_test_bot" } : true;
    return new Response(JSON.stringify({ ok: true, result }));
  }),
);

const { handleWebhook } = await import("@/lib/telegramWebhook");
const { issueLinkUrl, notifyTelegram, telegramAvailable, telegramStatus } = await import("@/lib/telegram");

const SECRET = "secret_de_test";
let nextUpdate = 100;
const replies = () => sent.filter((s) => s.method === "sendMessage").map((s) => s.payload.text);

/** Envoie une mise à jour au webhook et attend la fin du traitement différé. */
async function deliver(update: Partial<TgUpdate> & { update_id?: number }, secret = SECRET) {
  const tasks: Promise<void>[] = [];
  const res = await handleWebhook(
    new Request("http://localhost/api/telegram/webhook", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": secret, "content-type": "application/json" },
      body: JSON.stringify({ update_id: nextUpdate++, ...update }),
    }),
    (task) => tasks.push(task()),
  );
  await Promise.all(tasks);
  return res;
}
const text = (t: string, extra: Partial<TgMessage> = {}) => ({
  message: { message_id: 1, chat: { id: 42, type: "private" as const }, from: { id: 42, first_name: "Joe", username: "joe" }, text: t, ...extra },
});

describe("webhook Telegram", () => {
  beforeEach(() => {
    store.tables = {};
    sent.length = 0;
    blocked = false;
    app.handleMessage.mockClear();
    app.access = true;
    app.messagesToday = 0;
    process.env.TELEGRAM_BOT_TOKEN = "123:abc";
    process.env.TELEGRAM_WEBHOOK_SECRET = SECRET;
  });

  it("refuse un appel sans le bon secret, sans rien traiter", async () => {
    const res = await deliver(text("coucou"), "mauvais");
    expect(res.status).toBe(401);
    expect(store.tables.telegram_updates ?? []).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("explique la liaison à un chat non relié, sans appeler Elio", async () => {
    const res = await deliver(text("dentiste jeudi"));
    expect(res.status).toBe(200);
    expect(replies()).toEqual([TEXTS.notLinked]);
    expect(app.handleMessage).not.toHaveBeenCalled();
  });

  it("relie le chat au /start <jeton>, une seule fois, puis /stop le délie", async () => {
    const { url } = await issueLinkUrl("u1");
    expect(url).toMatch(/^https:\/\/t\.me\/elio_test_bot\?start=[A-Za-z0-9_-]{43}$/);
    const token = new URL(url).searchParams.get("start")!;
    // Seul le hachage est en base.
    expect(JSON.stringify(store.tables.telegram_link_tokens)).not.toContain(token);

    await deliver(text(`/start ${token}`));
    expect(replies()).toEqual([TEXTS.linked]);
    expect(await telegramStatus("u1")).toEqual({ linked: true, username: "joe", notify: false, available: true });

    // Le même lien ne sert pas deux fois (ex. pour un autre chat).
    await deliver(text(`/start ${token}`, { chat: { id: 99, type: "private" } }));
    expect(replies().at(-1)).toBe(TEXTS.badToken);
    expect(store.tables.telegram_links).toHaveLength(1);

    await deliver(text("/stop"));
    expect(replies().at(-1)).toBe(TEXTS.unlinked);
    expect(await telegramStatus("u1")).toEqual({ linked: false, username: null, notify: false, available: true });
  });

  it("ne fait jamais passer un chat déjà relié à un autre compte", async () => {
    store.tables.telegram_links = [{ chat_id: 42, owner: "victime", username: "joe", notify: true }];
    const { url } = await issueLinkUrl("intrus");
    const token = new URL(url).searchParams.get("start")!;
    await deliver(text(`/start ${token}`));
    expect(replies()).toEqual([TEXTS.otherAccount]);
    expect(store.tables.telegram_links).toEqual([{ chat_id: 42, owner: "victime", username: "joe", notify: true }]);
    // Le jeton est consommé : il ne resservira pas, même après /stop.
    expect(store.tables.telegram_link_tokens).toHaveLength(0);
  });

  it("garde les rappels quand le même compte relie à nouveau le même chat", async () => {
    store.tables.telegram_links = [{ chat_id: 42, owner: "u1", username: "joe", notify: true }];
    const { url } = await issueLinkUrl("u1");
    await deliver(text(`/start ${new URL(url).searchParams.get("start")}`));
    expect(replies()).toEqual([TEXTS.linked]);
    expect(await telegramStatus("u1")).toEqual({ linked: true, username: "joe", notify: true, available: true });
  });

  it("prévient la personne si le traitement différé échoue avant Elio", async () => {
    const { url } = await issueLinkUrl("u1");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // La table des liens devient illisible : ownerOfChat lève (store.tables est recréé avant chaque test).
    Object.defineProperty(store.tables, "telegram_links", { get: () => { throw new Error("base indisponible"); }, configurable: true });
    await deliver(text(`/start ${new URL(url).searchParams.get("start")}`));
    expect(replies()).toEqual([TEXTS.failed]);
  });

  it("refuse un jeton expiré", async () => {
    const { url } = await issueLinkUrl("u1", Date.now() - 11 * 60_000);
    await deliver(text(`/start ${new URL(url).searchParams.get("start")}`));
    expect(replies()).toEqual([TEXTS.badToken]);
    expect(store.tables.telegram_links ?? []).toHaveLength(0);
  });

  it("ignore une mise à jour déjà reçue (Telegram réessaie)", async () => {
    store.tables.telegram_links = [{ chat_id: 42, owner: "u1", username: "joe", notify: false }];
    await deliver({ update_id: 7, ...text("acheter du pain") });
    const again = await deliver({ update_id: 7, ...text("acheter du pain") });
    expect(again.status).toBe(200);
    expect(app.handleMessage).toHaveBeenCalledTimes(1);
    expect(replies()).toEqual(["Elio a rangé : acheter du pain"]);
  });

  describe("chat relié", () => {
    beforeEach(() => {
      store.tables.telegram_links = [{ chat_id: 42, owner: "u1", username: "joe", notify: false }];
    });

    it("passe le texte à Elio et renvoie sa réponse", async () => {
      await deliver(text("Anniversaire de Léa le 3 mars"));
      expect(app.handleMessage).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1" }), "Anniversaire de Léa le 3 mars");
      expect(sent.map((s) => s.method)).toEqual(["sendChatAction", "sendMessage"]);
      expect(sent[1].payload).toMatchObject({ chat_id: 42, text: "Elio a rangé : Anniversaire de Léa le 3 mars" });
    });

    it("range un message transféré comme du contenu", async () => {
      await deliver(text("Ton colis arrive mardi", { forward_origin: { type: "hidden_user", date: 0, sender_user_name: "La Poste" } }));
      expect(app.handleMessage).toHaveBeenCalledWith(expect.anything(), "Message transféré de La Poste (à ranger) :\n« Ton colis arrive mardi »");
    });

    it("répond poliment aux vocaux", async () => {
      await deliver({ message: { message_id: 1, chat: { id: 42, type: "private" }, voice: { file_id: "x" } } });
      expect(replies()).toEqual([TEXTS.voice]);
      expect(app.handleMessage).not.toHaveBeenCalled();
    });

    it("applique l'abonnement et les limites comme /api/message", async () => {
      app.access = false;
      await deliver(text("hello"));
      expect(replies().at(-1)).toBe("Ton essai est terminé.\nhttps://elio.ch/prix");
      app.access = true;
      app.messagesToday = 150;
      await deliver(text("hello"));
      expect(replies().at(-1)).toBe("Limite du jour atteinte.");
      expect(app.handleMessage).not.toHaveBeenCalled();
    });

    it("prévient si Elio échoue", async () => {
      app.handleMessage.mockRejectedValueOnce(new Error("Claude indisponible"));
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      await deliver(text("hello"));
      expect(replies()).toEqual([TEXTS.failed]);
    });

    it("envoie les notifications seulement si elles sont activées", async () => {
      expect(await notifyTelegram("u1", "Ta journée", "Sport à 18h")).toBe(0);
      store.tables.telegram_links[0].notify = true;
      expect(await notifyTelegram("u1", "Ta journée", "Sport à 18h")).toBe(1);
      expect(sent.at(-1)?.payload).toMatchObject({ chat_id: 42, text: "<b>Ta journée</b>\nSport à 18h", parse_mode: "HTML" });
      expect(await notifyTelegram("u2", "x", "y")).toBe(0);
    });

    it("délie le chat quand l'utilisateur a bloqué le bot", async () => {
      store.tables.telegram_links[0].notify = true;
      blocked = true;
      expect(await notifyTelegram("u1", "Ta journée", "Sport à 18h")).toBe(0);
      expect(store.tables.telegram_links).toHaveLength(0);
    });
  });
});

describe("telegramAvailable", () => {
  it("demande le jeton du bot et le secret du webhook", () => {
    expect(telegramAvailable({})).toBe(false);
    expect(telegramAvailable({ TELEGRAM_BOT_TOKEN: "t" })).toBe(false);
    expect(telegramAvailable({ TELEGRAM_BOT_TOKEN: "t", TELEGRAM_WEBHOOK_SECRET: "s" })).toBe(true);
  });
});
