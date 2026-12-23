// Liens iCal en lecture seule (ELIO-52) : logique pure, sans base ni réseau.
// Un flux = un lien iCal avec un nom (« École », « Moodle », « Gym »…). Son URL est un secret : l'app n'en voit que l'hôte.

import { z } from "zod";
import type { CalendarBusy } from "./calendars/types";
import type { Busy } from "./planner";

/** Nom du flux alimenté par le lien HyperPlanning historique (profiles.hyperplanning_url, onboarding). */
export const SCHOOL_LABEL = "École";
export const MAX_ICAL_FEEDS = 10;
export const MAX_LABEL_LENGTH = 40;

export type IcalFeed = { id: string; label: string; url: string };

/** Ce que l'app voit d'un flux : jamais l'URL complète (elle donne accès à l'agenda), seulement son hôte. */
export type IcalFeedView = { id: string; label: string; host: string; school: boolean };

/** Id du flux recréé depuis profiles.hyperplanning_url quand la table ne le contient pas (migration 021 pas encore passée). */
export const LEGACY_SCHOOL_ID = "school";

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();

/** Un flux « École » (quelle que soit la casse ou l'accent) donne des cours : Elio les traite comme tels. */
export const isSchoolLabel = (label: string) => fold(label) === fold(SCHOOL_LABEL);

/** Deux noms qui ne diffèrent que par la casse ou les accents sont le même nom. */
export const sameLabel = (a: string, b: string) => fold(a) === fold(b);

/**
 * Flux à lire : ceux de la table, plus le lien HyperPlanning du profil s'il n'y est pas (base pas encore migrée,
 * ou table illisible). La colonne reste ainsi la source de secours du flux « École ».
 */
export function mergeFeeds(rows: IcalFeed[], legacyUrl: string | null): IcalFeed[] {
  if (!legacyUrl || rows.some((r) => r.url === legacyUrl)) return rows;
  return [...rows, { id: LEGACY_SCHOOL_ID, label: SCHOOL_LABEL, url: legacyUrl }];
}

/** Hôte d'un lien (« ecole.hyperplanning.fr ») ; jamais le chemin ni les paramètres, qui portent le jeton d'accès. */
export function feedHost(url: string): string {
  try {
    return new URL(url).hostname || "lien iCal";
  } catch {
    return "lien iCal";
  }
}

export function feedView(feed: IcalFeed): IcalFeedView {
  return { id: feed.id, label: feed.label, host: feedHost(feed.url), school: isSchoolLabel(feed.label) };
}

/**
 * Événements d'un flux : chacun garde le nom de son flux (`source`). Ceux du flux « École » sont des cours ;
 * les autres sont des rendez-vous fixes (un cours de gym ne se partage pas avec une tâche « pendant les cours »).
 */
export function tagFeedEvents(feed: Pick<IcalFeed, "label">, busy: Busy[]): CalendarBusy[] {
  const kind: Busy["kind"] = isSchoolLabel(feed.label) ? "school" : "fixed";
  return busy.map((b) => ({ ...b, kind, source: feed.label }));
}

/**
 * Événements de tous les flux, triés. Un même événement (même UID iCal) présent dans deux flux n'apparaît
 * qu'une fois, avec le nom du premier flux.
 */
export function mergeFeedEvents(lists: CalendarBusy[][]): CalendarBusy[] {
  const seen = new Set<string>();
  const out: CalendarBusy[] = [];
  for (const b of lists.flat()) {
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    out.push(b);
  }
  return out.sort((a, b) => a.start - b.start);
}

/** « « École » », « « École » et « Gym » », « « A », « B » et « C » ». */
function labelList(labels: string[]): string {
  const quoted = labels.map((l) => `« ${l} »`);
  return quoted.length > 1 ? `${quoted.slice(0, -1).join(", ")} et ${quoted.at(-1)}` : (quoted[0] ?? "");
}

/** Ce qu'Elio dit quand des flux n'ont pas pu être lus (ELIO-38, étendu à tous les liens iCal). Vide si tout va bien. */
export function feedsUnavailableLine(labels: string[]): string {
  const unique = labels.filter((l, i) => labels.indexOf(l) === i);
  if (!unique.length) return "";
  const what = unique.length > 1 ? `tes agendas ${labelList(unique)}` : `ton agenda ${labelList(unique)}`;
  return `Je n'ai pas pu lire ${what}, je planifie sans pour l'instant.`;
}

/** Refus d'un nouveau flux (nombre, doublon de lien ou de nom), ou null s'il peut être ajouté. */
export function addFeedProblem(existing: IcalFeed[], label: string, url: string): string | null {
  if (existing.length >= MAX_ICAL_FEEDS) return `Tu as déjà ${MAX_ICAL_FEEDS} liens iCal : retires-en un avant d'en ajouter un autre.`;
  const sameUrl = existing.find((f) => f.url === url);
  if (sameUrl) return `Ce lien est déjà ajouté (« ${sameUrl.label} »).`;
  if (existing.some((f) => sameLabel(f.label, label))) return `Tu as déjà un agenda « ${label} ». Choisis un autre nom.`;
  return null;
}

/** Corps de POST /api/calendars/ical. Un lien webcal:// (souvent donné pour s'abonner) devient https://. */
export const NewFeed = z
  .object({
    label: z
      .string("Donne un nom à cet agenda")
      .trim()
      .min(1, "Donne un nom à cet agenda")
      .max(MAX_LABEL_LENGTH, `Le nom est trop long (${MAX_LABEL_LENGTH} caractères max.)`),
    url: z
      .string("Colle le lien iCal")
      .trim()
      .transform((u) => u.replace(/^webcals?:\/\//i, "https://"))
      .pipe(z.url({ protocol: /^https$/, error: "Le lien iCal doit être une adresse https://" }).max(2000, "Le lien iCal est trop long")),
  })
  .strict();
