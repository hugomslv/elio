// Le chef d'orchestre : message en vrac -> Claude -> actions -> agenda recalé -> réponse.

import { answerFromNotes, interpret, type Action } from "./interpret";
import { BriefPatch, BriefRefusal, saveBrief } from "./brief";
import { db, getProfile, unwrap, type Person, type Profile, type TaskRow } from "./db";
import { buildCalendars, linkedAccounts, listAllBusy, withoutCopies, type CalendarAccountRow, type Calendars } from "./calendars";
import { iphoneProvider } from "./calendars/iphone";
import type { CalendarBusy, EventInput, ProviderId } from "./calendars/types";
import { agendaBlock, buildTargets, historyBlock, messagesBlock, plansBlock, HISTORY_LIMIT, HISTORY_WINDOW_MS, relevantPeople, safeTitle, tasksBlock, type HistoryMessage, type Targets } from "./conversation";
import { datesBlock } from "./dates";
import type { GoogleAccount } from "./gcal";
import { googleAccountOf } from "./googleToken";
import { listSchool } from "./hyperplanning";
import { cancelItem, editItem, moveItem, Refusal } from "./itemActions";
import { answerPendingMoves, proposeMoves } from "./pendingMoves";
import { planMessage, plannedOrNone } from "./plannedMessages";
import { createNote, escapeLike, notesLinkedTo, relinkPerson } from "./notes";
import { activePlans, planAt, planTaken, savePlan } from "./plans";
import { planBusy, type PlanRow } from "./plans-core";
import { addLink, addMemory } from "./peopleMedia";
import { urlMentioned } from "./peopleMedia-core";
import { cleanRelation, MISSING_COLUMN } from "./relation";
import { DEFAULT_SETTINGS, findSlot, overlaps, planningLastDay, resolveConflicts, type FlexTask, type Interval, type Move, type Settings } from "./planner";
import { originOnRollover } from "./taskOrigin";
import { addDays, humanSlot, localToMs, MIN, msToLocal, todayLocal, userTimeZone } from "./time";

/**
 * Tout ce qu'il faut savoir sur l'utilisateur pour agir en son nom.
 * `calendars` : comptes iCloud / Outlook reliés (ELIO-26), lus une seule fois par requête, à la première utilisation.
 */
export type Ctx = {
  userId: string;
  profile: Profile;
  google: GoogleAccount | null;
  settings: Settings;
  calendars?: CalendarAccountRow[];
  /** Vrai si ces comptes n'ont pas pu être lus : on ne sait pas ce qui est relié (`calendars` est alors vide). */
  calendarsUnread?: boolean;
  /** Vrai si le flux HyperPlanning n'a pas pu être lu pendant cette requête : Elio planifie sans les cours et le dit (ELIO-38). */
  schoolUnavailable?: boolean;
  /** Projets en cours ou à venir (ELIO-58), lus une seule fois par requête ; absent tant qu'ils n'ont pas pu être lus. */
  plans?: PlanRow[];
};

export async function loadCtx(userId: string, profile?: Profile): Promise<Ctx> {
  const p = profile ?? (await getProfile(userId));
  return {
    userId,
    profile: p,
    // Jeton chiffré en base (ELIO-40) : null aussi quand il faut reconnecter Google.
    google: await googleAccountOf(p),
    settings: { ...DEFAULT_SETTINGS, ...(p.settings as Partial<Settings>) },
  };
}

export const NO_CALENDAR = "Connecte d'abord le Calendrier de ton iPhone dans les Réglages.";

const RECONNECT_GOOGLE = "Reconnecte Google dans les Réglages : je n'ai plus accès à ton agenda.";
const CALENDARS_UNREAD = "Je n'arrive pas à lire tes agendas pour l'instant. Réessaie dans un instant.";

/** Google relié, mais son jeton n'est plus lisible : à reconnecter, ce n'est pas « aucun agenda ». */
const googleLost = (ctx: Ctx) => !ctx.google && !!ctx.profile.google_refresh_token;

/** Pourquoi il n'y a pas d'agenda où écrire. */
export function noCalendarReason(ctx: Ctx): string {
  if (ctx.calendarsUnread) return CALENDARS_UNREAD;
  return googleLost(ctx) ? RECONNECT_GOOGLE : NO_CALENDAR;
}

/** Comptes reliés, lus une fois par requête. En cas de panne on continue avec Google seul, et on le note. */
export async function accountsOf(ctx: Ctx): Promise<CalendarAccountRow[]> {
  if (ctx.calendars) return ctx.calendars;
  try {
    ctx.calendars = await linkedAccounts(ctx.userId);
  } catch (err) {
    console.error("calendar_accounts", (err as Error).message);
    ctx.calendars = [];
    ctx.calendarsUnread = true;
  }
  return ctx.calendars;
}

