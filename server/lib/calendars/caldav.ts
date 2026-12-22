// iCloud par CalDAV (https://caldav.icloud.com) : identifiant Apple + mot de passe pour app (authentification Basic).
// Découverte (principal -> calendar-home-set -> agendas), lecture (REPORT calendar-query) et écriture (PUT .ics).
// Le mot de passe n'est jamais loggé : les messages d'erreur ne contiennent que le statut HTTP.

import { randomUUID } from "node:crypto";
import { assertPublicHttps } from "../safeFetch";
import { buildEvent, ELIO_UID, icsDate, parseBusy } from "./ics";
import type { CalendarProvider } from "./types";

export const ICLOUD_ROOT = "https://caldav.icloud.com/";

const MAX_REDIRECTS = 3;

export type IcloudCredentials = { appleId: string; appPassword: string };
export type IcloudCalendar = { url: string; name: string; writable: boolean };
export type IcloudConfig = { calendarUrl: string; readUrls: string[] };

/** Refus d'identifiants par iCloud : à montrer tel quel à l'utilisateur. */
export class IcloudAuthError extends Error {
  constructor() {
    super("iCloud a refusé l'identifiant Apple ou le mot de passe pour app. Vérifie-les, ou crée un nouveau mot de passe pour app.");
  }
}

/** Seules les adresses https d'iCloud reçoivent les identifiants (jamais une adresse renvoyée par un tiers). */
export function isIcloudUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && !url.username && !url.password && (host === "icloud.com" || host.endsWith(".icloud.com"));
  } catch {
    return false;
  }
}

/** Format d'un mot de passe pour app Apple : 4 groupes de 4 lettres minuscules séparés par des tirets. */
export function looksLikeAppPassword(s: string): boolean {
  return /^[a-z]{4}-[a-z]{4}-[a-z]{4}-[a-z]{4}$/.test(s.trim());
}

// ---------- XML (réponses multistatus), sans dépendance : on ne lit que quelques éléments connus ----------

const NAME = (tag: string) => `(?:[\\w-]+:)?${tag}`;

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c: string) => c)
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Contenus (bruts) des éléments `tag`, quel que soit le préfixe d'espace de noms. */
export function xmlBlocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${NAME(tag)}(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</${NAME(tag)}\\s*>)`, "gi");
  return [...xml.matchAll(re)].map((m) => m[1] ?? "");
}

/** Texte décodé du premier élément `tag`, ou null. */
export function xmlText(xml: string, tag: string): string | null {
  const block = xmlBlocks(xml, tag)[0];
  return block === undefined ? null : decodeXml(block).trim();
}

/** Agendas d'une réponse PROPFIND (Depth 1) sur le calendar-home-set : seulement ceux qui acceptent des événements. */
export function parseCalendars(xml: string, base: string): IcloudCalendar[] {
  const out: IcloudCalendar[] = [];
  for (const response of xmlBlocks(xml, "response")) {
    const href = xmlText(response, "href");
    const type = xmlBlocks(response, "resourcetype")[0] ?? "";
    if (!href || !new RegExp(`<${NAME("calendar")}[\\s/>]`, "i").test(type)) continue;
    const components = xmlBlocks(response, "supported-calendar-component-set")[0];
    if (components !== undefined && components.trim() && !/name=["']VEVENT["']/i.test(components)) continue;
    // Absent ou vide (propriété non fournie, propstat 404) : on suppose l'agenda modifiable.
    const privileges = xmlBlocks(response, "current-user-privilege-set")[0];
    const writable = !privileges?.trim() || new RegExp(`<${NAME("(?:write|write-content|all)")}[\\s/>]`, "i").test(privileges);
    out.push({ url: new URL(href, base).toString(), name: xmlText(response, "displayname") || "Calendrier", writable });
  }
  return out;
}

/** Textes ics d'une réponse REPORT calendar-query. */
export function parseCalendarData(xml: string): string[] {
  return xmlBlocks(xml, "calendar-data").map(decodeXml).filter((t) => t.includes("BEGIN:VCALENDAR"));
}

/** Corps de la requête REPORT : événements qui touchent la période, répétitions dépliées par le serveur. */
export function calendarQuery(from: number, to: number): string {
  const range = `start="${icsDate(from)}" end="${icsDate(to)}"`;
  return `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop><c:calendar-data><c:expand ${range}/></c:calendar-data></d:prop>
  <c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range ${range}/></c:comp-filter></c:comp-filter></c:filter>
