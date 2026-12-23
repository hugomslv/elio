// Messages à envoyer (ELIO-62) : lecture, création et suppression en base. Les règles sont dans plannedMessages-core.ts.

import { db, unwrap } from "./db";
import type { Action } from "./interpret";
import { pickTarget, Refusal } from "./itemActions";
import { validDate, type Ctx, type State } from "./orchestrator";
import { cleanPlan, upcoming, whenLabel, type PlannedMessage, type Upcoming } from "./plannedMessages-core";
import { msToLocal, userTimeZone } from "./time";

/** Au-delà, la liste n'est plus lisible et le contexte envoyé à Claude grossit. */
const MAX_PLANNED = 30;

const localNow = (ctx: Ctx, now: number) => msToLocal(now, userTimeZone(ctx.profile.timezone));

/** Les messages encore à venir (un envoi unique passé n'est plus montré). */
export async function listPlanned(ctx: Ctx, now = Date.now()): Promise<PlannedMessage[]> {
  const rows = unwrap<PlannedMessage[]>(
    await db().from("planned_messages").select("id, to_name, weekdays, on_date, at_time, texts").eq("owner", ctx.userId).order("created_at"),
  );
  const at = localNow(ctx, now);
  return rows.filter((m) => upcoming(m, at).length > 0);
}

/** Pour le contexte de Claude : une panne ici (migration 023 absente) ne bloque pas le message. */
export async function plannedOrNone(ctx: Ctx, now: number): Promise<PlannedMessage[]> {
  return listPlanned(ctx, now).catch((err) => {
    console.error("planned_messages", (err as Error).message);
    return [];
  });
}

export type PlannedView = { id: string; to: string; when: string; time: string; upcoming: Upcoming[] };

export async function plannedViews(ctx: Ctx, now = Date.now()): Promise<PlannedView[]> {
  const at = localNow(ctx, now);
  return (await listPlanned(ctx, now)).map((m) => ({ id: m.id, to: m.to_name, when: whenLabel(m), time: m.at_time, upcoming: upcoming(m, at) }));
}

/** Faux si le message n'existe pas (ou n'est pas à cet utilisateur). */
export async function deletePlanned(ctx: Ctx, id: string): Promise<boolean> {
  return unwrap<{ id: string }[]>(await db().from("planned_messages").delete().eq("id", id).eq("owner", ctx.userId).select("id")).length > 0;
}

export const NO_PLANNING = "Je ne prépare pas de message à partir d'un mail ou d'un contenu partagé : dis-le-moi directement si tu veux le faire.";

export async function planMessage(ctx: Ctx, a: Extract<Action, { type: "plan_message" }>, state: State, now: number): Promise<string> {
  if (!state.targets) throw new Refusal(NO_PLANNING);
  const at = localNow(ctx, now);
  const draft = cleanPlan(a, at, validDate);
  if ("error" in draft) throw new Refusal(draft.error);

  const old = a.replaces ? pickTarget(state.targets, [a.replaces]) : null;
  if (old && old.kind !== "message") throw new Refusal("Je ne retrouve pas le message à changer. Tu peux me redire à qui il est destiné ?");
  if (old) {
    unwrap(await db().from("planned_messages").update(draft).eq("id", old.message.id).eq("owner", ctx.userId).select("id"));
    Object.assign(old.message, draft);
  } else {
    if ((await listPlanned(ctx, now)).length >= MAX_PLANNED) throw new Refusal(`Tu as déjà ${MAX_PLANNED} messages prévus. Supprimes-en un d'abord.`);
    unwrap(await db().from("planned_messages").insert({ owner: ctx.userId, ...draft }).select("id"));
  }
  const next = upcoming(draft, at)[0];
  return [
    `${old ? "C'est changé" : "C'est prévu"} : message à ${draft.to_name}, ${whenLabel(draft)}.`,
    `Le prochain : « ${next.text} »`,
    "À l'heure dite, touche ma notif : WhatsApp s'ouvre avec le texte prêt, et tu appuies sur Envoyer.",
  ].join("\n");
}
