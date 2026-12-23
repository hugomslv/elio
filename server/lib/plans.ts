// Projets (ELIO-58) côté base : lire, créer, modifier, et la note qui va avec.

import { db, unwrap } from "./db";
import type { Action } from "./interpret";
import { Refusal } from "./itemActions";
import { createNote, updateNote } from "./notes";
import { loadBusy, makeRoom, upsertPerson, validDate, type Ctx, type State } from "./orchestrator";
import { overlaps, type Interval } from "./planner";
import { budgetLine, cleanBudget, datesOf, daysBetween, MAX_PLAN_DAYS, mergeNote, planBusy, planNoteBlock, savingAdvice, type PlanRow } from "./plans-core";
import { addDays, todayLocal } from "./time";

type PlanAction = Extract<Action, { type: "plan" }>;

/** Projets en cours ou à venir, lus une fois par requête. En cas de panne, Elio continue sans eux. */
export async function activePlans(ctx: Ctx, now: number): Promise<PlanRow[]> {
  if (ctx.plans) return ctx.plans;
  try {
    ctx.plans = unwrap<PlanRow[]>(
      await db()
        .from("plans")
        .select("*")
        .eq("owner", ctx.userId)
        .in("status", ["maybe", "confirmed"])
        .or(`ends_on.is.null,ends_on.gt.${addDays(todayLocal(now), -1)}`)
        .order("created_at")
        .limit(20),
    );
  } catch (err) {
    console.error("plans", (err as Error).message);
    return [];
  }
  return ctx.plans;
}

/** Projets qui touchent ces jours (bornes incluses), pour l'écran Agenda. */
export async function plansBetween(ctx: Ctx, from: string, to: string): Promise<PlanRow[]> {
  try {
    return unwrap<PlanRow[]>(
      await db()
        .from("plans")
        .select("*")
        .eq("owner", ctx.userId)
        .in("status", ["maybe", "confirmed"])
        .lte("starts_on", to)
        .gte("ends_on", from)
        .order("starts_on"),
    );
  } catch (err) {
    console.error("plans", (err as Error).message);
    return [];
  }
}

export const planRef = (i: number) => `P${i + 1}`;

/** Le projet daté qui occupe déjà ce créneau. */
export function planAt(plans: PlanRow[], slot: Interval, exceptId?: string): PlanRow | undefined {
  return plans.find((p) => {
    const b = p.id === exceptId ? null : planBusy(p);
    return !!b && overlaps(b, slot);
  });
}

/** « Tu as déjà prévu… » : Elio ne range rien et demande. */
export function planTaken(p: PlanRow, title: string): Refusal {
  const unsure = p.status === "maybe" ? " (pas encore sûr)" : "";
  return new Refusal(`Tu as déjà prévu « ${p.title} » ${datesOf(p)}${unsure}. Je n'ai pas noté « ${title} » : je l'ajoute quand même ?`);
}

export async function savePlan(ctx: Ctx, a: PlanAction, state: State, now: number): Promise<string> {
  const plans = await activePlans(ctx, now);
  // Base illisible : mieux vaut le dire que créer un doublon.
  if (!ctx.plans) throw new Error("je n'arrive pas à lire tes projets");
  const wanted = a.ref.trim().toUpperCase();
  const before = wanted ? plans.find((_, i) => planRef(i) === wanted) : undefined;
  if (wanted && !before) throw new Refusal("Je ne retrouve pas de quel projet tu parles. Tu peux me redonner son nom ?");

  const today = todayLocal(now);
  const title = a.title.trim() || before?.title;
  if (!title) throw new Refusal("Comment je l'appelle, ce projet ?");
  const [starts_on, ends_on] = readDates(a, before, today);
  const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
  const gone = (name: string) => a.removePeople.some((r) => same(r, name));
  const kept = (before?.people ?? []).filter((n) => !gone(n));
  const people = [...kept];
  for (const raw of a.people) {
    const name = raw.trim();
    if (name && !gone(name) && !people.some((p) => same(p, name))) people.push(name);
  }
  const items = a.budget.length ? cleanBudget(a.budget) : (before?.budget?.items ?? []);
  const status = a.status === "unchanged" ? (before?.status ?? "maybe") : a.status;
  const next = {
    title,
    status,
    starts_on,
    ends_on,
    place: a.place.trim() || before?.place || null,
    people,
    budget: items.length ? { items, saving: savingAdvice(items, today, starts_on) } : null,
  };

  const slot = planBusy({ ...next, id: before?.id ?? "", note_id: null });
  const datesChanged = starts_on !== (before?.starts_on ?? null) || ends_on !== (before?.ends_on ?? null);
  if (slot && datesChanged && !a.duringPlan) {
    const taken = planAt(plans, slot, before?.id);
    if (taken) throw planTaken(taken, title);
  }

  // Les fiches d'abord : la note les relie par leur nom.
  for (const name of people) if (!kept.includes(name)) await upsertPerson(ctx, { name });

  const row = before
    ? unwrap<PlanRow>(
        await db().from("plans").update({ ...next, updated_at: new Date(now).toISOString() }).eq("id", before.id).eq("owner", ctx.userId).select().single(),
      )
    : unwrap<PlanRow>(await db().from("plans").insert({ owner: ctx.userId, ...next }).select().single());
  // Un projet annulé garde sa place pendant la requête, pour que les réf. P1, P2… ne se décalent pas.
  ctx.plans = before ? plans.map((p) => (p.id === before.id ? row : p)) : [...plans, row];
  await writeNote(ctx, before, row);

  const id = `plan:${row.id}`;
  state.busy = state.busy.filter((b) => b.id !== id);
  const out: string[] = [summary(row, before, a.budget.length > 0)];
  if (slot && datesChanged) {
    // L'agenda n'est lu que sur quelques semaines : le lire jusqu'au départ pour voir ce qui y est déjà.
    const seen = (await loadBusy(ctx, now, slot.end)).filter((b) => b.kind === "fixed" && overlaps(b, slot));
    const titles = [...new Set(seen.map((b) => b.title))];
    if (titles.length) out.push(`Attention, tu as déjà à ces dates : ${titles.join(", ")}.`);
    out.push(...(await makeRoom(ctx, slot, state, now)));
  }
  if (slot) state.busy.push({ ...slot, id });
  return out.join("\n");
}

