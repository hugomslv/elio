// Mode « demander avant de déplacer » : on garde les propositions d'Elio et on les applique sur un « oui ».

import { db, unwrap } from "./db";
import { PENDING_TTL_MS, parseConsent, proposalText, stillFree } from "./moveConsent";
import { applyMoves, loadBusy, openTasks, toFlex, type Ctx, type State } from "./orchestrator";
import { fitsDuringSchool, type Move } from "./planner";

type PendingRow = { id: string; task_id: string; title: string; new_start: string; new_end: string };

/** Au lieu de déplacer, Elio garde les déplacements et pose la question. Les cas sans solution sont signalés tout de suite. */
export async function proposeMoves(ctx: Ctx, moves: Move[], state: State): Promise<string[]> {
  const out = await applyMoves(ctx, moves.filter((m) => m.kind === "needs_user"), state);
  const moved = moves.filter((m) => m.kind === "moved");
  if (!moved.length) return out;
  unwrap(
    await db()
      .from("pending_moves")
      .insert(
        moved.map((m) => ({
          owner: ctx.userId,
          task_id: m.taskId,
          title: m.title,
          new_start: new Date(m.to.start).toISOString(),
          new_end: new Date(m.to.end).toISOString(),
        })),
      )
      .select(),
  );
  out.push(proposalText(moved.map((m) => ({ title: m.title, start: m.to.start }))));
  return out;
}

/**
 * Si le message répond à une proposition en attente, l'applique (oui) ou l'annule (non) et renvoie la réponse.
 * Sinon renvoie null : les propositions non confirmées sont abandonnées, Claude traite le message normalement.
 */
export async function answerPendingMoves(ctx: Ctx, text: string, now: number): Promise<string | null> {
  const answer = parseConsent(text);
  let rows: PendingRow[];
  try {
    rows = await takePending(ctx, answer !== null, now);
  } catch (err) {
    // Table absente (migration 005 pas encore appliquée) ou base indisponible : le chat doit continuer à marcher.
    console.error("pending_moves", err);
    return null;
  }
  if (!answer || !rows.length) return null;

  if (answer === "no") {
    return rows.length === 1 ? `D'accord, « ${rows[0].title} » reste où elle est.` : "D'accord, je ne déplace rien.";
  }

  // Un créneau proposé peut tomber loin (date limite à plusieurs semaines, ELIO-38) : l'agenda est lu jusque-là.
  const lastEnd = Math.max(...rows.map((r) => Date.parse(r.new_end)));
  const [tasks, busy] = await Promise.all([openTasks(ctx), loadBusy(ctx, now, lastEnd + 86_400_000)]);
  const state: State = { tasks, busy };
  const out: string[] = [];
  for (const row of rows) {
    const task = tasks.find((t) => t.id === row.task_id);
    if (!task) continue; // terminée ou supprimée entre-temps
    const to = { start: Date.parse(row.new_start), end: Date.parse(row.new_end) };
    if (!stillFree(to, state.busy, task.id, fitsDuringSchool(toFlex(task), ctx.settings))) {
      out.push(`Le créneau prévu pour « ${row.title} » n'est plus libre. Dis-moi quand la placer.`);
      continue;
    }
    out.push(...(await applyMoves(ctx, [{ kind: "moved", taskId: task.id, title: row.title, from: null, to }], state)));
  }
  return out.join("\n") || "Ces tâches ne sont plus à faire : rien à déplacer.";
}

/** Retire toutes les propositions de l'utilisateur et renvoie celles encore valables si on en a besoin. */
async function takePending(ctx: Ctx, wanted: boolean, now: number): Promise<PendingRow[]> {
  const rows = wanted
    ? unwrap<PendingRow[]>(
        await db()
          .from("pending_moves")
          .select("id, task_id, title, new_start, new_end")
          .eq("owner", ctx.userId)
          .gte("created_at", new Date(now - PENDING_TTL_MS).toISOString())
          .order("created_at"),
      )
    : [];
  unwrap(await db().from("pending_moves").delete().eq("owner", ctx.userId).select("id"));
  return rows;
}
