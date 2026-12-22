// Mémoire d'Elio en markdown, façon Obsidian : un dossier de fichiers qu'une IA (ou un humain) peut lire tel quel.
// Front matter YAML en tête de chaque fichier, liens [[Dossier/Nom|Nom]] entre les fichiers.
// Logique pure : les données arrivent déjà chargées (memoryStore.ts), tout est testé dans tests/memory.test.ts.
// On n'écrit jamais le corps d'un mail : seulement le résumé fait par Elio.

import type { Person } from "./db";
import { firstName, normalize, noteTitle, type LinkRow } from "./links";
import { senderName } from "./mail-core";
import { upcomingParcels, type MailDbRow, type ParcelDbRow } from "./mail-views";
import type { NoteRow } from "./notes";
import { CARRIER_NAMES, parcelLabel, trackingUrl, type ParcelStatus } from "./parcels-core";
import type { Busy } from "./planner";
import { addDays, localToMs, msToLocal, todayLocal } from "./time";

// ---------- Données d'entrée ----------

export type MemoryTask = {
  id: string;
  title: string;
  status: "todo" | "done" | "dropped";
  duration_min: number;
  deadline: string | null;
  priority: number;
  scheduled_start: string | null;
  scheduled_end: string | null;
  /** Rappel à heure fixe (migration 012) ; absent sur une base pas encore migrée. */
  remind_at?: string | null;
  done_at?: string | null;
};

export type MemoryEvent = Pick<Busy, "title" | "kind" | "start" | "end">;
export type MemoryMail = MailDbRow & { important: boolean };

export type MemorySource = {
  now: number;
  /** Fuseau de l'utilisateur (IANA). */
  tz: string;
  firstName: string | null;
  tasks: MemoryTask[];
  /** Rendez-vous et cours (Google Agenda, HyperPlanning) ; les tâches placées par Elio sont dans `tasks`. */
  events: MemoryEvent[];
  /** Message à afficher si l'agenda n'a pas pu être lu (Google injoignable…). */
  agendaError: string | null;
  people: Person[];
  notes: NoteRow[];
  links: LinkRow[];
  parcels: ParcelDbRow[];
  mails: MemoryMail[];
  /** false : Gmail n'est pas en service, ni Colis.md ni Courrier.md. */
  mail?: boolean;
};

export type MemoryFile = { path: string; content: string };

/** Jours couverts par les fichiers Agenda/ : la semaine passée et le mois à venir. */
export const AGENDA_PAST_DAYS = 7;
export const AGENDA_NEXT_DAYS = 30;
/** Rappels d'anniversaire dans Aujourd'hui.md : jusqu'à 14 jours avant, comme la routine du matin. */
const BIRTHDAY_SOON_DAYS = 14;

// ---------- Noms de fichiers et liens ----------

const NAME_MAX = 80;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * Nom de fichier sûr partout (macOS, Windows, Linux, Obsidian, zip) : sans / \ : * ? " < > | # ^ [ ] ni caractère
 * de contrôle, sans point ni espace aux bords, 80 caractères au plus, jamais vide ni réservé par Windows.
 */
export function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  const cut = [...cleaned].slice(0, NAME_MAX).join("").replace(/[\s.]+$/, "");
  if (!cut) return "Sans titre";
  return WINDOWS_RESERVED.test(cut) ? `${cut}-` : cut;
}

/**
 * Un nom de fichier par élément, sans doublon même en ignorant casse et accents (macOS et Windows ne
 * distinguent pas « Léa » de « lea ») : le deuxième « Léa » devient « Léa (2) ».
 */
export function uniqueFileNames(items: { id: string; name: string }[]): Map<string, string> {
  const taken = new Set<string>();
  const out = new Map<string, string>();
  for (const item of items) {
    const base = safeFileName(item.name);
    let name = base;
    for (let i = 2; taken.has(normalize(name)); i++) name = `${base} (${i})`;
    taken.add(normalize(name));
    out.set(item.id, name);
  }
  return out;
}

