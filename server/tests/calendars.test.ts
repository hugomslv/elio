import { describe, expect, it, vi } from "vitest";
import { choosePrimary, listAllBusy, mergeBusy, type CalendarAccountRow } from "@/lib/calendars";
import { calendarQuery, defaultConfig, isIcloudUrl, looksLikeAppPassword, parseCalendarData, parseCalendars } from "@/lib/calendars/caldav";
import { accountFromIdToken, consentUrl, graphEventBody, graphEventToBusy, TASK_PROP_ID } from "@/lib/calendars/outlook";
import { calendarsView } from "@/lib/calendars/store";
import type { CalendarProvider, ProviderId } from "@/lib/calendars/types";
import type { Busy } from "@/lib/planner";

const H = 3_600_000;
const T0 = Date.parse("2026-12-22T08:00:00Z");
const busy = (id: string, kind: Busy["kind"], startH: number, title = id): Busy => ({ id, title, kind, start: T0 + startH * H, end: T0 + (startH + 1) * H });

const row = (provider: CalendarAccountRow["provider"], is_primary = false): CalendarAccountRow => ({
  id: `${provider}-id`,
  owner: "u1",
  provider,
  account_label: `${provider}@exemple.ch`,
  secret_enc: "v1.SECRET.SECRET.SECRET",
  calendar_id: null,
  read_calendars: [],
  is_primary,
});

describe("agenda principal", () => {
  it("Google reste le principal par défaut quand il est relié (rien ne change pour les utilisateurs Google seuls)", () => {
    expect(choosePrimary(true, [])).toBe("google");
    expect(choosePrimary(true, [row("icloud"), row("outlook")])).toBe("google");
  });
  it("le compte marqué principal l'emporte", () => {
    expect(choosePrimary(true, [row("icloud"), row("outlook", true)])).toBe("outlook");
    expect(choosePrimary(false, [row("icloud", true)])).toBe("icloud");
  });
  it("sans Google : le premier compte relié, sinon aucun", () => {
    expect(choosePrimary(false, [row("outlook"), row("icloud")])).toBe("outlook");
    expect(choosePrimary(false, [])).toBeNull();
  });
});

describe("union des créneaux", () => {
  it("réunit tous les agendas, triés, et garde une tâche d'Elio une seule fois (celle du principal)", () => {
    const merged = mergeBusy(
      [
        { provider: "google", busy: [busy("g1", "fixed", 3), busy("task-1", "flexible", 1, "ancien")] },
        { provider: "icloud", busy: [busy("icloud:a", "fixed", 0), busy("task-1", "flexible", 5, "nouveau")] },
        { provider: "outlook", busy: [busy("outlook:b", "fixed", 2)] },
      ],
      "icloud",
    );
    expect(merged.map((b) => b.id)).toEqual(["icloud:a", "outlook:b", "g1", "task-1"]);
    expect(merged.find((b) => b.id === "task-1")?.title).toBe("nouveau");
  });

  it("garde les rendez-vous fixes en double (un même rendez-vous dans deux agendas ne gêne pas)", () => {
    const merged = mergeBusy([{ provider: "google", busy: [busy("x", "fixed", 1)] }, { provider: "outlook", busy: [busy("x", "fixed", 1)] }], "google");
    expect(merged).toHaveLength(2);
  });

  const fake = (id: ProviderId, result: Busy[] | Error): CalendarProvider => ({
    id,
    listBusy: vi.fn(async () => {
      if (result instanceof Error) throw result;
      return result;
    }),
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    deleteEvent: vi.fn(),
  });

  it("un agenda secondaire en panne est ignoré, le principal en panne fait échouer", async () => {
    const google = fake("google", [busy("g", "fixed", 1)]);
    const icloud = fake("icloud", new Error("iCloud REPORT : 503"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await listAllBusy({ primary: google, all: [google, icloud] }, 0, 1)).map((b) => b.id)).toEqual(["g"]);
    await expect(listAllBusy({ primary: icloud, all: [google, icloud] }, 0, 1)).rejects.toThrow("503");
    quiet.mockRestore();
  });
});

