// Charge en base (et dans l'agenda) tout ce que la mémoire markdown affiche, pour un seul utilisateur.
// Chaque requête filtre sur owner. La mise en forme, elle, est dans memory.ts (logique pure).

import { db, unwrap, type Person } from "./db";
import { listAllBusy } from "./calendars";
import { calendarsOf } from "./orchestrator";
import { feedsDownLabels, readFeeds } from "./icalFeeds";
import type { LinkRow } from "./links";
import { gmailEnabled } from "./gmailSwitch";
import type { ParcelDbRow } from "./mail-views";
import { AGENDA_NEXT_DAYS, AGENDA_PAST_DAYS, buildMemory, type MemoryEvent, type MemoryFile, type MemoryMail, type MemorySource, type MemoryTask } from "./memory";
import type { NoteRow } from "./notes";
import type { Ctx } from "./orchestrator";
import { addDays, localToMs, todayLocal, userTimeZone } from "./time";

/** Courrier.md : les résumés des 14 derniers jours, 100 au plus. */
const MAIL_DAYS = 14;
const MAIL_MAX = 100;
const NOTES_MAX = 2000;

export type LoadOptions = {
  /** Période de l'agenda (dates locales incluses) ; par défaut la semaine passée et le mois à venir. */
  from?: string;
  to?: string;
  /** false : ne lit ni les agendas reliés ni les liens iCal (recherche). */
  agenda?: boolean;
  /** false : ne lit ni les notes ni les liens (outil agenda). */
  notes?: boolean;
  /** false : ne lit ni les colis ni les mails (recherche). */
  mail?: boolean;
};

const TASK_FIELDS = "id, title, status, duration_min, deadline, priority, scheduled_start, scheduled_end, done_at";

/** Tâches ouvertes et tâches faites depuis `sinceIso` (avec le rappel s'il existe déjà en base : migration 012). */
async function loadTasks(ctx: Ctx, sinceIso: string): Promise<MemoryTask[]> {
  const load = (fields: string) =>
    Promise.all([
      db().from("tasks").select(fields).eq("owner", ctx.userId).eq("status", "todo").order("scheduled_start").limit(1000),
      db().from("tasks").select(fields).eq("owner", ctx.userId).eq("status", "done").gte("done_at", sinceIso).limit(500),
    ]);
  let [open, done] = await load(`${TASK_FIELDS}, remind_at`);
  // Base pas encore migrée (colonne remind_at absente) : on lit sans le rappel plutôt que d'échouer.
  if (open.error?.code === "42703" || done.error?.code === "42703") [open, done] = await load(TASK_FIELDS);
  return [...unwrap(open), ...unwrap(done)] as unknown as MemoryTask[];
}

/** Rendez-vous et cours ; un agenda injoignable donne un avertissement, jamais une erreur. */
async function loadEvents(ctx: Ctx, fromMs: number, toMs: number): Promise<{ events: MemoryEvent[]; agendaError: string | null }> {
  const [cal, feeds] = await Promise.all([
    calendarsOf(ctx)
      .then((cals) => listAllBusy(cals, fromMs, toMs))
      .then((value) => ({ ok: true as const, value }), () => ({ ok: false as const, value: [] })),
    readFeeds(ctx, fromMs, toMs),
  ]);
  const events = [...cal.value, ...feeds];
  const down = feedsDownLabels(ctx);
  const errors = [
    cal.ok ? null : "Google Agenda n'a pas répondu",
    down.length > 1 ? `les agendas ${down.map((l) => `« ${l} »`).join(", ")} n'ont pas pu être lus` : down.length ? `l'agenda « ${down[0]} » n'a pas pu être lu` : null,
  ].filter(Boolean);
  const notice = !ctx.google ? "Google Agenda n'est pas relié : seuls les cours et les tâches d'Elio apparaissent." : null;
  return { events, agendaError: errors.length ? `Attention : ${errors.join(" et ")}, l'agenda est incomplet.` : notice };
}

export async function loadMemorySource(ctx: Ctx, now = Date.now(), opts: LoadOptions = {}): Promise<MemorySource> {
  const tz = userTimeZone(ctx.profile.timezone);
  const today = todayLocal(now, tz);
  const from = opts.from ?? addDays(today, -AGENDA_PAST_DAYS);
  const to = opts.to ?? addDays(today, AGENDA_NEXT_DAYS);
  const fromMs = localToMs(from, "00:00", tz);
  const toMs = localToMs(addDays(to, 1), "00:00", tz);
  const owner = ctx.userId;
  const none = Promise.resolve([]);
  const mail = opts.mail !== false && gmailEnabled();

  const [tasks, agenda, people, notes, links, parcels, mails] = await Promise.all([
    loadTasks(ctx, new Date(Math.min(fromMs, localToMs(today, "00:00", tz))).toISOString()),
    opts.agenda === false ? Promise.resolve({ events: [], agendaError: null }) : loadEvents(ctx, fromMs, toMs),
    db().from("people").select("*").eq("owner", owner).order("name").then(unwrap<Person[]>),
    opts.notes === false
      ? none
      : db().from("notes").select("id, title, text, tags, created_at, updated_at").eq("owner", owner).order("updated_at", { ascending: false }).limit(NOTES_MAX).then(unwrap<NoteRow[]>),
    opts.notes === false ? none : db().from("links").select("from_type, from_id, to_type, to_id").eq("owner", owner).then(unwrap<LinkRow[]>),
    !mail ? none : db().from("parcels").select("*").eq("owner", owner).is("received_at", null).then(unwrap<ParcelDbRow[]>),
    !mail
      ? none
      : db()
          .from("mail_messages")
          .select("id, from_addr, subject, summary, category, received_at, important")
          .eq("owner", owner)
          .not("summary", "is", null)
          .gte("received_at", new Date(localToMs(addDays(today, -MAIL_DAYS), "00:00", tz)).toISOString())
          .order("received_at", { ascending: false })
          .limit(MAIL_MAX)
          .then(unwrap<MemoryMail[]>),
  ]);

  return {
    now,
    tz,
    firstName: ctx.profile.first_name,
    tasks,
    ...agenda,
    people,
    notes,
    links,
    parcels,
    mails,
    mail: gmailEnabled(),
  };
}

/** Tous les fichiers de la mémoire de l'utilisateur. */
export async function userMemory(ctx: Ctx, now = Date.now()): Promise<MemoryFile[]> {
  return buildMemory(await loadMemorySource(ctx, now));
}
