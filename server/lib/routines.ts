// Ce qui tourne tout seul, pour chaque utilisateur : to-do du matin, bilan du soir, rappels d'anniversaire.
// Tout se calcule dans le fuseau de l'utilisateur (profiles.timezone).

import { connectedProfiles, connectedProfilesPage, db, unwrap, type Person, type Profile, type TaskRow } from "./db";
import { checkReceipts, notify, type ReceiptsReport } from "./push";
import { briefExtras } from "./brief";
import { morningMail } from "./mail";
import { applyMoves, calendarsOf, coverTasks, loadBusy, loadCtx, noCalendarReason, openTasks, toFlex, type Ctx } from "./orchestrator";
import { rollover } from "./planner";
import { taskMarks } from "./taskOrigin";
import { toPlaceLine, unplaced } from "./toPlace";
import { recordLeftovers } from "./streak";
import { dueRoutines, runKey, type RoutineName } from "./schedule";
import { feedsDownLabels, feedsUnavailable } from "./icalFeeds";
import { addDays, localToMs, msToLocal, todayLocal, userTimeZone } from "./time";

/** Fuseau de l'utilisateur, ou le fuseau par défaut. */
const tzOf = (ctx: Ctx) => userTimeZone(ctx.profile.timezone);

/** To-do du jour : les tâches prévues aujourd'hui + les rendez-vous, dans l'ordre. */
export async function todayPlan(ctx: Ctx, now = Date.now(), today = todayLocal(now, tzOf(ctx))) {
  const tz = tzOf(ctx);
  const from = localToMs(today, "00:00", tz);
  const to = localToMs(addDays(today, 1), "00:00", tz);
  const [open, busy] = await Promise.all([openTasks(ctx), loadBusy(ctx, now)]);
  const doneToday = unwrap<TaskRow[]>(
    await db()
      .from("tasks")
      .select("*")
      .eq("owner", ctx.userId)
      .eq("status", "done")
      .gte("scheduled_start", new Date(from).toISOString())
      .lt("scheduled_start", new Date(to).toISOString()),
  );
  const all = [...open, ...doneToday];
  const taskIds = new Set(all.map((t) => t.id));
  const todays = all.filter((t) => t.scheduled_start && Date.parse(t.scheduled_start) >= from && Date.parse(t.scheduled_start) < to);
  const events = busy.filter((b) => b.kind !== "plan" && b.start < to && b.end > from && !taskIds.has(b.id));
  return {
    date: today,
    googleConnected: !!ctx.google,
    /** Au moins un agenda relié (Google, iCloud ou Outlook, ELIO-26) : loadBusy a déjà lu les comptes. Dans le doute (base en panne), l'app n'en propose pas. */
    calendarConnected: !!ctx.google || !!ctx.calendars?.length || !!ctx.calendarsUnread,
    /** Un lien iCal n'a pas répondu : ses événements manquent à la liste (ELIO-38). Gardé pour les anciennes apps. */
    schoolUnavailable: !!ctx.feedsDown?.length,
    /** Noms des liens iCal qui n'ont pas répondu (« École », « Gym »…, ELIO-52). */
    unavailableFeeds: feedsDownLabels(ctx),
    tasks: todays
      .map((t) => ({
        id: t.id,
        title: t.title,
        time: msToLocal(Date.parse(t.scheduled_start!), tz).time,
        durationMin: t.duration_min,
        done: t.status === "done",
        // Report du soir (ELIO-59) : « déplacé par Elio » et le jour d'origine (« hier », « le 20 »).
        ...taskMarks(t, tz),
      }))
      .sort((a, b) => a.time.localeCompare(b.time)),
    events: events
      .sort((a, b) => a.start - b.start)
      // `start` (ms) : pour le train du brief (ELIO-55), même quand le rendez-vous a commencé la veille.
      .map((e) => ({
        title: e.title,
        time: msToLocal(e.start, tz).time,
        end: msToLocal(e.end, tz).time,
        kind: e.kind,
        start: e.start,
        ...(e.source ? { source: e.source } : {}),
      })),
    /** Tâches à faire sans créneau (ELIO-41) : pas de place trouvée ou aucun agenda relié. */
    toPlace: unplaced(open),
  };
}