/**
 * Les agendas de l'utilisateur : Google + comptes reliés, et toujours l'agenda interne d'Elio (elio_events, celui que
 * l'iPhone recopie une fois relié). Sans rien de relié, c'est lui qui reçoit rendez-vous et tâches ; ensuite il reste lu,
 * pour que ce qui a été noté avant ne se perde pas. L'app, elle, propose toujours de relier un agenda.
 */
export async function calendarsOf(ctx: Ctx): Promise<Calendars> {
  const rows = await accountsOf(ctx);
  const cals = buildCalendars(ctx.google, rows);
  if (cals.all.some((c) => c.id === "iphone")) return cals;
  const internal = iphoneProvider(ctx.userId);
  // Un compte illisible (clé changée, Google à reconnecter, base en panne) n'est pas « aucun agenda » : l'erreur doit se voir.
  const nothingLinked = !ctx.google && !googleLost(ctx) && !ctx.calendarsUnread && !rows.length;
  return { primary: nothingLinked ? internal : cals.primary, all: [...cals.all, internal] };
}

/** L'agenda qui reçoit ce qu'Elio crée. */
async function primary(ctx: Ctx) {
  const cal = (await calendarsOf(ctx)).primary;
  if (!cal) throw new Error(noCalendarReason(ctx));
  return cal;
}

/** Crée l'événement dans l'agenda principal ; renvoie son id et l'agenda qui le porte. */
export async function createEvent(ctx: Ctx, input: EventInput): Promise<{ id: string; provider: ProviderId }> {
  const cal = await primary(ctx);
  return { id: await cal.createEvent(input), provider: cal.id };
}

/**
 * L'échéance d'un rappel de l'iPhone dit quand être prévenu, pas une limite : une fois passée, la tâche doit encore
 * pouvoir trouver un créneau.
 */
const pastReminder = (t: TaskRow) => !!t.reminder_id && !!t.deadline && t.deadline < todayLocal(Date.now());

export function toFlex(t: TaskRow): FlexTask {
  return {
    id: t.id,
    title: t.title,
    durationMin: t.duration_min,
    deadline: pastReminder(t) ? null : t.deadline,
    earliest: t.earliest,
    priority: t.priority,
    postponeCount: t.postpone_count,
    schoolOk: t.school_ok,
  };
}

export async function openTasks(ctx: Ctx): Promise<TaskRow[]> {
  return unwrap(await db().from("tasks").select("*").eq("owner", ctx.userId).eq("status", "todo").order("scheduled_start"));
}

const DAY = 86_400_000;

/** Ce qu'Elio dit quand les cours n'ont pas pu être lus (ELIO-38). */
export const SCHOOL_UNAVAILABLE = "Je n'ai pas pu lire tes cours HyperPlanning, je planifie sans pour l'instant.";

/** Fin de la lecture par défaut : l'horizon de planification plus une semaine. */
const defaultBusyEnd = (ctx: Ctx, now: number) => now + (ctx.settings.horizonDays + 7) * DAY;

/**
 * Agendas reliés + cours entre `from` et `to`. Si HyperPlanning ne répond pas (réseau, délai, contenu illisible),
 * on continue sans les cours et on le note dans `ctx.schoolUnavailable`. L'agenda principal, lui, reste obligatoire.
 */
async function readBusy(ctx: Ctx, from: number, to: number): Promise<CalendarBusy[]> {
  const [cal, school] = await Promise.all([
    calendarsOf(ctx).then((cals) => listAllBusy(cals, from, to)),
    // Déjà en panne pendant cette requête : inutile d'attendre à nouveau le délai de 10 s.
    (ctx.schoolUnavailable ? Promise.resolve([]) : listSchool(ctx.profile.hyperplanning_url, from, to)).catch((err) => {
      console.error("HyperPlanning indisponible", ctx.userId, (err as Error).message);
      ctx.schoolUnavailable = true;
      return [];
    }),
  ]);
  return [...withoutCopies(cal, school), ...school];
}

/**
 * Tout ce qui est occupé sur l'horizon de planification (et au moins jusqu'à `until`, pour vérifier un créneau
 * plus lointain) : tous les agendas reliés + cours, et les jours des projets, aussi lointains soient-ils.
 */
