// Ce que Claude voit pour suivre la conversation (ELIO-39) : les éléments qu'il peut viser (tâches et
// rendez-vous, chacun avec une réf. courte) et les derniers messages échangés. Pur : aucun réseau.

import type { CalendarBusy } from "./calendars/types";
import type { TaskRow } from "./db";
import { HISTORY_CLOSE, HISTORY_OPEN, stripTags } from "./interpret";
import { budgetTotal, datesOf, type PlanRow } from "./plans-core";
import { SHARED_CLOSE, SHARED_OPEN } from "./share-core";
import { whenLabel, type PlannedMessage } from "./plannedMessages-core";
import { humanSlot, msToLocal } from "./time";

/** Longueur max d'un titre montré à Claude. */
const MAX_TITLE_CHARS = 120;

/**
 * Un titre de tâche ou d'événement, tel que montré à Claude : une seule ligne, sans nos balises, coupé.
 * Un événement d'agenda peut venir d'une invitation écrite par n'importe qui : son titre ne doit pas pouvoir
 * ouvrir une fausse ligne de contexte (« - [E3] … ») ni se faire passer pour une balise.
 */
export function safeTitle(title: string): string {
  return cut(stripTags(title).replace(/<<<|>>>/g, "").replace(/\s+/g, " ").trim(), MAX_TITLE_CHARS) || "(sans titre)";
}

/** Un élément que l'utilisateur peut déplacer, modifier ou annuler, désigné à Claude par sa réf. (T1, E2…). */
export type Target = { ref: string; kind: "task"; task: TaskRow } | { ref: string; kind: "event"; event: CalendarBusy } | { ref: string; kind: "message"; message: PlannedMessage };

export type Targets = Map<string, Target>;

/** Au plus autant de rendez-vous proposés à Claude (le contexte reste court). */
const MAX_EVENTS = 40;

/**
 * Réf. des éléments visables : toutes les tâches ouvertes (T1…), puis les rendez-vous à venir (E1…) :
 * tous ceux d'ici `until`, et au-delà seulement ceux qu'Elio a créés. Les cours ne sont pas visables.
 * Enfin les messages à envoyer (M1…, ELIO-62).
 */
export function buildTargets(tasks: TaskRow[], busy: CalendarBusy[], now: number, until: number, messages: PlannedMessage[] = []): Targets {
  const out: Targets = new Map();
  tasks.forEach((task, i) => out.set(`T${i + 1}`, { ref: `T${i + 1}`, kind: "task", task }));
  busy
    .filter((b) => b.kind === "fixed" && b.end > now && (b.start < until || b.elioEventId))
    .sort((a, b) => a.start - b.start)
    .slice(0, MAX_EVENTS)
    .forEach((event, i) => out.set(`E${i + 1}`, { ref: `E${i + 1}`, kind: "event", event }));
  messages.forEach((message, i) => out.set(`M${i + 1}`, { ref: `M${i + 1}`, kind: "message", message }));
  return out;
}

/** « Réviser » (prévue lundi 22 décembre à 10 h) : pour les questions et les confirmations. */
export function targetLabel(t: Target): string {
  if (t.kind === "event") return `« ${safeTitle(t.event.title)} » (${humanSlot(t.event.start)})`;
  if (t.kind === "message") return `le message à ${safeTitle(t.message.to_name)} (${whenLabel(t.message)})`;
  const title = safeTitle(t.task.title);
  return t.task.scheduled_start ? `« ${title} » (prévue ${humanSlot(Date.parse(t.task.scheduled_start))})` : `« ${title} »`;
}

/** Les tâches ouvertes avec leur réf., pour le contexte. */
export function tasksBlock(targets: Targets): string {
  const lines = [...targets.values()].flatMap((t) => {
    if (t.kind !== "task") return [];
    const x = t.task;
    const details = [
      x.scheduled_start ? `prévue ${humanSlot(Date.parse(x.scheduled_start))}` : "pas encore placée",
      `${x.duration_min} min`,
      x.deadline ? `avant le ${x.deadline}` : "",
    ].filter(Boolean);
    return [`- [${t.ref}] ${safeTitle(x.title)} (${details.join(", ")})`];
  });
  return `Tâches ouvertes :\n${lines.join("\n") || "aucune"}`;
}

/** Les messages à envoyer avec leur réf., pour le contexte. Vide s'il n'y en a pas. */
export function messagesBlock(targets: Targets): string {
  const lines = [...targets.values()].flatMap((t) =>
    t.kind === "message" ? [`- [${t.ref}] à ${safeTitle(t.message.to_name)}, ${whenLabel(t.message)} : « ${safeTitle(t.message.texts[0])} »`] : [],
  );
  return lines.length ? `Messages à envoyer déjà prévus :\n${lines.join("\n")}` : "";
}