/** [[Dossier/Nom|Libellé]] : chemin complet (sans .md) pour qu'aucun lien ne soit ambigu. */
export function wikiLink(path: string, label?: string): string {
  const target = path.replace(/\.md$/, "");
  const alias = label?.replace(/[[\]|\n]/g, " ").trim();
  return alias && alias !== target ? `[[${target}|${alias}]]` : `[[${target}]]`;
}

/** Une valeur sur une seule ligne (élément de liste markdown). */
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

type Yaml = string | number | boolean | null | string[];

/**
 * Front matter YAML. Les chaînes sont écrites en JSON (un sous-ensemble valide du YAML entre guillemets) :
 * deux-points, guillemets, # ou retours à la ligne venant de l'utilisateur ne cassent jamais l'en-tête.
 */
export function frontMatter(fields: Record<string, Yaml | undefined>): string {
  const lines = Object.entries(fields)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.map((x) => JSON.stringify(x)).join(", ")}]` : JSON.stringify(v)}`);
  return `---\n${lines.join("\n")}\n---\n`;
}

/** Chemins des fiches et des notes, calculés une fois pour que tous les liens pointent au même endroit. */
export type MemoryPaths = { person: Map<string, string>; note: Map<string, string> };

export function memoryPaths(people: Pick<Person, "id" | "name">[], notes: Pick<NoteRow, "id" | "title" | "text">[]): MemoryPaths {
  const prefix = (folder: string, names: Map<string, string>) => new Map([...names].map(([id, n]) => [id, `${folder}/${n}.md`]));
  return {
    person: prefix("Personnes", uniqueFileNames(people.map((p) => ({ id: p.id, name: p.name })))),
    note: prefix("Notes", uniqueFileNames(notes.map((n) => ({ id: n.id, name: noteTitle(n) })))),
  };
}

// ---------- Dates ----------