async function forEachUser(job: (ctx: Ctx) => Promise<string>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const p of await connectedProfiles()) {
    try {
      out[p.user_id] = await job(await loadCtx(p.user_id, p));
    } catch (err) {
      console.error("routine failed", p.user_id, err);
      out[p.user_id] = `erreur : ${(err as Error).message}`;
    }
  }
  return out;
}

export const morningBriefAll = () => forEachUser((ctx) => morningBrief(ctx));
export const eveningRolloverAll = () => forEachUser((ctx) => eveningRollover(ctx));
export const birthdayCheckAll = () => forEachUser(async (ctx) => (await birthdayCheck(ctx)).join(", "));

export async function morningBrief(ctx: Ctx, now = Date.now(), today = todayLocal(now, tzOf(ctx))): Promise<string> {
  const plan = await todayPlan(ctx, now, today);
  const items = [...plan.events.map((e) => `${e.time} ${e.title}`), ...plan.tasks.map((t) => `${t.time} ${t.title}`)].sort();
  const hello = ctx.profile.first_name ? `Bonjour ${ctx.profile.first_name}` : "Bonjour";
  // Courrier (ELIO-18) : colis du jour et mails à voir. Un souci de Gmail ne bloque pas la to-do.
  const mail = await morningMail(ctx, today).catch((err) => {
    console.error("morning mail failed", ctx.userId, (err as Error).message);
    return [];
  });
  // Météo et train (ELIO-55) : chaque ligne est omise si son service ne répond pas.
  const extras = await briefExtras(ctx, plan.events.filter((e) => e.kind !== "flexible"), now);
  const down = feedsUnavailable(ctx);
  const toPlace = toPlaceLine(plan.toPlace.length);
  const body = [items.length ? items.join("\n") : "Rien de prévu aujourd'hui.", ...extras, ...(toPlace ? [toPlace] : []), ...(down ? [down] : []), ...mail].join("\n");
  await notify(ctx.userId, `${hello}, voici ta journée`, body, "/");
  return body;
}

/** Le soir (21 h par défaut) : ce qui n'est pas coché aujourd'hui est replanifié à partir de demain. */
export async function eveningRollover(ctx: Ctx, now = Date.now(), today = todayLocal(now, tzOf(ctx))): Promise<string> {
  const end = localToMs(addDays(today, 1), "00:00", tzOf(ctx));
  const tasks = await openTasks(ctx);
  const unfinished = tasks.filter((t) => t.scheduled_start && Date.parse(t.scheduled_start) < end);
  if (!unfinished.length) {
    await notify(ctx.userId, "Bilan du soir", "Tout est fait aujourd'hui. Bravo !", "/");
    return "rien à reporter";
  }
  const tomorrow = addDays(today, 1);
  // Avant le report : le jour garde la trace de ses tâches non faites (série, ELIO-42).
  await recordLeftovers(ctx, unfinished.map((t) => t.scheduled_start));
  // Agenda délié entre-temps : rien à déplacer, on le dit au lieu d'échouer à chaque tick.
  if (!(await calendarsOf(ctx)).primary) {
    const reason = noCalendarReason(ctx);
    // Base en panne : on échoue, le prochain tick réessaie.
    if (ctx.calendarsUnread) throw new Error(reason);
    await notify(ctx.userId, "Bilan du soir", reason, "/");
    return reason;
  }
  const state = { busy: await loadBusy(ctx, now), tasks };
  // Lit l'agenda aussi loin que les dates limites des tâches à reporter (ELIO-38).
  await coverTasks(ctx, state, unfinished.map((t) => ({ ...toFlex(t), earliest: tomorrow })), now, tomorrow);
  const moves = rollover(unfinished.map(toFlex), state.busy, ctx.settings, now, tomorrow);
  const lines = await applyMoves(ctx, moves, state, true);
  const down = feedsUnavailable(ctx);
  if (down) lines.push(down);
  await notify(ctx.userId, "Bilan du soir", lines.join("\n"), "/");
  return lines.join("\n");
}