describe("état des agendas pour l'app", () => {
  it("ne renvoie jamais un secret et dit ce qui peut être relié", () => {
    const view = calendarsView(true, false, [row("icloud", true)], { CALENDAR_SECRET_KEY: "a".repeat(64) });
    // iCloud éteint : le compte déjà relié reste visible (et déliable), mais plus proposé.
    expect(JSON.stringify(view)).not.toContain("SECRET");
    expect(view).toEqual({
      primary: "icloud",
      google: { connected: true },
      accounts: [{ provider: "icloud", account: "icloud@exemple.ch", primary: true }],
      hyperplanningConnected: false,
      available: { google: false, gmail: false, icloud: false, outlook: false, iphone: true },
    });
    expect(calendarsView(false, true, [], {}).available).toEqual({ google: false, gmail: false, icloud: false, outlook: false, iphone: true });
    const key = { CALENDAR_SECRET_KEY: "a".repeat(64) };
    expect(calendarsView(false, false, [], { ...key, GOOGLE_CLIENT_ID: "id" }).available.google).toBe(false);
    expect(calendarsView(false, false, [], { ...key, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" }).available.google).toBe(true);
    expect(calendarsView(false, false, [], { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" }).available.google).toBe(false);
    expect(calendarsView(false, false, [], { ...key, ICLOUD_ENABLED: "1" }).available.icloud).toBe(true);
    expect(calendarsView(false, false, [], { ...key, ICLOUD_ENABLED: "0" }).available.icloud).toBe(false);
    expect(calendarsView(false, false, [], { ICLOUD_ENABLED: "1" }).available.icloud).toBe(false);
    // Gmail : son interrupteur en plus des clés Google.
    const google = { ...key, GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" };
    expect(calendarsView(false, false, [], google).available).toMatchObject({ google: true, gmail: false });
    expect(calendarsView(false, false, [], { ...google, GMAIL_ENABLED: "1" }).available.gmail).toBe(true);
    expect(calendarsView(false, false, [], { ...key, GMAIL_ENABLED: "1" }).available.gmail).toBe(false);
  });
});

describe("CalDAV (iCloud)", () => {
  it("n'envoie les identifiants qu'à iCloud en https", () => {
    expect(isIcloudUrl("https://caldav.icloud.com/")).toBe(true);
    expect(isIcloudUrl("https://p23-caldav.icloud.com:443/123/calendars/home/")).toBe(true);
    expect(isIcloudUrl("http://caldav.icloud.com/")).toBe(false);
    expect(isIcloudUrl("https://icloud.com.evil.example/")).toBe(false);
    expect(isIcloudUrl("https://evilicloud.com/")).toBe(false);
    expect(isIcloudUrl("https://user:pw@caldav.icloud.com/")).toBe(false);
    expect(isIcloudUrl("pas une url")).toBe(false);
  });

  it("reconnaît un mot de passe pour app", () => {
    expect(looksLikeAppPassword("abcd-efgh-ijkl-mnop")).toBe(true);
    expect(looksLikeAppPassword("monVraiMotDePasse")).toBe(false);
  });

  it("lit les agendas d'événements (pas les rappels) et ceux qu'on peut modifier", () => {
    const xml = `<?xml version="1.0"?>
<multistatus xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <response><href>/123/calendars/</href><propstat><prop><resourcetype><collection/></resourcetype></prop></propstat></response>
  <response><href>/123/calendars/home/</href><propstat><prop>
    <resourcetype><collection/><C:calendar/></resourcetype><displayname>Domicile &amp; famille</displayname>
    <C:supported-calendar-component-set><C:comp name="VEVENT"/></C:supported-calendar-component-set>
    <current-user-privilege-set><privilege><read/></privilege><privilege><write/></privilege></current-user-privilege-set>
  </prop></propstat></response>
  <response><href>/123/calendars/tasks/</href><propstat><prop>
    <resourcetype><collection/><C:calendar/></resourcetype><displayname>Rappels</displayname>
    <C:supported-calendar-component-set><C:comp name="VTODO"/></C:supported-calendar-component-set>
  </prop></propstat></response>
  <response><href>/123/calendars/shared/</href><propstat><prop>
    <resourcetype><collection/><C:calendar/></resourcetype><displayname>Partagé</displayname>
    <current-user-privilege-set><privilege><read/></privilege></current-user-privilege-set>
  </prop></propstat></response>
</multistatus>`;
    const calendars = parseCalendars(xml, "https://p23-caldav.icloud.com:443/123/calendars/");
    expect(calendars).toEqual([
      { url: "https://p23-caldav.icloud.com/123/calendars/home/", name: "Domicile & famille", writable: true },
      { url: "https://p23-caldav.icloud.com/123/calendars/shared/", name: "Partagé", writable: false },
    ]);
    expect(defaultConfig(calendars)).toEqual({
      calendarUrl: "https://p23-caldav.icloud.com/123/calendars/home/",
      readUrls: ["https://p23-caldav.icloud.com/123/calendars/home/", "https://p23-caldav.icloud.com/123/calendars/shared/"],
    });
    expect(defaultConfig([])).toBeNull();
  });

  it("extrait les événements d'une réponse REPORT (texte échappé ou CDATA)", () => {
    const ics = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nSUMMARY:Tom &amp; Léa\r\nEND:VEVENT\r\nEND:VCALENDAR";
    const xml = `<d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">
<d:response><d:href>/a.ics</d:href><d:propstat><d:prop><cal:calendar-data>${ics}</cal:calendar-data></d:prop></d:propstat></d:response>
<d:response><d:href>/b.ics</d:href><d:propstat><d:prop><cal:calendar-data><![CDATA[BEGIN:VCALENDAR\r\nEND:VCALENDAR]]></cal:calendar-data></d:prop></d:propstat></d:response>
<d:response><d:href>/c.ics</d:href><d:propstat><d:prop><cal:calendar-data/></d:prop></d:propstat></d:response>
</d:multistatus>`;
    const texts = parseCalendarData(xml);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toContain("SUMMARY:Tom & Léa");
  });

  it("demande la période en UTC et les répétitions dépliées", () => {
    const body = calendarQuery(Date.parse("2026-12-21T00:00:00Z"), Date.parse("2027-01-11T00:00:00Z"));
    expect(body).toContain('<c:expand start="20261221T000000Z" end="20270111T000000Z"/>');
    expect(body).toContain('<c:time-range start="20261221T000000Z" end="20270111T000000Z"/>');
  });
});

describe("Microsoft Graph (Outlook)", () => {
  it("convertit un événement Graph (UTC) en créneau, reconnaît les tâches d'Elio", () => {
    const base = { start: { dateTime: "2026-12-22T09:00:00.0000000", timeZone: "UTC" }, end: { dateTime: "2026-12-22T10:30:00.0000000", timeZone: "UTC" } };
    expect(graphEventToBusy({ id: "AAMk1", subject: "Réunion", showAs: "busy", ...base })).toEqual({
      id: "outlook:AAMk1",
      title: "Réunion",
      kind: "fixed",
      start: Date.parse("2026-12-22T09:00:00Z"),
      end: Date.parse("2026-12-22T10:30:00Z"),
    });
    expect(graphEventToBusy({ id: "2", ...base, singleValueExtendedProperties: [{ id: TASK_PROP_ID, value: "task-7" }] })).toMatchObject({
      id: "task-7",
      kind: "flexible",
      title: "(sans titre)",
    });
    expect(graphEventToBusy({ id: "3", ...base, isAllDay: true })).toBeNull();
    expect(graphEventToBusy({ id: "4", ...base, showAs: "free" })).toBeNull();
    expect(graphEventToBusy({ id: "5", ...base, isCancelled: true })).toBeNull();
  });

  it("écrit les événements en UTC, avec l'id de la tâche", () => {
    const body = graphEventBody({ title: "Lessive", start: Date.parse("2026-12-22T17:00:00Z"), end: Date.parse("2026-12-22T17:30:00Z"), taskId: "t1" });
    expect(body).toEqual({
      subject: "Lessive",
      start: { dateTime: "2026-12-22T17:00:00.000", timeZone: "UTC" },
      end: { dateTime: "2026-12-22T17:30:00.000", timeZone: "UTC" },
      categories: ["Elio"],
      singleValueExtendedProperties: [{ id: TASK_PROP_ID, value: "t1" }],
    });
    expect(graphEventToBusy({ id: "x", ...body, singleValueExtendedProperties: body.singleValueExtendedProperties })?.id).toBe("t1");
  });

  it("demande le consentement sur le point d'accès commun (organisations et comptes personnels)", () => {
    process.env.MICROSOFT_CLIENT_ID = "11111111-2222-3333-4444-555555555555";
    const url = new URL(consentUrl("https://elio.app/api/microsoft/callback", "state-123"));
    expect(url.origin + url.pathname).toBe("https://login.microsoftonline.com/common/oauth2/v2.0/authorize");
    expect(url.searchParams.get("scope")?.split(" ")).toEqual(
      expect.arrayContaining(["offline_access", "https://graph.microsoft.com/Calendars.ReadWrite"]),
    );
    expect(url.searchParams.get("state")).toBe("state-123");
    expect(url.searchParams.get("response_type")).toBe("code");
  });

  it("lit le compte dans l'id_token", () => {
    const tok = (claims: object) => ["h", Buffer.from(JSON.stringify(claims)).toString("base64url"), "s"].join(".");
    expect(accountFromIdToken(tok({ email: "joe@outlook.com" }))).toBe("joe@outlook.com");
    expect(accountFromIdToken(tok({ preferred_username: "joe@hes-so.ch" }))).toBe("joe@hes-so.ch");
    expect(accountFromIdToken(tok({}))).toBeNull();
    expect(accountFromIdToken("x")).toBeNull();
  });
});