export async function loadBusy(ctx: Ctx, now: number, until = 0): Promise<CalendarBusy[]> {
  const [busy, plans] = await Promise.all([readBusy(ctx, now - DAY, Math.max(defaultBusyEnd(ctx, now), until)), activePlans(ctx, now)]);
  return [...busy, ...plans.flatMap((p) => planBusy(p) ?? [])];
}

/**
 * Complète `state.busy` jusqu'au dernier jour où ces tâches peuvent être placées (date limite ou « pas avant »
 * lointains, 90 jours au plus) : sans ça, Elio placerait une tâche sur un cours qu'il n'a pas lu.
 */
export async function coverTasks(ctx: Ctx, state: State, tasks: FlexTask[], now: number, today = todayLocal(now)): Promise<void> {
  const lastDay = planningLastDay(tasks, ctx.settings, today);
  if (!lastDay) return;
  // Un jour de plus : la marge autour d'un rendez-vous du lendemain matin compte aussi.
  const to = localToMs(addDays(lastDay, 2), "00:00");
  const covered = state.busyUntil ?? defaultBusyEnd(ctx, now);
  if (to <= covered) return;
  const known = new Set(state.busy.map((b) => b.id));
  state.busy.push(...(await readBusy(ctx, covered, to)).filter((b) => !known.has(b.id)));
  state.busyUntil = to;
}

export async function handleMessage(ctx: Ctx, text: string, now = Date.now()): Promise<string> {
  return (await handleMessageDetailed(ctx, text, now)).reply;
}

/** Réponse d'Elio et actions menées à bien (pour lister ce qui a été rangé, ex. partage ELIO-19). */
export type Handled = { reply: string; done: Action[] };

/**
 * `linkSource` : le texte écrit par l'utilisateur lui-même, seul endroit d'où un lien peut être rangé (person_link).
 * Par défaut le message entier ; un partage ne donne que le mot de l'utilisateur et le lien qu'il a partagé.
 * `allowChanges` : false pour un contenu écrit par d'autres (partage) : déplacer, modifier ou annuler y est refusé.
 */
export async function handleMessageDetailed(
  ctx: Ctx,
  text: string,
  now = Date.now(),
  linkSource = text,
  allowChanges = true,
): Promise<Handled> {
  // Lu avant d'enregistrer le message actuel, qui n'en fait donc pas partie.
  const history = await loadHistory(ctx, now);
  await db().from("messages").insert({ owner: ctx.userId, role: "user", text });

  // « oui » / « non » à une proposition de déplacement (réglage moveMode « ask ») : pas besoin de Claude.
  const answered = await answerPendingMoves(ctx, text, now);
  if (answered) {
    await db().from("messages").insert({ owner: ctx.userId, role: "assistant", text: answered });
    return { reply: answered, done: [] };
  }

  const [tasks, people, busy, planned] = await Promise.all([
    openTasks(ctx),
    db().from("people").select("name, updated_at").eq("owner", ctx.userId).then(unwrap<{ name: string; updated_at?: string }[]>),
    loadBusy(ctx, now),
    plannedOrNone(ctx, now),
  ]);

  const targets = buildTargets(tasks, busy, now, contextEnd(now), planned);
  const result = await interpret(ctx.userId, text, buildContext(ctx, now, relevantPeople(people, [text, ...history.map((h) => h.text)].join(" ")), busy, targets, history, await activePlans(ctx, now)));
  const done: Action[] = [];
  const lines = await runActions(ctx, result.actions, { busy, tasks, source: linkSource, ...(allowChanges ? { targets } : {}) }, now, done);
  const reply = [composeReply(result.reply, result.actions, done, lines), ctx.schoolUnavailable ? SCHOOL_UNAVAILABLE : ""].filter(Boolean).join("\n");
  await db().from("messages").insert({ owner: ctx.userId, role: "assistant", text: reply });
  return { reply, done };
}

export type State = {
  busy: CalendarBusy[];
  tasks: TaskRow[];
  /**
   * Éléments que Claude peut viser par leur réf. (move, edit, cancel). Absent (mails, partages : contenu écrit par
   * d'autres) : ces actions sont refusées, un tiers ne peut jamais déplacer ni annuler un rendez-vous.
   */
  targets?: Targets;
  /** Texte écrit par l'utilisateur : un lien n'est rangé que s'il y figure vraiment (ELIO-27). Absent (mails) : aucun lien. */
  source?: string;
  /** Jusqu'où `busy` a été lu (ms) ; absent : l'horizon par défaut de `loadBusy`. */
  busyUntil?: number;
};

