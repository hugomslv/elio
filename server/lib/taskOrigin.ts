// Tâches reportées par Elio (ELIO-58) : l'étiquette « hier » / « le 20 » de la to-do et la marque
// « déplacé par Elio » de l'Agenda. Pur : aucun réseau.
//
// Sans nouvelle colonne, le jour d'origine est gardé dans tasks.earliest (« pas avant ») au premier report
// du soir : ce jour est alors passé, le planificateur ignore un « pas avant » passé (planner.ts, findSlot),
// la contrainte de départ ne change donc rien à la suite. postpone_count > 0 dit que le report a eu lieu.

import type { TaskRow } from "./db";
import { msToLocal } from "./time";

type Reported = Pick<TaskRow, "postpone_count" | "scheduled_start" | "earliest">;

/**
 * Au report du soir : le jour d'origine à retenir (celui où la tâche était prévue), seulement au premier report.
 * null si la tâche a déjà été reportée (son origine est déjà retenue) ou n'avait pas de créneau.
 */
export function originOnRollover(task: Reported, tz: string): string | null {
  if (task.postpone_count > 0 || !task.scheduled_start) return null;
  return msToLocal(Date.parse(task.scheduled_start), tz).date;
}

/** Ce que l'app affiche d'une tâche : déplacée par le report du soir, et depuis quel jour (« AAAA-MM-JJ »). */
export type TaskMarks = { movedByElio: boolean; from: string | null };

export function taskMarks(task: Reported, tz: string): TaskMarks {
  const movedByElio = task.postpone_count > 0;
  const day = task.scheduled_start ? msToLocal(Date.parse(task.scheduled_start), tz).date : null;
  // Une tâche reportée avant ELIO-58 n'a pas d'origine retenue : pas d'étiquette (ou, si elle avait un « pas avant »,
  // ce jour-là, le premier où elle pouvait être faite).
  const from = movedByElio && task.earliest && day && task.earliest < day ? task.earliest : null;
  return { movedByElio, from };
}
