// Ce qui tourne tout seul, pour chaque utilisateur : to-do du matin, bilan du soir, rappels d'anniversaire.
// Tout se calcule dans le fuseau de l'utilisateur (profiles.timezone).

import { connectedProfiles, db, unwrap, type Person, type TaskRow } from "./db";
import { morningMail } from "./mail";
import { notify } from "./push";
import { applyMoves, loadBusy, loadCtx, openTasks, toFlex, type Ctx } from "./orchestrator";
import { rollover } from "./planner";
import { dueRoutines, runKey, type RoutineName } from "./schedule";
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
  const events = busy.filter((b) => b.start < to && b.end > from && !taskIds.has(b.id));
  return {
    date: today,
    googleConnected: !!ctx.google,
    tasks: todays
      .map((t) => ({
        id: t.id,
        title: t.title,
        time: msToLocal(Date.parse(t.scheduled_start!), tz).time,
        durationMin: t.duration_min,
        done: t.status === "done",
      }))
      .sort((a, b) => a.time.localeCompare(b.time)),
    events: events
      .sort((a, b) => a.start - b.start)
      .map((e) => ({ title: e.title, time: msToLocal(e.start, tz).time, end: msToLocal(e.end, tz).time, kind: e.kind })),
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
  const body = [items.length ? items.join("\n") : "Rien de prévu aujourd'hui.", ...mail].join("\n");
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
  const state = { busy: await loadBusy(ctx, now), tasks };
  const moves = rollover(unfinished.map(toFlex), state.busy, ctx.settings, now, addDays(today, 1));
  const lines = await applyMoves(ctx, moves, state, true);
  await notify(ctx.userId, "Bilan du soir", lines.join("\n"), "/");
  return lines.join("\n");
}

/** Rappels : 14 jours avant (goûts et idées cadeaux) et le jour J. */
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
      const likes = p.interests.length ? ` ${p.name} aime : ${p.interests.join(", ")}.` : "";
      const gifts = p.gift_ideas.length ? ` Idées : ${p.gift_ideas.join(", ")}.` : "";
      await notify(
        ctx.userId,
        `Anniversaire de ${p.name} dans 2 semaines`,
        `Le ${in14.slice(8)}.${in14.slice(5, 7)}, c'est l'anniversaire de ${p.name}.${likes}${gifts} Tu veux lui offrir quelque chose ?`,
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

/** Bilan d'un tick. Que des compteurs : la réponse finit dans les logs publics de GitHub Actions. */
export type TickReport = { ran: number; failed: number };

/**
 * Tick (toutes les 15 min) : pour chaque utilisateur connecté à Google, lance les routines dont
 * l'heure locale vient de passer. La ligne de routine_runs est insérée avant de lancer : jamais deux fois
 * le même jour. Si la routine échoue, la réservation est retirée pour que le tick suivant réessaie.
 */
export async function tick(now = Date.now()): Promise<TickReport> {
  const profiles = await connectedProfiles();
  // Les jours locaux concernés vont au plus d'avant-hier à demain (UTC), quel que soit le fuseau.
  const since = addDays(new Date(now).toISOString().slice(0, 10), -2);
  const runs = unwrap<{ owner: string; routine: RoutineName; local_date: string }[]>(
    await db().from("routine_runs").select("owner, routine, local_date").gte("local_date", since),
  );
  const ran = new Map<string, Set<string>>();
  for (const r of runs) {
    if (!ran.has(r.owner)) ran.set(r.owner, new Set());
    ran.get(r.owner)!.add(runKey(r.routine, r.local_date));
  }

  const report: TickReport = { ran: 0, failed: 0 };
  for (const p of profiles) {
    for (const { routine, localDate } of dueRoutines(now, p, ran.get(p.user_id) ?? new Set())) {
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
  return report;
}