/**
 * Exécute des actions (rendez-vous, tâches placées par le planificateur, fiches, notes) et renvoie les phrases à montrer.
 * Une action qui échoue n'empêche pas les suivantes. Sert aux messages et aux mails (ELIO-18).
 */
export async function runActions(
  ctx: Ctx,
  actions: Action[],
  state: State,
  now = Date.now(),
  /** Rempli avec les actions réussies (le partage les montre à l'utilisateur, ELIO-19). */
  done: Action[] = [],
): Promise<string[]> {
  const lines: string[] = [];
  for (const action of actions) {
    try {
      const extra = await execute(ctx, action, state, now);
      done.push(action);
      if (extra) lines.push(extra);
    } catch (err) {
      const msg = (err as Error).message;
      if (err instanceof Refusal) {
        lines.push(msg);
        continue;
      }
      console.error("action failed", action.type, err);
      lines.push(msg === NO_CALENDAR ? NO_CALENDAR : `(Je n'ai pas pu faire « ${describe(action, state)} » : ${msg})`);
    }
  }
  return lines;
}

/** Réponse quand un mail ou un contenu partagé (écrit par d'autres) demande de déplacer, modifier ou annuler. */
export const NO_CHANGES = "Je ne déplace, ne modifie et n'annule rien à partir d'un mail ou d'un contenu partagé : dis-le-moi directement si tu veux le faire.";

async function execute(ctx: Ctx, a: Action, state: State, now: number): Promise<string | null> {
  const today = todayLocal(now);
  switch (a.type) {
    case "add_event": {
      const start = localToMs(a.date, a.start);
      const end = a.end ? localToMs(a.date, a.end) : start + (a.durationMin ?? 60) * MIN;
      const out: string[] = [];
      const plan = planAt(await activePlans(ctx, now), { start, end });
      // Un mail ou un partage (pas de cibles) ne peut pas répondre à une question : il est rangé, avec un avertissement.
      if (plan && !a.duringPlan && state.targets) throw planTaken(plan, a.title);
      const clash = clashLine({ start, end }, a.duringPlan ? state.busy.filter((b) => b.kind !== "plan") : state.busy);
      if (clash) out.push(clash);
      const { id, provider } = await createEvent(ctx, { title: a.title, start, end });
      out.push(...(await makeRoom(ctx, { start, end }, state, now)));
      state.busy.push({ id, title: a.title, kind: "fixed", start, end, elioEventId: id, provider });
      for (const name of a.people) {
        await upsertPerson(ctx, { name, facts: [`${a.title} le ${frDate(a.date)}`] });
      }
      return out.join("\n") || null;
    }
    case "plan":
      // Un contenu écrit par d'autres ne crée ni ne change un projet.
      if (!state.targets) throw new Refusal(NO_CHANGES);
      return await savePlan(ctx, a, state, now);
    case "add_task": {
      const row = unwrap<TaskRow>(
        await db()
          .from("tasks")
          .insert({
            owner: ctx.userId,
            title: a.title,
            duration_min: a.durationMin,
            deadline: a.deadline,
            earliest: a.earliest,
            priority: a.priority,
            school_ok: a.schoolOk,
          })
          .select()
          .single(),
      );
      state.tasks.push(row);
      // Sans agenda ou sans créneau, la tâche reste enregistrée sans créneau : l'app la montre dans « À placer » (ELIO-41).
      if (!(await calendarsOf(ctx)).primary) return `« ${a.title} » : je l'ai mise dans À placer. ${noCalendarReason(ctx)}`;
      await coverTasks(ctx, state, [toFlex(row)], now, today);
      const slot = findSlot(toFlex(row), state.busy, ctx.settings, now, today);
      if (!slot) return `Je n'ai pas trouvé de créneau pour « ${a.title} »${a.deadline ? " avant la date limite" : ""} : je l'ai mise dans À placer. Tu veux libérer du temps ou repousser ?`;
      await schedule(ctx, row, slot, state);
      return `« ${a.title} » : ${humanSlot(slot.start)}.`;
    }
    case "complete_task": {
      const t = state.tasks.find((x) => x.title.toLowerCase().includes(a.title.toLowerCase()) || a.title.toLowerCase().includes(x.title.toLowerCase()));
      if (!t) throw new Refusal(`Je n'ai pas trouvé la tâche « ${a.title} ».`);
      await db().from("tasks").update({ status: "done", done_at: new Date(now).toISOString() }).eq("id", t.id).eq("owner", ctx.userId);
      state.tasks = state.tasks.filter((x) => x.id !== t.id);
      return null;
    }
    case "person_info": {
      await upsertPerson(ctx, {
        name: a.name,
        birthday: a.birthday,
        grp: a.group,
        relation_to_me: a.relationToMe,
        facts: a.facts,
        interests: a.interests,
        gift_ideas: a.giftIdeas,
        relations: a.relations,
      });
      return null;
    }
    case "person_memory": {
      const person = await upsertPerson(ctx, { name: a.name });
      if (!person) throw new Error("fiche introuvable");
      await addMemory(ctx, person.id, { text: a.text.trim(), date: validDate(a.date) });
      return null;
    }
    case "person_link": {
      if (!state.source || !urlMentioned(a.url, state.source)) throw new Error("ce lien n'est pas dans ton message");
      const person = await upsertPerson(ctx, { name: a.name });
      if (!person) throw new Error("fiche introuvable");
      await addLink(ctx, person.id, { url: a.url, note: a.note });
      return null;
    }
    case "note": {
      await createNote(ctx, a.text, a.tags);
      return null;
    }
    case "home_info": {
      // Un mail ou un contenu partagé ne change pas où l'on habite (ELIO-55).
      if (!state.targets) throw new Refusal(HOME_DIRECT_ONLY);
      return await saveHome(ctx, a);
    }
    case "plan_message":
      return await planMessage(ctx, a, state, now);
    case "search": {
      return await search(ctx, a.query, a.names);
    }
    case "move":
    case "edit":
    case "cancel":
      if (!state.targets) throw new Refusal(NO_CHANGES);
      if (a.type === "move") return await moveItem(ctx, a, state, now);
      if (a.type === "edit") return await editItem(ctx, a, state, now);
      return await cancelItem(ctx, a, state);
  }
}

