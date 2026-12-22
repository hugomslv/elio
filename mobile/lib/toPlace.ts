// Liste « À placer » de l'écran Aujourd'hui (ELIO-41) : tâches qu'Elio n'a pas pu mettre dans l'agenda.

import { formatDuration, frenchDayMonth } from "./format";
import { daysUntil } from "./mailFormat";
import type { ToPlaceTask } from "./types";

/** Échéance lisible : « pour aujourd'hui », « pour demain », « pour le 25 décembre », « échéance passée ». */
export function deadlineLabel(deadline: string | null, today: string): string | null {
  const n = daysUntil(deadline, today);
  if (n === null) return null;
  if (n < 0) return "échéance passée";
  if (n === 0) return "pour aujourd'hui";
  if (n === 1) return "pour demain";
  return `pour le ${frenchDayMonth(deadline!)}`;
}

/** Ligne sous le titre : durée, puis échéance éventuelle (« 1 h 30 · pour demain »). */
export function toPlaceMeta(t: Pick<ToPlaceTask, "durationMin" | "deadline">, today: string): string {
  return [formatDuration(t.durationMin), deadlineLabel(t.deadline, today)].filter(Boolean).join(" · ");
}

/** Les tâches encore affichées : celles qu'on vient de cocher ou supprimer disparaissent tout de suite. */
export function visibleToPlace(tasks: ToPlaceTask[] | undefined, hidden: ReadonlySet<string>): ToPlaceTask[] {
  return (tasks ?? []).filter((t) => !hidden.has(t.id));
}