/** Dates demandées, sinon celles d'avant. Un seul jour donné : le séjour dure ce jour-là. */
function readDates(a: PlanAction, before: PlanRow | undefined, today: string): [string | null, string | null] {
  const start = validDate(a.start || null);
  const end = validDate(a.end || null);
  if ((a.start && !start) || (a.end && !end)) throw new Refusal("Je n'ai pas compris les dates. C'est du combien au combien ?");
  const from = start ?? before?.starts_on ?? end;
  if (!from) return [null, null];
  // Seul le départ change : on garde la durée.
  const length = before?.starts_on && before.ends_on ? daysBetween(before.starts_on, before.ends_on) : 0;
  const to = end ?? (start ? addDays(start, length) : (before?.ends_on ?? from));
  if (to < from) throw new Refusal("La fin tombe avant le début. C'est du combien au combien ?");
  if ((start || end) && to < today) throw new Refusal("Ces dates sont déjà passées. C'est du combien au combien ?");
  if (daysBetween(from, to) >= MAX_PLAN_DAYS) throw new Refusal(`Je ne peux pas bloquer plus de ${MAX_PLAN_DAYS} jours d'un coup. Tu me donnes des dates plus courtes ?`);
  return [from, to];
}

async function writeNote(ctx: Ctx, before: PlanRow | undefined, row: PlanRow): Promise<void> {
  try {
    if (before && row.note_id) {
      const note = unwrap<{ text: string } | null>(await db().from("notes").select("text").eq("id", row.note_id).eq("owner", ctx.userId).maybeSingle());
      if (note && (await updateNote(ctx, row.note_id, { text: mergeNote(note.text, before, row) }))) return;
    }
    const note = await createNote(ctx, planNoteBlock(row), ["projet"], row.title);
    unwrap(await db().from("plans").update({ note_id: note.id }).eq("id", row.id).eq("owner", ctx.userId).select("id"));
    row.note_id = note.id;
  } catch (err) {
    // Le projet est enregistré et bloque ses dates : une note en panne ne doit pas faire croire le contraire.
    console.error("plan note", (err as Error).message);
  }
}

function summary(p: PlanRow, before: PlanRow | undefined, newBudget: boolean): string {
  if (p.status === "cancelled") return `« ${p.title} » est annulé${p.starts_on ? ", ces dates sont de nouveau libres" : ""}.`;
  const dates = datesOf(p);
  const who = p.people.length ? ` avec ${p.people.join(", ")}` : "";
  const state = p.status === "confirmed" ? "confirmé" : "pas encore sûr";
  const lines = [`« ${p.title} »${dates ? ` ${dates}` : ""}${who} : ${state}${dates && !before ? ", je garde ces dates" : ""}.`];
  if (!dates) lines.push("Il me manque les dates pour les bloquer : c'est du combien au combien ?");
  if (newBudget && p.budget) lines.push(budgetLine(p.budget));
  return lines.join("\n");
}