/** Rappels : 14 jours avant et le jour J. Ni goûts ni idées cadeaux : l'écran verrouillé peut être vu par la personne. */
export async function birthdayCheck(ctx: Ctx, now = Date.now(), today = todayLocal(now, tzOf(ctx))): Promise<string[]> {
  const in14 = addDays(today, 14);
  const people = unwrap<Person[]>(await db().from("people").select("*").eq("owner", ctx.userId).not("birthday", "is", null));
  const sent: string[] = [];
  for (const p of people) {
    const md = p.birthday!.slice(-5); // "MM-DD"
    if (md === today.slice(5)) {
      await notify(ctx.userId, `Anniversaire de ${p.name}`, `C'est l'anniversaire de ${p.name} aujourd'hui.`, "/people");
      sent.push(`${p.name} (jour J)`);
    } else if (md === in14.slice(5)) {
      await notify(
        ctx.userId,
        `Anniversaire de ${p.name} dans 2 semaines`,
        `C'est le ${in14.slice(8)}.${in14.slice(5, 7)}. Tu veux lui préparer quelque chose ?`,
        "/people",
      );
      sent.push(`${p.name} (J-14)`);
    }
  }
  return sent;
}

/**
 * Une routine due : to-do du matin (avec les anniversaires) ou bilan du soir, pour le jour local donné.
 * Une fois la to-do envoyée, un échec des anniversaires ne fait pas échouer la routine :
 * sinon le tick suivant renverrait la to-do une deuxième fois.
 */
async function runRoutine(ctx: Ctx, routine: RoutineName, localDate: string, now: number): Promise<void> {
  if (routine === "evening") {
    await eveningRollover(ctx, now, localDate);
    return;
  }
  await morningBrief(ctx, now, localDate);
  try {
    await birthdayCheck(ctx, now, localDate);
  } catch (err) {
    console.error("birthday check failed", ctx.userId, localDate, err);
  }
}

/** Réserve la routine pour ce jour local. Faux si elle est déjà réservée (autre tick, ou déjà lancée). */
async function reserve(owner: string, routine: RoutineName, localDate: string): Promise<boolean> {
  const { error } = await db().from("routine_runs").insert({ owner, routine, local_date: localDate });
  if (!error) return true;
  if (error.code === "23505") return false; // violation de la contrainte unique
  throw new Error(error.message);
}

/** Retire la réservation après un échec, pour que le tick suivant réessaie (dans la fenêtre de rattrapage). */
async function release(owner: string, routine: RoutineName, localDate: string): Promise<void> {
  try {
    unwrap(await db().from("routine_runs").delete().eq("owner", owner).eq("routine", routine).eq("local_date", localDate));
  } catch (err) {
    // La routine ne sera pas réessayée aujourd'hui : on le signale sans bloquer les autres utilisateurs.
    console.error("routine release failed", owner, routine, localDate, err);
  }
}

/** Comptes chargés par page (le filtre « in » sur routine_runs passe dans l'URL : pas plus de 100). */
export const TICK_PAGE_SIZE = 100;
/** Comptes traités en parallèle. */
export const TICK_CONCURRENCY = 5;
/**
 * Au-delà, le tick ne commence plus de nouveaux comptes (la route a maxDuration = 300 s) : il reste de quoi
 * finir les comptes en cours et lire les reçus Expo. Les comptes restants passent au tick suivant.
 */
export const TICK_BUDGET_MS = 240_000;