</c:calendar-query>`;
}

// ---------- Réseau ----------

type DavInit = { method: string; body?: string; depth?: "0" | "1"; headers?: Record<string, string> };

/** Requête vers iCloud : chaque adresse (et chaque redirection) doit être une adresse publique d'iCloud. */
async function dav(creds: IcloudCredentials, raw: string, init: DavInit): Promise<{ status: number; text: string; url: string }> {
  let url = raw;
  for (let hop = 0; ; hop++) {
    if (!isIcloudUrl(url)) throw new Error("Adresse iCloud inattendue");
    await assertPublicHttps(url);
    const res = await fetch(url, {
      method: init.method,
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: {
        authorization: `Basic ${Buffer.from(`${creds.appleId}:${creds.appPassword}`).toString("base64")}`,
        ...(init.body ? { "content-type": init.method === "PUT" ? "text/calendar; charset=utf-8" : "application/xml; charset=utf-8" } : {}),
        ...(init.depth ? { depth: init.depth } : {}),
        ...init.headers,
      },
      body: init.body,
    });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (location && hop < MAX_REDIRECTS) {
      url = new URL(location, url).toString();
      continue;
    }
    if (res.status === 401 || res.status === 403) throw new IcloudAuthError();
    return { status: res.status, text: await res.text(), url };
  }
}

async function propfind(creds: IcloudCredentials, url: string, depth: "0" | "1", props: string) {
  const body = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>${props}</d:prop></d:propfind>`;
  const res = await dav(creds, url, { method: "PROPFIND", depth, body });
  if (res.status !== 207) throw new Error(`iCloud PROPFIND : ${res.status}`);
  return res;
}

/** Trouve les agendas du compte. Lève IcloudAuthError si les identifiants sont refusés. */
export async function discover(creds: IcloudCredentials): Promise<IcloudCalendar[]> {
  const root = await propfind(creds, ICLOUD_ROOT, "0", "<d:current-user-principal/>");
  const principal = xmlText(xmlBlocks(root.text, "current-user-principal")[0] ?? "", "href");
  if (!principal) throw new Error("iCloud n'a pas donné de compte CalDAV");
  const principalUrl = new URL(principal, root.url).toString();
  const home = await propfind(creds, principalUrl, "0", "<c:calendar-home-set/>");
  const homeHref = xmlText(xmlBlocks(home.text, "calendar-home-set")[0] ?? "", "href");
  if (!homeHref) throw new Error("iCloud n'a pas donné de dossier d'agendas");
  const homeUrl = new URL(homeHref, home.url).toString();
  const list = await propfind(
    creds,
    homeUrl,
    "1",
    "<d:resourcetype/><d:displayname/><c:supported-calendar-component-set/><d:current-user-privilege-set/>",
  );
  return parseCalendars(list.text, list.url);
}

/** Choix par défaut : écrire dans le premier agenda modifiable, lire tous les agendas d'événements. */
export function defaultConfig(calendars: IcloudCalendar[]): IcloudConfig | null {
  const target = calendars.find((c) => c.writable);
  return target ? { calendarUrl: target.url, readUrls: calendars.map((c) => c.url) } : null;
}

const eventUrl = (calendarUrl: string, uid: string) => new URL(`${encodeURIComponent(uid)}.ics`, calendarUrl.endsWith("/") ? calendarUrl : `${calendarUrl}/`).toString();

export function icloudProvider(creds: IcloudCredentials, config: IcloudConfig): CalendarProvider {
  const put = async (uid: string, ics: string, create: boolean) => {
    const res = await dav(creds, eventUrl(config.calendarUrl, uid), { method: "PUT", body: ics, headers: create ? { "if-none-match": "*" } : {} });
    if (res.status !== 201 && res.status !== 204 && res.status !== 200) throw new Error(`iCloud PUT : ${res.status}`);
  };
  return {
    id: "icloud",
    async listBusy(from, to) {
      const urls = config.readUrls.length ? config.readUrls : [config.calendarUrl];
      const texts = await Promise.all(
        urls.map(async (url) => {
          const res = await dav(creds, url, { method: "REPORT", depth: "1", body: calendarQuery(from, to) });
          if (res.status !== 207) throw new Error(`iCloud REPORT : ${res.status}`);
          return parseCalendarData(res.text);
        }),
      );
      return parseBusy(texts.flat(), from, to, "icloud");
    },
    async createEvent(input) {
      const uid = `${randomUUID()}${ELIO_UID}`;
      await put(uid, buildEvent({ ...input, uid }), true);
      return uid;
    },
    async updateEvent(eventId, input) {
      await put(eventId, buildEvent({ ...input, uid: eventId }), false);
    },
    async deleteEvent(eventId) {
      const res = await dav(creds, eventUrl(config.calendarUrl, eventId), { method: "DELETE" });
      if (res.status >= 300 && res.status !== 404 && res.status !== 410) throw new Error(`iCloud DELETE : ${res.status}`);
    },
  };
}
