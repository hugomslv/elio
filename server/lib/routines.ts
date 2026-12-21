// Ce qui tourne tout seul, pour chaque utilisateur : to-do du matin, bilan du soir, rappels d'anniversaire.

import { connectedProfiles, db, unwrap, type Person, type TaskRow } from "./db";
import { notify } from "./push";
import { applyMoves, loadBusy, loadCtx, openTasks, toFlex, type Ctx } from "./orchestrator";
import { rollover } from "./planner";
import { addDays, localToMs, msToLocal, todayLocal } from "./time";

/** To-do du jour : les tâches prévues aujourd'hui + les rendez-vous, dans l'ordre. */
export async function todayPlan(ctx: Ctx, now = Date.now()) {
  const today = todayLocal(now);
  const from = localToMs(today, "00:00");
  const to = localToMs(addDays(today, 1), "00:00");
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
        time: msToLocal(Date.parse(t.scheduled_start!)).time,
        durationMin: t.duration_min,
        done: t.status === "done",
      }))
      .sort((a, b) => a.time.localeCompare(b.time)),
    events: events
      .sort((a, b) => a.start - b.start)
      .map((e) => ({ title: e.title, time: msToLocal(e.start).time, end: msToLocal(e.end).time, kind: e.kind })),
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

export async function morningBrief(ctx: Ctx, now = Date.now()): Promise<string> {
  const plan = await todayPlan(ctx, now);
  const items = [...plan.events.map((e) => `${e.time} ${e.title}`), ...plan.tasks.map((t) => `${t.time} ${t.title}`)].sort();
  const hello = ctx.profile.first_name ? `Bonjour ${ctx.profile.first_name}` : "Bonjour";
  const body = items.length ? items.join("\n") : "Rien de prévu aujourd'hui.";
  await notify(ctx.userId, `${hello}, voici ta journée`, body, "/");
  return body;
}

/** 21 h : ce qui n'est pas coché aujourd'hui est replanifié à partir de demain. */
export async function eveningRollover(ctx: Ctx, now = Date.now()): Promise<string> {
  const today = todayLocal(now);
  const end = localToMs(addDays(today, 1), "00:00");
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
export async function birthdayCheck(ctx: Ctx, now = Date.now()): Promise<string[]> {
  const today = todayLocal(now);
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