const dateFmt = (tz: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-CH", { timeZone: tz, ...opts });

/** « lundi 21 décembre 2026 ». */
export function longDate(date: string, tz: string): string {
  const d = new Date(localToMs(date, "12:00", tz));
  return `${dateFmt(tz, { weekday: "long" }).format(d)} ${dateFmt(tz, { day: "numeric", month: "long", year: "numeric" }).format(d)}`;
}

/** « 21.12 » */
const shortDate = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const dayPath = (date: string) => `Agenda/${date}.md`;

/** Toutes les dates de `from` à `to` incluses. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Jours entre deux dates « AAAA-MM-JJ » (to - from). */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * Prochain anniversaire à partir d'aujourd'hui (inclus), « AAAA-MM-JJ », et l'âge fêté si l'année de naissance est connue.
 * Accepte « AAAA-MM-JJ » et « MM-JJ » ; un 29 février est fêté le 28 les années non bissextiles.
 */
export function nextBirthday(birthday: string | null, today: string): { date: string; age: number | null } | null {
  const m = birthday?.trim().match(/^(?:(\d{4})-)?(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [, year, mm, dd] = m;
  if (Number(mm) < 1 || Number(mm) > 12 || Number(dd) < 1 || Number(dd) > 31) return null;
  const on = (y: number) => {
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    return `${y}-${mm}-${mm === "02" && dd === "29" && !leap ? "28" : dd}`;
  };
  let y = Number(today.slice(0, 4));
  if (on(y) < today) y++;
  return { date: on(y), age: year ? y - Number(year) : null };
}

// ---------- Ce qui se passe un jour donné ----------

type DayContext = {
  src: MemorySource;
  paths: MemoryPaths;
  today: string;
};

const time = (ms: number, tz: string) => msToLocal(ms, tz).time;
const localDate = (iso: string, tz: string) => msToLocal(Date.parse(iso), tz).date;

const personLink = (ctx: DayContext, p: Pick<Person, "id" | "name">) => {
  const path = ctx.paths.person.get(p.id);
  return path ? wikiLink(path, p.name) : p.name;
};

function taskLine(t: MemoryTask, tz: string): string {
  const box = t.status === "done" ? "[x]" : "[ ]";
  const when = t.scheduled_start
    ? `${time(Date.parse(t.scheduled_start), tz)}${t.scheduled_end ? `–${time(Date.parse(t.scheduled_end), tz)}` : ""} `
    : "";
  const extra = [t.deadline ? `échéance ${shortDate(t.deadline)}` : null, t.priority >= 3 ? "urgent" : t.priority === 2 ? "important" : null]
    .filter(Boolean)
    .join(", ");
  return `- ${box} ${when}${oneLine(t.title)}${extra ? ` (${extra})` : ""}`;
}

function eventLine(e: MemoryEvent, tz: string): string {
  return `- ${time(e.start, tz)}–${time(e.end, tz)} ${oneLine(e.title)}${e.kind === "school" ? " (cours)" : ""}`;
}

const STATUS: Record<ParcelStatus, string> = {
  ordered: "commandé",
  shipped: "expédié",
  out_for_delivery: "en cours de livraison",
  delivered: "livré",
};

const parcelLine = (p: ParcelDbRow) => `- ${oneLine(parcelLabel(p))} — ${STATUS[p.status]}`;

function birthdayLine(ctx: DayContext, p: Person, age: number | null): string {
  return `- ${personLink(ctx, p)}${age ? ` (${age} ans)` : ""}`;
}

/** Les sections d'un jour, sans titre ; vide s'il ne s'y passe rien. */
function daySections(ctx: DayContext, date: string): string[] {
  const { src } = ctx;
  const tz = src.tz;
  const start = localToMs(date, "00:00", tz);
  const end = localToMs(addDays(date, 1), "00:00", tz);
  const sections: string[] = [];
  const add = (title: string, lines: string[]) => {
    if (lines.length) sections.push(`## ${title}\n\n${lines.join("\n")}`);
  };

  const events = src.events.filter((e) => e.kind !== "flexible" && e.start < end && e.end > start).sort((a, b) => a.start - b.start);
  add("Rendez-vous et cours", events.map((e) => eventLine(e, tz)));

  const scheduled = src.tasks
    .filter((t) => t.status !== "dropped" && t.scheduled_start && localDate(t.scheduled_start, tz) === date)
    .sort((a, b) => a.scheduled_start!.localeCompare(b.scheduled_start!));
  add("Tâches", scheduled.map((t) => taskLine(t, tz)));

  const due = src.tasks.filter((t) => t.status === "todo" && t.deadline === date && !scheduled.includes(t));
  add("Échéances", due.map((t) => taskLine(t, tz)));

  const reminders = src.tasks
    .filter((t) => t.status === "todo" && t.remind_at && localDate(t.remind_at, tz) === date)
    .sort((a, b) => a.remind_at!.localeCompare(b.remind_at!));
  add("Rappels", reminders.map((t) => `- ${time(Date.parse(t.remind_at!), tz)} ${oneLine(t.title)}`));

  const birthdays = src.people.flatMap((p) => {
    const next = nextBirthday(p.birthday, date);
    return next?.date === date ? [birthdayLine(ctx, p, next.age)] : [];
  });
  add("Anniversaires", birthdays);

  const parcels = upcomingParcels(src.parcels, ctx.today).filter((p) => p.expected_date === date);
  add("Colis attendus", parcels.map(parcelLine));

  return sections;
}

function dayFile(ctx: DayContext, date: string, sections: string[]): MemoryFile {
  const title = capitalize(longDate(date, ctx.src.tz));
  const body = sections.length ? sections.join("\n\n") : "Rien de prévu.";
  return {
    path: dayPath(date),
    content: `${frontMatter({ type: "agenda", date, jour: title })}\n# ${title}\n\n${body}\n`,
  };
}

/**
 * Les fichiers Agenda/AAAA-MM-JJ.md de `from` à `to`. Un jour sans rien n'a pas de fichier,
 * sauf aujourd'hui (pour que [[Agenda/<aujourd'hui>]] ne soit jamais un lien cassé).
 */
export function agendaFiles(src: MemorySource, from: string, to: string, paths = memoryPaths(src.people, src.notes)): MemoryFile[] {
  const ctx: DayContext = { src, paths, today: todayLocal(src.now, src.tz) };
  return dateRange(from, to).flatMap((date) => {
    const sections = daySections(ctx, date);
    return sections.length || date === ctx.today ? [dayFile(ctx, date, sections)] : [];
  });
}

/** Agenda d'une période en un seul texte (outil « agenda » du serveur MCP). */
export function agendaText(src: MemorySource, from: string, to: string): string {
  const days = agendaFiles(src, from, to).map((f) => f.content.replace(/^---\n[\s\S]*?\n---\n\n/, "").replace(/^# /, "## ").replace(/\n## /g, "\n### "));
  const warning = src.agendaError ? `> ${src.agendaError}\n\n` : "";
  if (!days.length) return `${warning}Rien de prévu du ${shortDate(from)} au ${shortDate(to)}.`;
  return warning + days.join("\n");
}

// ---------- Fichiers ----------

function todayFile(ctx: DayContext): MemoryFile {
  const { src, today } = ctx;
  const tz = src.tz;
  const title = capitalize(longDate(today, tz));
  const parts: string[] = [];
  const add = (heading: string, lines: string[], empty?: string) => {
    if (lines.length || empty) parts.push(`## ${heading}\n\n${lines.length ? lines.join("\n") : empty}`);
  };
  const start = localToMs(today, "00:00", tz);
  const end = localToMs(addDays(today, 1), "00:00", tz);

  const todo = src.tasks
    .filter((t) => t.status !== "dropped" && t.scheduled_start && localDate(t.scheduled_start, tz) === today)
    .sort((a, b) => a.scheduled_start!.localeCompare(b.scheduled_start!));
  add("To-do", todo.map((t) => taskLine(t, tz)), "Rien de prévu aujourd'hui.");

  const events = src.events.filter((e) => e.kind !== "flexible" && e.start < end && e.end > start).sort((a, b) => a.start - b.start);
  add("Rendez-vous et cours", events.map((e) => eventLine(e, tz)));
  if (src.agendaError) parts.push(`> ${src.agendaError}`);

  const late = src.tasks.filter((t) => t.status === "todo" && t.scheduled_start && localDate(t.scheduled_start, tz) < today);
  add("En retard", late.map((t) => taskLine(t, tz)));

  const unscheduled = src.tasks
    .filter((t) => t.status === "todo" && !t.scheduled_start)
    .sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
  add("À planifier", unscheduled.map((t) => taskLine(t, tz)));

  add("Rappels", reminderLines(ctx, BIRTHDAY_SOON_DAYS, 1));

  const parcels = upcomingParcels(src.parcels, today).filter(
    (p) => p.expected_date === today || p.status === "out_for_delivery" || p.status === "delivered",
  );
  add("Colis du jour", parcels.map(parcelLine));

  const since = addDays(today, -1);
  const important = src.mails.filter((m) => m.important && m.received_at && localDate(m.received_at, tz) >= since);
  add("Courrier", important.map((m) => mailLine(m, tz)));

  parts.push(`Voir aussi : ${[wikiLink(dayPath(today), "agenda du jour"), wikiLink("Rappels"), ...(src.mail === false ? [] : [wikiLink("Colis"), wikiLink("Courrier")])].join(" · ")}`);
  return {
    path: "Aujourd'hui.md",
    content: `${frontMatter({ type: "aujourdhui", date: today, genere_le: new Date(src.now).toISOString() })}\n# Aujourd'hui, ${title.toLowerCase()}\n\n${parts.join("\n\n")}\n`,
  };
}

/**
 * Rappels des `days` prochains jours : anniversaires, rappels de tâches, échéances (et celles déjà passées).
 * `taskDays` limite les rappels et échéances de tâches (1 = aujourd'hui seulement).
 */
function reminderLines(ctx: DayContext, days: number, taskDays: number): string[] {
  const { src, today } = ctx;
  const tz = src.tz;
  const last = addDays(today, days);
  const lastTask = addDays(today, taskDays - 1);
  const items: { key: string; line: string }[] = [];

  for (const p of src.people) {
    const next = nextBirthday(p.birthday, today);
    if (!next || next.date > last) continue;
    const inDays = daysBetween(today, next.date);
    const when = inDays === 0 ? "aujourd'hui" : inDays === 1 ? "demain" : `dans ${inDays} jours`;
    items.push({
      key: `${next.date} 00:00`,
      line: `- ${shortDate(next.date)} · anniversaire de ${personLink(ctx, p)}${next.age ? ` (${next.age} ans)` : ""}, ${when}`,
    });
  }
  for (const t of src.tasks) {
    if (t.status !== "todo") continue;
    if (t.remind_at) {
      const { date, time: at } = msToLocal(Date.parse(t.remind_at), tz);
      if (date >= today && date <= lastTask) items.push({ key: `${date} ${at}`, line: `- ${shortDate(date)} ${at} · rappel : ${oneLine(t.title)}` });
    }
    if (t.deadline && t.deadline <= lastTask) {
      const late = t.deadline < today ? " (dépassée)" : "";
      items.push({ key: `${t.deadline} 23:59`, line: `- ${shortDate(t.deadline)} · échéance : ${oneLine(t.title)}${late}` });
    }
  }
  return items.sort((a, b) => a.key.localeCompare(b.key)).map((i) => i.line);
}

function remindersFile(ctx: DayContext): MemoryFile {
  const { src, today } = ctx;
  const upcoming = reminderLines(ctx, 60, 60);
  const birthdays = src.people
    .flatMap((p) => {
      const next = nextBirthday(p.birthday, today);
      return next ? [{ p, next }] : [];
    })
    .sort((a, b) => a.next.date.localeCompare(b.next.date))
    .map(({ p, next }) => `- ${shortDate(next.date)} · ${personLink(ctx, p)}${next.age ? ` (${next.age} ans)` : ""}`);
  const body = [
    `## Les 60 prochains jours\n\n${upcoming.join("\n") || "Aucun rappel."}`,
    `## Tous les anniversaires\n\n${birthdays.join("\n") || "Aucun anniversaire connu."}`,
    "Elio rappelle chaque anniversaire 14 jours avant (goûts et idées cadeaux) et le jour même, dans la to-do du matin. " +
      (ctx.src.mail === false ? "" : `Les colis ont leur propre fichier : ${wikiLink("Colis")}.`),
  ];
  return { path: "Rappels.md", content: `${frontMatter({ type: "rappels", date: today })}\n# Rappels\n\n${body.join("\n\n")}\n` };
}

function parcelsFile(ctx: DayContext): MemoryFile {
  const list = upcomingParcels(ctx.src.parcels, ctx.today);
  const blocks = list.map((p) => {
    const url = trackingUrl(p.carrier, p.tracking_number);
    const lines = [
      `- Statut : ${STATUS[p.status]}`,
      p.expected_date ? `- Livraison prévue : ${longDate(p.expected_date, ctx.src.tz)} (${wikiLink(dayPath(p.expected_date), shortDate(p.expected_date))})` : "- Livraison prévue : date inconnue",
      p.merchant ? `- Marchand : ${oneLine(p.merchant)}` : null,
      p.description ? `- Contenu : ${oneLine(p.description)}` : null,
      p.carrier ? `- Transporteur : ${CARRIER_NAMES[p.carrier]}` : null,
      p.tracking_number ? `- Suivi : ${url ? `[${p.tracking_number}](${url})` : p.tracking_number}` : null,
      p.order_ref ? `- Commande : ${oneLine(p.order_ref)}` : null,
    ].filter(Boolean);
    return `## ${oneLine(parcelLabel(p))}\n\n${lines.join("\n")}`;
  });
  const body = blocks.length ? blocks.join("\n\n") : "Aucun colis attendu.";
  return {
    path: "Colis.md",
    content: `${frontMatter({ type: "colis", date: ctx.today, nombre: list.length })}\n# Colis à venir\n\n${body}\n`,
  };
}

function mailLine(m: MemoryMail, tz: string): string {
  const when = m.received_at ? `${shortDate(localDate(m.received_at, tz))} · ` : "";
  return `- ${when}${oneLine(senderName(m.from_addr ?? ""))} — « ${oneLine(m.subject ?? "(sans objet)")} » : ${oneLine(m.summary ?? "")}`;
}

function mailFile(ctx: DayContext): MemoryFile {
  const tz = ctx.src.tz;
  const withSummary = ctx.src.mails.filter((m) => m.summary?.trim()).sort((a, b) => (b.received_at ?? "").localeCompare(a.received_at ?? ""));
  const important = withSummary.filter((m) => m.important).map((m) => mailLine(m, tz));
  const others = withSummary.filter((m) => !m.important).map((m) => mailLine(m, tz));
  const body = [
    `## Importants\n\n${important.join("\n") || "Aucun."}`,
    `## Autres\n\n${others.join("\n") || "Aucun."}`,
    "Résumés écrits par Elio à partir de Gmail. Le texte des mails n'est jamais recopié ici.",
  ];
  return { path: "Courrier.md", content: `${frontMatter({ type: "courrier", date: ctx.today })}\n# Courrier\n\n${body.join("\n\n")}\n` };
}

const list = (title: string, items: string[]) => (items.length ? [`## ${title}\n\n${items.map((i) => `- ${oneLine(i)}`).join("\n")}`] : []);

function personFile(ctx: DayContext, p: Person, path: string, noteIds: string[]): MemoryFile {
  const { src, paths, today } = ctx;
  const next = nextBirthday(p.birthday, today);
  const byName = new Map(src.people.map((o) => [normalize(o.name), o]));
  const byFirst = new Map<string, Person[]>();
  for (const o of src.people) byFirst.set(normalize(firstName(o.name)), [...(byFirst.get(normalize(firstName(o.name))) ?? []), o]);
  const relation = (name: string) => {
    const other = byName.get(normalize(name)) ?? (byFirst.get(normalize(name))?.length === 1 ? byFirst.get(normalize(name))![0] : undefined);
    return other ? personLink(ctx, other) : oneLine(name);
  };
  const notes = noteIds.flatMap((id) => {
    const n = src.notes.find((x) => x.id === id);
    const notePath = paths.note.get(id);
    return n && notePath ? [{ n, line: `- ${wikiLink(notePath, noteTitle(n))}` }] : [];
  });
  notes.sort((a, b) => b.n.updated_at.localeCompare(a.n.updated_at));

  const header = [
    p.relation_to_me ? `Pour moi : ${oneLine(p.relation_to_me)}` : null,
    p.grp ? `Groupe : ${oneLine(p.grp)}` : null,
    next ? `Anniversaire : ${shortDate(next.date)}${next.age ? ` (${next.age} ans le ${shortDate(next.date)}.${next.date.slice(0, 4)})` : ""}` : null,
  ].filter(Boolean);
  const sections = [
    ...(header.length ? [header.join(" · ")] : []),
    ...list("À savoir", p.facts),
    ...list("Aime", p.interests),
    ...list("Idées cadeaux", p.gift_ideas),
    ...(p.relations.length ? [`## Relations\n\n${p.relations.map((r) => `- ${oneLine(r.type)} ${relation(r.name)}`).join("\n")}`] : []),
    ...(notes.length ? [`## Notes qui en parlent\n\n${notes.map((x) => x.line).join("\n")}`] : []),
  ];
  const fm = frontMatter({
    type: "personne",
    nom: p.name,
    pour_moi: p.relation_to_me || undefined,
    groupe: p.grp,
    anniversaire: p.birthday,
    prochain_anniversaire: next?.date ?? null,
    tags: ["personne", ...(p.grp ? [normalize(p.grp)] : [])],
  });
  return { path, content: `${fm}\n# ${oneLine(p.name)}\n\n${sections.join("\n\n") || "Rien de noté pour l'instant."}\n` };
}

function noteFile(ctx: DayContext, n: NoteRow, path: string, outgoing: string[], incoming: string[]): MemoryFile {
  const fm = frontMatter({
    type: "note",
    titre: noteTitle(n),
    tags: n.tags,
    cree_le: n.created_at,
    modifie_le: n.updated_at,
  });
  const body = n.text.trim() ? n.text.trim() : "_Note vide, créée par un lien._";
  const links = [
    ...(outgoing.length ? [`## Liens\n\n${outgoing.join("\n")}`] : []),
    ...(incoming.length ? [`## Rétroliens\n\n${incoming.join("\n")}`] : []),
  ];
  return { path, content: `${fm}\n${body}\n${links.length ? `\n---\n\n${links.join("\n\n")}\n` : ""}` };
}

function indexFile(ctx: DayContext, files: MemoryFile[]): MemoryFile {
  const { src, today } = ctx;
  const count = (folder: string) => files.filter((f) => f.path.startsWith(`${folder}/`)).length;
  const lines = [
    `Mémoire d'Elio${src.firstName ? ` de ${oneLine(src.firstName)}` : ""}, générée le ${shortDate(today)}.${today.slice(0, 4)} à ${time(src.now, src.tz)} (${src.tz}).`,
    "Lecture seule : pour changer quelque chose, parle à Elio dans l'app.",
    "## Fichiers",
    [
      `- ${wikiLink("Aujourd'hui")} : la to-do du jour, les rendez-vous${src.mail === false ? " et les rappels" : ", les rappels et les colis du jour"}`,
      `- ${wikiLink("Rappels")} : anniversaires, rappels de tâches et échéances`,
      ...(src.mail === false ? [] : [`- ${wikiLink("Colis")} : colis à venir`, `- ${wikiLink("Courrier")} : résumés des mails récents`]),
      `- Agenda/ : un fichier par jour (${count("Agenda")}), du ${shortDate(addDays(today, -AGENDA_PAST_DAYS))} au ${shortDate(addDays(today, AGENDA_NEXT_DAYS))}`,
      `- Personnes/ : une fiche par personne (${count("Personnes")})`,
      `- Notes/ : les notes (${count("Notes")})`,
    ].join("\n"),
  ];
  return { path: "Index.md", content: `${frontMatter({ type: "index", date: today })}\n# Elio\n\n${lines.join("\n\n")}\n` };
}

/** Tous les fichiers de la mémoire d'un utilisateur, triés par chemin. */
export function buildMemory(src: MemorySource): MemoryFile[] {
  const today = todayLocal(src.now, src.tz);
  const paths = memoryPaths(src.people, src.notes);
  const ctx: DayContext = { src, paths, today };
  const label = (type: "note" | "person", id: string) => {
    const path = paths[type].get(id);
    if (!path) return null;
    const name = type === "person" ? src.people.find((p) => p.id === id)?.name : noteTitle(src.notes.find((n) => n.id === id)!);
    return `- ${wikiLink(path, name)}`;
  };
  const files: MemoryFile[] = [
    todayFile(ctx),
    remindersFile(ctx),
    ...(src.mail === false ? [] : [parcelsFile(ctx), mailFile(ctx)]),
    ...agendaFiles(src, addDays(today, -AGENDA_PAST_DAYS), addDays(today, AGENDA_NEXT_DAYS), paths),
    ...src.people.map((p) => {
      const noteIds = src.links.filter((l) => l.from_type === "note" && l.to_type === "person" && l.to_id === p.id).map((l) => l.from_id);
      return personFile(ctx, p, paths.person.get(p.id)!, [...new Set(noteIds)]);
    }),
    ...src.notes.map((n) => {
      const out = src.links.filter((l) => l.from_type === "note" && l.from_id === n.id).flatMap((l) => label(l.to_type, l.to_id) ?? []);
      const inc = src.links.filter((l) => l.to_type === "note" && l.to_id === n.id).flatMap((l) => label(l.from_type, l.from_id) ?? []);
      return noteFile(ctx, n, paths.note.get(n.id)!, [...new Set(out)], [...new Set(inc)]);
    }),
  ];
  files.push(indexFile(ctx, files));
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

// ---------- Recherche ----------

export type SearchHit = { type: "note" | "personne" | "tâche"; titre: string; chemin: string | null; extrait: string };

/** Mots de la requête, sans accents ni casse ; les mots d'une lettre sont ignorés. */
const words = (query: string) => [...new Set(normalize(query).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2))];

/** La ligne qui contient le plus de mots cherchés (la première en cas d'égalité), coupée à 200 caractères. */
function excerpt(text: string, terms: string[]): string {
  const lines = text.split("\n").map(oneLine).filter(Boolean);
  const hits = (l: string) => terms.filter((t) => normalize(l).includes(t)).length;
  const line = lines.reduce<string | null>((best, l) => (best === null || hits(l) > hits(best) ? l : best), null) ?? "";
  const chars = [...line];
  return chars.length > 200 ? `${chars.slice(0, 199).join("")}…` : line;
}

/**
 * Recherche plein texte (outil « chercher ») sur les notes, les fiches et les tâches : tous les mots doivent
 * apparaître, sans tenir compte des accents ni de la casse. Les éléments dont le titre contient les mots d'abord.
 */
export function searchMemory(
  query: string,
  data: { people: Person[]; notes: NoteRow[]; tasks: MemoryTask[]; tz: string },
  paths: MemoryPaths,
  limit = 20,
): SearchHit[] {
  const terms = words(query);
  if (!terms.length) return [];
  const docs: (SearchHit & { body: string; updated: string })[] = [
    ...data.people.map((p) => ({
      type: "personne" as const,
      titre: p.name,
      chemin: paths.person.get(p.id) ?? null,
      body: [p.relation_to_me, p.grp, ...p.facts, ...p.interests, ...p.gift_ideas, ...p.relations.map((r) => `${r.type} ${r.name}`)].filter(Boolean).join("\n"),
      extrait: "",
      updated: "",
    })),
    ...data.notes.map((n) => ({
      type: "note" as const,
      titre: noteTitle(n),
      chemin: paths.note.get(n.id) ?? null,
      body: `${n.text}\n${n.tags.join(" ")}`,
      extrait: "",
      updated: n.updated_at,
    })),
    ...data.tasks
      .filter((t) => t.status !== "dropped")
      .map((t) => {
        const when = t.scheduled_start ? `prévue le ${shortDate(localDate(t.scheduled_start, data.tz))} à ${time(Date.parse(t.scheduled_start), data.tz)}` : "pas encore planifiée";
        return {
          type: "tâche" as const,
          titre: t.title,
          chemin: t.scheduled_start ? dayPath(localDate(t.scheduled_start, data.tz)) : null,
          body: "",
          extrait: `${t.status === "done" ? "faite" : "à faire"}, ${when}${t.deadline ? `, échéance ${shortDate(t.deadline)}` : ""}`,
          updated: t.scheduled_start ?? "",
        };
      }),
  ];
  const scored = docs.flatMap((d) => {
    const title = normalize(d.titre);
    const all = `${title}\n${normalize(d.body)}`;
    if (!terms.every((t) => all.includes(t))) return [];
    const score = terms.filter((t) => title.includes(t)).length;
    return [{ d, score }];
  });
  scored.sort((a, b) => b.score - a.score || b.d.updated.localeCompare(a.d.updated));
  return scored.slice(0, limit).map(({ d }) => ({
    type: d.type,
    titre: d.titre,
    chemin: d.chemin,
    extrait: d.extrait || excerpt(d.body, terms),
  }));
}