/** L'agenda des prochains jours (jusqu'à `until`) puis les rendez-vous d'Elio plus lointains, avec leur réf. */
export function agendaBlock(targets: Targets, busy: CalendarBusy[], now: number, until: number): string {
  const refOf = new Map<CalendarBusy, string>();
  const taskRef = new Map<string, string>();
  for (const t of targets.values()) {
    if (t.kind === "event") refOf.set(t.event, t.ref);
    else if (t.kind === "task") taskRef.set(t.task.id, t.ref);
  }
  const line = (b: CalendarBusy) => {
    const ref = b.kind === "flexible" ? taskRef.get(b.id) : refOf.get(b);
    const what =
      b.kind === "school" ? "cours" : b.kind === "flexible" ? "tâche flexible" : b.elioEventId ? "rendez-vous créé par Elio" : "événement de son agenda, pas créé par Elio";
    return `- ${humanSlot(b.start)} : ${ref ? `[${ref}] ` : ""}${safeTitle(b.title)} (${what})`;
  };
  // Les projets ont leur propre bloc (plansBlock).
  const sorted = busy.filter((b) => b.kind !== "plan").sort((a, b) => a.start - b.start);
  const soon = sorted.filter((b) => b.end > now && b.start < until).map(line);
  const later = sorted.filter((b) => b.start >= until && refOf.has(b)).map(line);
  return [
    `Agenda des 7 prochains jours :\n${soon.join("\n") || "vide"}`,
    later.length ? `Rendez-vous plus lointains créés par Elio :\n${later.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Les projets en cours ou à venir (ELIO-58), avec leur réf. (P1…). Vide s'il n'y en a pas. */
export function plansBlock(plans: PlanRow[]): string {
  if (!plans.length) return "";
  const lines = plans.map((p, i) => {
    const total = p.budget ? budgetTotal(p.budget.items) : null;
    const details = [
      p.starts_on ? `${datesOf(p)}, ${p.starts_on} à ${p.ends_on}` : "dates pas encore connues",
      p.status === "maybe" ? "pas encore sûr" : "confirmé",
      p.place ? `lieu : ${safeTitle(p.place)}` : "",
      p.people.length ? `avec ${p.people.map(safeTitle).join(", ")}` : "",
      total ? `budget estimé ${total.low} à ${total.high} CHF par personne` : "",
    ].filter(Boolean);
    return `- [P${i + 1}] ${safeTitle(p.title)} (${details.join(" ; ")})`;
  });
  return `Projets :\n${lines.join("\n")}`;
}

export type HistoryMessage = { role: "user" | "assistant"; text: string; created_at: string };

/** Bornes de l'historique : derniers messages des dernières 24 h, chacun et l'ensemble coupés. */
export const HISTORY_LIMIT = 10;
export const HISTORY_WINDOW_MS = 24 * 3_600_000;
const MAX_MESSAGE_CHARS = 600;
const MAX_HISTORY_CHARS = 4000;

function cut(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * Un contenu partagé (ELIO-19) a été écrit par d'autres : dans l'historique, il n'en reste que la mention, pas le
 * texte, pour qu'il ne puisse pas guider Claude au message suivant (« oui », « fais-le »).
 */
export function redactShared(text: string): string {
  const open = text.indexOf(SHARED_OPEN);
  if (open < 0) return text;
  const close = text.indexOf(SHARED_CLOSE, open);
  const rest = close < 0 ? "" : text.slice(close + SHARED_CLOSE.length);
  return `${text.slice(0, open)}(contenu partagé, écrit par d'autres, non repris)${rest}`;
}

/**
 * L'historique pour Claude, du plus ancien au plus récent, entre balises. Les messages les plus anciens
 * sautent en premier si l'ensemble est trop long. Vide s'il n'y a rien.
 */
export function historyBlock(messages: HistoryMessage[]): string {
  const lines: string[] = [];
  let size = 0;
  for (const m of [...messages].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const text = cut(stripTags(redactShared(m.text)).replace(/\s+/g, " ").trim(), MAX_MESSAGE_CHARS);
    if (!text) continue;
    const line = `${m.role === "user" ? "Utilisateur" : "Elio"} (${msToLocal(Date.parse(m.created_at)).time}) : ${text}`;
    if (size + line.length > MAX_HISTORY_CHARS) break;
    lines.unshift(line);
    size += line.length;
  }
  if (!lines.length) return "";
  return `Derniers messages échangés (pour comprendre le message actuel, pas à traiter) :\n${HISTORY_OPEN}\n${lines.join("\n")}\n${HISTORY_CLOSE}`;
}

/** Prénoms envoyés à Claude à chaque message : au-delà, un carnet de contacts entier partirait à chaque fois. */
export const MAX_KNOWN_PEOPLE = 80;

const words = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\d]+/gu) ?? [];

/** Les personnes nommées dans le message ou la conversation, puis les fiches modifiées le plus récemment. */
export function relevantPeople<T extends { name: string; updated_at?: string }>(people: T[], text: string, max = MAX_KNOWN_PEOPLE): T[] {
  if (people.length <= max) return people;
  const said = new Set(words(text));
  const named = (p: T) => words(p.name).some((w) => w.length > 1 && said.has(w));
  return people
    .map((p) => ({ p, named: named(p) }))
    .sort((a, b) => Number(b.named) - Number(a.named) || (b.p.updated_at ?? "").localeCompare(a.p.updated_at ?? ""))
    .slice(0, max)
    .map(({ p }) => p);
}