export const HOME_DIRECT_ONLY = "Je ne change ta ville ou ton trajet que si tu me le dis directement.";

/** Ville et trajet dits dans la conversation : enregistrés pour le brief du matin (ELIO-55). */
async function saveHome(ctx: Ctx, a: Extract<Action, { type: "home_info" }>): Promise<string | null> {
  const patch = BriefPatch.safeParse(
    Object.fromEntries(Object.entries({ homePlace: a.homePlace, commuteFrom: a.commuteFrom, commuteTo: a.commuteTo }).filter(([, v]) => v)),
  );
  if (!patch.success) throw new Refusal("Je n'ai pas compris ta ville ou ton trajet.");
  try {
    await saveBrief(ctx, patch.data);
  } catch (err) {
    // Ville inconnue, base pas à jour : le message s'adresse déjà à l'utilisateur.
    if (err instanceof BriefRefusal) throw new Refusal(err.message);
    throw err;
  }
  return null;
}

/** « Attention, ça tombe en même temps que … » si le créneau chevauche un rendez-vous ou un cours (sauf `selfId`). */
export function clashLine(slot: Interval, busy: CalendarBusy[], selfId?: string): string | null {
  const clash = busy.filter((b) => b.id !== selfId && b.kind !== "flexible" && overlaps(b, slot));
  return clash.length ? `Attention, ça tombe en même temps que : ${clash.map((c) => c.title).join(", ")}.` : null;
}

/**
 * Libère `slot` : les tâches flexibles qui le chevauchent (sauf `selfId`) sont déplacées, ou proposées au
 * déplacement si l'utilisateur veut être consulté d'abord (réglage moveMode « ask »).
 */
export async function makeRoom(ctx: Ctx, slot: Interval, state: State, now: number, selfId?: string): Promise<string[]> {
  const taskMap = new Map(state.tasks.filter((t) => t.id !== selfId).map((t) => [t.id, toFlex(t)]));
  // Les tâches bousculées peuvent avoir une échéance lointaine : lire l'agenda jusque-là (ELIO-38).
  const bumped = state.busy.filter((b) => b.id !== selfId && b.kind === "flexible" && overlaps(b, slot)).map((b) => taskMap.get(b.id));
  await coverTasks(ctx, state, bumped.filter((t): t is FlexTask => !!t), now);
  const busy = state.busy.filter((b) => b.id !== selfId);
  const moves = resolveConflicts(slot, busy, taskMap, ctx.settings, now, todayLocal(now));
  const move = ctx.settings.moveMode === "ask" ? proposeMoves : applyMoves;
  return move(ctx, moves, state);
}

