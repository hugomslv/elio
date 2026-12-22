// Logique pure de la mesure d'audience : pages suivies, provenance, nettoyage des événements, minuteries.
// Le branchement à PostHog est dans lib/analytics.ts.

import { EXPERIMENT_KEY, type ScrollMark, type SectionId } from "./analytics-events";
import type { Landing } from "./landing-types";

/** Seules pages mesurées. /confidentialite et /aide, ouvertes depuis l'app, /merci, /compte, /login et tout le reste ne chargent jamais PostHog. */
const TRACKED_PATHS = new Set(["/", "/prix", "/mentions-legales", "/cgv"]);
export const isTrackedPath = (pathname: string) => TRACKED_PATHS.has(pathname);

// ---------- Consentement ----------

export type Choice = "accepte" | "refuse";
export const CONSENT_KEY = "elio_consentement";
/** On redemande après six mois. */
export const CONSENT_MAX_AGE_MS = 182 * 86_400_000;

export const serializeChoice = (choice: Choice, now: number) => JSON.stringify({ choix: choice, date: now });

/** Choix enregistré, ou null s'il est absent, illisible ou trop vieux. */
export function parseChoice(raw: string | null, now: number): Choice | null {
  if (!raw) return null;
  try {
    const { choix, date } = JSON.parse(raw) as { choix?: unknown; date?: unknown };
    if (choix !== "accepte" && choix !== "refuse") return null;
    return typeof date === "number" && now - date < CONSENT_MAX_AGE_MS ? choix : null;
  } catch {
    return null;
  }
}

// ---------- Provenance ----------

export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
export type UtmKey = (typeof UTM_KEYS)[number];
export type Attribution = { source: string } & Partial<Record<UtmKey, string>>;

const EMAIL = /[^\s@"'<>=&?/:]+(?:@|%40)[^\s@"'<>=&?/:]+\.[a-z]{2,}/gi;

/**
 * D'où vient la visite. Le lien de bio TikTok n'a souvent ni UTM ni référent :
 * on reconnaît aussi son navigateur intégré et la présence (jamais la valeur) de ttclid.
 */
export function readAttribution(url: string, referrer: string, userAgent: string): Attribution {
  const { searchParams, hostname } = new URL(url);
  const utm: Partial<Record<UtmKey, string>> = {};
  for (const key of UTM_KEYS) {
    const value = searchParams.get(key)?.trim().slice(0, 100);
    if (value && !value.includes("@")) utm[key] = value;
  }
  let from = "";
  try {
    from = new URL(referrer).hostname.replace(/^www\./, "");
  } catch {
    // pas de référent
  }
  if (from === hostname.replace(/^www\./, "")) from = "";
  const tiktok = searchParams.has("ttclid") || /(^|\.)tiktok\.com$/.test(from) || /tiktok|musical_ly|bytedancewebview/i.test(userAgent);
  return { source: utm.utm_source?.toLowerCase() ?? (tiktok ? "tiktok" : from || "direct"), ...utm };
}

// ---------- Nettoyage avant envoi ----------

/** Garde l'adresse et les UTM, enlève les autres paramètres et l'ancre. */
export function cleanUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const keep = new URLSearchParams();
    for (const key of UTM_KEYS) {
      const value = url.searchParams.get(key);
      if (value && !value.includes("@")) keep.set(key, value.slice(0, 100));
    }
    const query = keep.toString();
    return `${url.origin === "null" ? `${url.protocol}//${url.host}` : url.origin}${url.pathname}${query ? `?${query}` : ""}`.replace(EMAIL, "[e-mail]");
  } catch {
    return raw.replace(EMAIL, "[e-mail]");
  }
}

/**
 * Adresse à garder dans la barre du navigateur avant de mesurer : les enregistrements copient les liens de la page
 * en adresses complètes, tout ce qui reste ici partirait donc chez PostHog. On garde les UTM, ?v= et une ancre simple.
 */
export function safeLocation(raw: string): string {
  const url = new URL(raw);
  const clean = new URL(cleanUrl(raw));
  const forced = url.searchParams.get("v");
  if (forced === "a" || forced === "b") clean.searchParams.set("v", forced);
  return `${clean.pathname}${clean.search}${/^#[\w-]+$/.test(url.hash) ? url.hash : ""}`;
}

const cleanText = (s: string) => (/^https?:\/\/\S+$/.test(s) ? cleanUrl(s) : s.replace(EMAIL, "[e-mail]"));

