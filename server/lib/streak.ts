// La série de jours tenus (ELIO-42) : lecture en base, et trace des jours finis avec des tâches non faites.

import { db, unwrap } from "./db";
import type { Ctx } from "./orchestrator";
import { computeStreak, isoWeekday, type Streak } from "./streak-core";
import { addDays, localToMs, msToLocal, todayLocal, userTimeZone } from "./time";

const isRest = (ctx: Ctx, day: string) => (ctx.settings.restDays ?? []).includes(isoWeekday(day));

/** La soirée n'est pas finie avant 4 h du matin (même règle que la fonction SQL streak_done_days). */
const GRACE_MS = 4 * 3600_000;
const graceDay = (now: number, tz: string) => todayLocal(now - GRACE_MS, tz);

/** Lignes lues par requête (limite de l'API Supabase). */
const PAGE = 1000;

/** Tous les jours finis avec des tâches non faites, par pages. */
async function leftoverDays(owner: string): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  for (let from = 0; ; from += PAGE) {
    const rows = unwrap<{ day: string; rest: boolean }[]>(
      await db().from("streak_days").select("day, rest").eq("owner", owner).order("day").range(from, from + PAGE - 1),
    );
    for (const r of rows) out.set(r.day, r.rest);
    if (rows.length < PAGE) return out;
  }
}

export async function loadStreak(ctx: Ctx, now = Date.now()): Promise<Streak> {
  const tz = userTimeZone(ctx.profile.timezone);
  const today = todayLocal(now, tz);
  const grace = graceDay(now, tz);
  const tomorrow = localToMs(addDays(today, 1), "00:00", tz);
  const [done, leftover, open] = await Promise.all([
    db().rpc("streak_done_days", { p_owner: ctx.userId, p_tz: tz }).then((r) => unwrap<string[] | null>(r) ?? []),
    leftoverDays(ctx.userId),
    db()
      .from("tasks")
      .select("scheduled_start")
      .eq("owner", ctx.userId)
      .eq("status", "todo")
      .lt("scheduled_start", new Date(tomorrow).toISOString())
      .then((r) => unwrap<{ scheduled_start: string }[]>(r)),
  ]);

  // Sans bilan du soir (compte sans Google, tick manqué), une tâche non faite garde sa date passée : même information.
  let openToday = false;
  const past = new Set<string>();
  for (const { scheduled_start } of open) {
    const day = msToLocal(Date.parse(scheduled_start), tz).date;
    if (day === today) openToday = true;
    else if (!leftover.has(day)) {
      leftover.set(day, isRest(ctx, day));
      if (day < grace) past.add(day);
    }
  }
  // Ces jours sont finis : on les note, sinon cocher ou déplacer la vieille tâche plus tard réécrirait le passé.
  await saveLeftovers(ctx, past);
  return computeStreak({ today, done, leftover, openToday, graceDay: grace });
}

/**
 * Avant que des tâches non faites changent de jour (bilan du soir), retient les jours où elles étaient prévues.
 * La série est un plus : un échec est signalé mais ne bloque jamais le bilan.
 */
export async function recordLeftovers(ctx: Ctx, starts: (string | null)[]): Promise<void> {
  const tz = userTimeZone(ctx.profile.timezone);
  await saveLeftovers(ctx, new Set(starts.filter((s) => s !== null).map((s) => msToLocal(Date.parse(s), tz).date)));
}

/** Une vieille tâche cochée en retard : son jour prévu s'était bien fini sans elle. */
export async function recordLateDone(ctx: Ctx, start: string | null, now = Date.now()): Promise<void> {
  const tz = userTimeZone(ctx.profile.timezone);
  if (start && msToLocal(Date.parse(start), tz).date < graceDay(now, tz)) await recordLeftovers(ctx, [start]);
}

async function saveLeftovers(ctx: Ctx, days: ReadonlySet<string>): Promise<void> {
  if (!days.size) return;
  try {
    const rows = [...days].map((day) => ({ owner: ctx.userId, day, rest: isRest(ctx, day) }));
    unwrap(await db().from("streak_days").upsert(rows, { onConflict: "owner,day", ignoreDuplicates: true }).select("day"));
  } catch (err) {
    console.error("streak leftovers not saved", ctx.userId, (err as Error).message);
  }
}