export async function schedule(ctx: Ctx, row: TaskRow, slot: { start: number; end: number }, state: State) {
  const event = await createEvent(ctx, { title: row.title, start: slot.start, end: slot.end, taskId: row.id });
  const placed = {
    scheduled_start: new Date(slot.start).toISOString(),
    scheduled_end: new Date(slot.end).toISOString(),
    gcal_event_id: event.id,
    calendar_provider: providerColumn(event.provider),
  };
  await db().from("tasks").update(placed).eq("id", row.id).eq("owner", ctx.userId);
  // L'état courant suit : une action suivante du même message déplace cet événement au lieu d'en créer un second.
  Object.assign(row, placed);
  state.busy.push({ id: row.id, title: row.title, kind: "flexible", ...slot });
}

/** Colonne tasks.calendar_provider : null = Google. Toujours écrite, une tâche peut venir d'un autre agenda. */
const providerColumn = (provider: ProviderId) => (provider === "google" ? null : provider);

/**
 * Place l'événement d'une tâche au nouveau créneau. S'il est dans l'agenda principal, on le déplace ;
 * s'il est dans un autre agenda (principal changé depuis), on le recrée dans le principal et on retire l'ancien.
 * Renvoie vrai si l'événement a changé d'agenda (à enregistrer dans tasks.calendar_provider).
 */
async function placeEvent(ctx: Ctx, task: TaskRow, to: { start: number; end: number }): Promise<boolean> {
  const cals = await calendarsOf(ctx);
  const cal = cals.primary;
  if (!cal) throw new Error(noCalendarReason(ctx));
  const input = { title: task.title, start: to.start, end: to.end, taskId: task.id };
  const where = task.calendar_provider ?? "google";
  if (task.gcal_event_id && where === cal.id) {
    await cal.updateEvent(task.gcal_event_id, input);
    return false;
  }
  if (task.gcal_event_id) {
    const old = cals.all.find((p) => p.id === where);
    await old?.deleteEvent(task.gcal_event_id).catch((err: Error) => console.error("old event not removed", where, err.message));
  }
  task.gcal_event_id = await cal.createEvent(input);
  const changed = where !== cal.id;
  task.calendar_provider = providerColumn(cal.id);
  return changed;
}

/** Applique les déplacements dans l'agenda principal et la base, et renvoie les phrases « ce qui a bougé ». */
export async function applyMoves(ctx: Ctx, moves: Move[], state: State, bumpPostpone = false): Promise<string[]> {
  const out: string[] = [];
  for (const m of moves) {
    const task = state.tasks.find((t) => t.id === m.taskId);
    if (!task) continue;
    if (m.kind === "needs_user") {
      out.push(
        m.reason === "too_many_postpones"
          ? `« ${m.title} » a été reporté ${task.postpone_count + 1} fois. On la garde, on la découpe, ou on l'abandonne ?`
          : `Je n'ai plus de place pour « ${m.title} » avant sa date limite. Qu'est-ce qu'on fait ?`,
      );
      continue;
    }
    // Report du soir : la tâche monte en priorité, et garde au premier report le jour où elle était prévue (ELIO-63).
    const origin = bumpPostpone ? originOnRollover(task, userTimeZone(ctx.profile.timezone)) : null;
    const bump = bumpPostpone ? { postpone_count: task.postpone_count + 1, priority: task.priority + 1, ...(origin ? { earliest: origin } : {}) } : {};
    await placeTask(ctx, task, m.to, state, bump);
    out.push(`J'ai déplacé « ${m.title} » ${humanSlot(m.to.start)}.`);
  }
  return out;
}

/** Place une tâche déjà créée sur un nouveau créneau : agenda, base et état courant. */
export async function placeTask(
  ctx: Ctx,
  task: TaskRow,
  to: Interval,
  state: State,
  extra: Partial<Pick<TaskRow, "postpone_count" | "priority" | "earliest">> = {},
): Promise<void> {
  const moved = await placeEvent(ctx, task, to);
  await db()
    .from("tasks")
    .update({
      scheduled_start: new Date(to.start).toISOString(),
      scheduled_end: new Date(to.end).toISOString(),
      gcal_event_id: task.gcal_event_id,
      ...(moved ? { calendar_provider: task.calendar_provider } : {}),
      ...extra,
    })
    .eq("id", task.id)
    .eq("owner", ctx.userId);
  task.scheduled_start = new Date(to.start).toISOString();
  task.scheduled_end = new Date(to.end).toISOString();
  state.busy = state.busy.filter((b) => b.id !== task.id);
  state.busy.push({ id: task.id, title: task.title, kind: "flexible", ...to });
}

type PersonPatch = Partial<Omit<Person, "id" | "name">> & { name: string };