/** Identifiants de clic publicitaire : ils désignent une personne chez la régie, on ne les garde pas. */
const CLICK_ID = /(^|_)(gclid|gclsrc|dclid|gbraid|wbraid|fbclid|msclkid|twclid|li_fat_id|igshid|ttclid|rdt_cid|epik|qclid|sccid|irclid|_kx)$/;

/** Nettoie toutes les chaînes, y compris les clés (les cartes de chaleur sont rangées par adresse). */
export function scrub(value: unknown): unknown {
  if (typeof value === "string") return cleanText(value);
  if (Array.isArray(value)) return value.map(scrub);
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !CLICK_ID.test(k))
        .map(([k, v]) => [cleanText(k), scrub(v)]),
    );
  }
  return value;
}

/** Événements automatiques de PostHog permis seulement après « Accepter ». */
const CONSENT_ONLY = new Set(["$autocapture", "$$heatmap", "$rageclick", "$dead_click", "$copy_autocapture", "$snapshot"]);

export type EventState = { pathname: string; choice: Choice | null; landing: Landing | null; attribution: Attribution | null };
type Outgoing = { event: string; properties: Record<string, unknown>; $set?: unknown; $set_once?: unknown };

/** Dernière barrière avant l'envoi : null = ne pas envoyer. */
export function prepareEvent<T extends Outgoing>(e: T, s: EventState): T | null {
  if (!isTrackedPath(s.pathname) || s.landing?.preview) return null;
  if (s.choice === "refuse") return null; // un refus coupe tout, y compris le comptage sans cookie
  if (CONSENT_ONLY.has(e.event) && s.choice !== "accepte") return null;
  if (e.event === "$snapshot") return e; // enregistrement : champs masqués, adresse nettoyée par safeLocation
  const own: Record<string, unknown> = { ...s.attribution, consentement: s.choice ?? "sans_reponse" };
  if (s.landing) own.variante = s.landing.variant;
  if (s.landing?.experiment) own[`$feature/${EXPERIMENT_KEY}`] = s.landing.variant;
  const out = { ...e, properties: { ...(scrub(e.properties) as Record<string, unknown>), ...own } };
  if (e.$set) out.$set = scrub(e.$set);
  if (e.$set_once) out.$set_once = scrub(e.$set_once);
  return out;
}

// ---------- Défilement et temps par section ----------

const MARKS: ScrollMark[] = [25, 50, 75, 100];

/** Paliers franchis et pas encore envoyés. `sent` est complété. */
export function newScrollMarks(scrollY: number, viewport: number, pageHeight: number, sent: Set<ScrollMark>): ScrollMark[] {
  const percent = pageHeight > 0 ? ((scrollY + viewport) / pageHeight) * 100 : 0;
  // 1 point de marge : la position de défilement est arrondie par le navigateur.
  const reached = MARKS.filter((m) => percent >= m - 1 && !sent.has(m));
  for (const m of reached) sent.add(m);
  return reached;
}

/** Une section est vue si la moitié est à l'écran, ou si elle remplit la moitié de l'écran. */
export const isSectionVisible = (visiblePx: number, sectionPx: number, viewportPx: number) =>
  visiblePx > 0 && visiblePx >= Math.min(sectionPx, viewportPx) / 2;

/** Temps passé sur chaque section, onglet au premier plan seulement. */
export class SectionTimer {
  private shown = new Map<SectionId, number>();
  private total = new Map<SectionId, number>();
  private seen = new Set<SectionId>();

  /** Renvoie true la première fois que la section est vue. */
  update(id: SectionId, visible: boolean, now: number): boolean {
    if (!visible) {
      this.stop(id, now);
      return false;
    }
    if (!this.shown.has(id)) this.shown.set(id, now);
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    return true;
  }

  /** Secondes par section depuis le dernier appel. `pause` : onglet caché, les minuteries s'arrêtent. */
  flush(now: number, pause: boolean): { section: SectionId; secondes: number }[] {
    const running = [...this.shown.keys()];
    for (const id of running) this.stop(id, now);
    if (!pause) for (const id of running) this.shown.set(id, now);
    const out = [...this.total].map(([section, ms]) => ({ section, secondes: Math.round(ms / 100) / 10 })).filter((t) => t.secondes >= 0.5);
    for (const t of out) this.total.delete(t.section);
    return out;
  }

  private stop(id: SectionId, now: number) {
    const since = this.shown.get(id);
    if (since === undefined) return;
    this.shown.delete(id);
    this.total.set(id, (this.total.get(id) ?? 0) + now - since);
  }
}