/** Bilan d'un tick. Que des compteurs : la réponse finit dans les logs publics de GitHub Actions. */
export type TickReport = {
  ran: number;
  failed: number;
  /** Temps écoulé avant la fin de la liste : les comptes restants seront vus au tick suivant. */
  incomplete: boolean;
  receipts: ReceiptsReport | null;
};

export type TickOptions = { budgetMs?: number; pageSize?: number; concurrency?: number; clock?: () => number };

/** Routines déjà lancées (ou réservées) pour ces comptes depuis `since`, par compte. */
async function runsOf(owners: string[], since: string): Promise<Map<string, Set<string>>> {
  const runs = unwrap<{ owner: string; routine: RoutineName; local_date: string }[]>(
    await db().from("routine_runs").select("owner, routine, local_date").in("owner", owners).gte("local_date", since),
  );
  const ran = new Map<string, Set<string>>();
  for (const r of runs) {
    if (!ran.has(r.owner)) ran.set(r.owner, new Set());
    ran.get(r.owner)!.add(runKey(r.routine, r.local_date));
  }
  return ran;
}

/** Lance les routines dues d'un compte. La réservation passe avant l'envoi ; un échec la retire. */
async function runDue(p: Profile, ran: Set<string>, now: number, report: TickReport): Promise<void> {
  for (const { routine, localDate } of dueRoutines(now, p, ran)) {
    try {
      if (!(await reserve(p.user_id, routine, localDate))) continue;
    } catch (err) {
      console.error("routine reservation failed", p.user_id, routine, localDate, err);
      report.failed++;
      continue;
    }
    try {
      await runRoutine(await loadCtx(p.user_id, p), routine, localDate, now);
      report.ran++;
    } catch (err) {
      console.error("routine failed", p.user_id, routine, localDate, err);
      report.failed++;
      await release(p.user_id, routine, localDate);
    }
  }
}

/**
 * Tick (toutes les 15 min) : pour chaque compte actif (agenda relié ou introduction faite), lance les routines dont
 * l'heure locale vient de passer. La ligne de routine_runs est insérée avant de lancer : jamais deux fois
 * le même jour. Si la routine échoue, la réservation est retirée pour que le tick suivant réessaie.
 *
 * Les comptes sont lus par pages et traités par petits groupes. Passé le budget de temps, le tick
 * s'arrête proprement entre deux groupes : le suivant reprend naturellement, car les comptes déjà servis
 * n'ont plus rien de dû (routine_runs) et sont passés en quelques millisecondes.
 * Enfin, il lit les reçus des notifications envoyées il y a au moins 15 min.
 */
export async function tick(now = Date.now(), opts: TickOptions = {}): Promise<TickReport> {
  const clock = opts.clock ?? Date.now;
  const deadline = clock() + (opts.budgetMs ?? TICK_BUDGET_MS);
  const pageSize = opts.pageSize ?? TICK_PAGE_SIZE;
  const concurrency = opts.concurrency ?? TICK_CONCURRENCY;
  // Les jours locaux concernés vont au plus d'avant-hier à demain (UTC), quel que soit le fuseau.
  const since = addDays(new Date(now).toISOString().slice(0, 10), -2);
  const report: TickReport = { ran: 0, failed: 0, incomplete: false, receipts: null };

  let after: string | null = null;
  pages: for (;;) {
    if (clock() >= deadline) {
      report.incomplete = true;
      break;
    }
    const page = await connectedProfilesPage(after, pageSize);
    if (!page.length) break;
    const ran = await runsOf(page.map((p) => p.user_id), since);
    for (let i = 0; i < page.length; i += concurrency) {
      if (clock() >= deadline) {
        report.incomplete = true;
        break pages;
      }
      const group = page.slice(i, i + concurrency);
      await Promise.all(group.map((p) => runDue(p, ran.get(p.user_id) ?? new Set(), now, report)));
    }
    if (page.length < pageSize) break;
    after = page[page.length - 1].user_id;
  }

  try {
    report.receipts = await checkReceipts(now);
  } catch (err) {
    console.error("expo receipts failed", err);
  }
  return report;
}