/** Crée ou enrichit une fiche, et écrit chaque lien des deux côtés ; renvoie la fiche enregistrée. */
export async function upsertPerson(ctx: Ctx, p: PersonPatch, mirror = true): Promise<Person | undefined> {
  const existing = unwrap<Person[]>(await db().from("people").select("*").eq("owner", ctx.userId).ilike("name", escapeLike(p.name))).at(0);
  const merge = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b])];
  const relations = [...(existing?.relations ?? [])];
  for (const r of p.relations ?? []) {
    if (!relations.some((x) => x.name.toLowerCase() === r.name.toLowerCase() && x.type === r.type)) relations.push(r);
  }
  const row = {
    owner: ctx.userId,
    name: existing?.name ?? p.name,
    birthday: p.birthday ?? existing?.birthday ?? null,
    grp: p.grp ?? existing?.grp ?? null,
    facts: merge(existing?.facts, p.facts),
    interests: merge(existing?.interests, p.interests),
    gift_ideas: merge(existing?.gift_ideas, p.gift_ideas),
    relations,
    updated_at: new Date().toISOString(),
  };
  // Relation pour l'utilisateur (migration 018) : écrite seulement quand Elio en apporte une nouvelle, jamais effacée
  // par du vide. Hors de la ligne sinon, pour qu'une base sans la colonne continue de marcher.
  const relation = cleanRelation(p.relation_to_me);
  const upsert = (r: typeof row & { relation_to_me?: string }) => db().from("people").upsert(r, { onConflict: "owner,name" }).select();
  let res = relation && relation !== existing?.relation_to_me ? await upsert({ ...row, relation_to_me: relation }) : await upsert(row);
  if (res.error?.code === MISSING_COLUMN && relation) res = await upsert(row);
  const saved = unwrap<Person[]>(res).at(0);
  // Nouvelle fiche : les notes écrites avant qui la citent sont reliées (pas à chaque enrichissement).
  if (!existing && saved) await relinkPerson(ctx, saved);
  if (mirror) {
    for (const r of p.relations ?? []) {
      await upsertPerson(ctx, { name: r.name, relations: [{ name: row.name, type: inverse(r.type) }] }, false);
    }
  }
  return saved;
}

function inverse(type: string): string {
  const t = type.toLowerCase();
  if (t.includes("couple")) return "en couple avec";
  if (t.startsWith("frère") || t.startsWith("sœur") || t.startsWith("soeur")) return "frère ou sœur de";
  if (t.startsWith("parent") || t.startsWith("père") || t.startsWith("mère")) return "enfant de";
  if (t.startsWith("enfant") || t.startsWith("fils") || t.startsWith("fille")) return "parent de";
  return t.startsWith("ami") ? "ami de" : `lié à (${type})`;
}

async function search(ctx: Ctx, query: string, names: string[]): Promise<string> {
  const people: Person[] = [];
  for (const n of names) {
    people.push(...unwrap<Person[]>(await db().from("people").select("*").eq("owner", ctx.userId).ilike("name", `%${escapeLike(n)}%`)));
  }
  const words = query.split(/\s+/).filter((w) => w.length > 3).slice(0, 5);
  const notes: { text: string; created_at: string }[] = [];
  // Les notes reliées aux personnes cherchées (liens [[...]] ou simples mentions).
  const linked = await notesLinkedTo(ctx, people.map((p) => p.id));
  if (linked.length) {
    notes.push(...unwrap<{ text: string; created_at: string }[]>(
      await db().from("notes").select("text, created_at").eq("owner", ctx.userId).in("id", linked).order("updated_at", { ascending: false }).limit(20),
    ));
  }
  for (const w of words) {
    notes.push(...unwrap<{ text: string; created_at: string }[]>(
      await db().from("notes").select("text, created_at").eq("owner", ctx.userId).ilike("text", `%${escapeLike(w)}%`).limit(10),
    ));
  }
  if (!people.length && !notes.length) return "Je n'ai rien trouvé là-dessus dans tes fiches ni tes notes.";
  const material = [
    ...people.map((p) => `Fiche ${p.name} : ${JSON.stringify(p)}`),
    ...[...new Map(notes.map((n) => [n.text, n])).values()].map((n) => `Note du ${n.created_at.slice(0, 10)} : ${n.text}`),
  ].join("\n");
  return await answerFromNotes(ctx.userId, query, material);
}

/** Fin de la fenêtre d'agenda montrée en détail à Claude : 7 jours après aujourd'hui. */
const contextEnd = (now: number) => localToMs(addDays(todayLocal(now), 8), "00:00");

/** Derniers messages échangés (24 h, au plus HISTORY_LIMIT), pour que Claude suive la conversation. */
export async function loadHistory(ctx: Ctx, now: number): Promise<HistoryMessage[]> {
  try {
    return unwrap<HistoryMessage[]>(
      await db()
        .from("messages")
        .select("role, text, created_at")
        .eq("owner", ctx.userId)
        .gte("created_at", new Date(now - HISTORY_WINDOW_MS).toISOString())
        .order("created_at", { ascending: false })
        .limit(HISTORY_LIMIT),
    );
  } catch (err) {
    // Sans historique, Elio comprend encore les messages complets : on continue.
    console.error("history", (err as Error).message);
    return [];
  }
}

export function buildContext(
  ctx: Ctx,
  now: number,
  people: { name: string }[],
  busy: CalendarBusy[],
  targets: Targets,
  history: HistoryMessage[],
  plans: PlanRow[] = [],
): string {
  const { date, time } = msToLocal(now);
  const weekday = new Intl.DateTimeFormat("fr-CH", { weekday: "long" }).format(new Date(localToMs(date, "12:00")));
  return [
    `Nous sommes ${weekday} ${date}, il est ${time} (${ctx.profile.timezone}).`,
    ctx.profile.first_name ? `L'utilisateur s'appelle ${ctx.profile.first_name}.` : "",
    homeLine(ctx.profile),
    `Personnes connues : ${people.map((p) => p.name).join(", ") || "aucune"}.`,
    tasksBlock(targets),
    agendaBlock(targets, busy, now, contextEnd(now)),
    messagesBlock(targets),
    datesBlock(ctx.profile.settings, ctx.profile.timezone, date),
    plansBlock(plans),
    historyBlock(history),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Ville et trajet déjà connus (ELIO-55), pour que Claude ne les redemande pas. Textes saisis : nettoyés comme des titres. */
function homeLine(p: Profile): string {
  const home = p.home_place ? `Il habite à ${safeTitle(p.home_place)}.` : "";
  const commute = p.commute_from && p.commute_to ? `Trajet habituel en train : ${safeTitle(p.commute_from)} → ${safeTitle(p.commute_to)}.` : "";
  return [home, commute].filter(Boolean).join(" ");
}

/** Ce que move, edit et cancel visent, pour les messages d'erreur. */
function describe(a: Action, state: State): string {
  if ("targets" in a) {
    const t = a.targets.map((r) => state.targets?.get(r.trim().toUpperCase())).find(Boolean);
    return t ? (t.kind === "task" ? t.task.title : t.kind === "event" ? t.event.title : `message à ${t.message.to_name}`) : "ta demande";
  }
  return "title" in a ? a.title : "name" in a ? a.name : a.type;
}

/** Actions qui confirment elles-mêmes ce qui a été fait (ou disent ce qui ne l'a pas été). */
const SELF_CONFIRMING = new Set<Action["type"]>(["plan", "plan_message", "move", "edit", "cancel", "search"]);

/** Ce qui a été fait, en quelques mots, pour une réponse honnête quand une autre action a échoué. */
function doneLabel(a: Action): string | null {
  switch (a.type) {
    case "add_event":
    case "add_task":
      return `« ${a.title} » noté`;
    case "complete_task":
      return `« ${a.title} » cochée`;
    case "person_info":
    case "person_memory":
    case "person_link":
      return `fiche de ${a.name} complétée`;
    case "note":
      return "note enregistrée";
    case "home_info":
      return "ville et trajet notés";
    default:
      return null;
  }
}

/**
 * Réponse envoyée à l'utilisateur, d'après ce qui a vraiment été fait. Si tout a marché : la réponse de Claude
 * puis les précisions du code. Sinon, la réponse de Claude (qui peut annoncer « c'est fait ») est remplacée par
 * la liste de ce qui a réellement été fait, suivie de ce qui ne l'a pas été.
 */
export function composeReply(reply: string, actions: Action[], done: Action[], lines: string[]): string {
  const ok = done.length === actions.length;
  const doneNow = done.filter((a) => !SELF_CONFIRMING.has(a.type)).flatMap((a) => doneLabel(a) ?? []);
  const head = ok ? reply : doneNow.length ? `C'est fait : ${doneNow.join(", ")}.` : "";
  return [...new Set([head, ...lines].filter(Boolean))].join("\n");
}

/** Une date AAAA-MM-JJ qui existe vraiment, sinon null (Claude peut se tromper de format). */
export function validDate(date: string | null): string | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date ? date : null;
}

function frDate(date: string): string {
  const [, m, d] = date.split("-");
  return `${d}.${m}`;
}
