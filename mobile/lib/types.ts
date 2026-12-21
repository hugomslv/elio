// Formes des réponses de l'API serveur (voir server/lib/routines.ts et server/lib/db.ts).

export type EventKind = "fixed" | "school" | "flexible";

export type PlanEvent = { title: string; time: string; end: string; kind: EventKind };

export type PlanTask = { id: string; title: string; time: string; durationMin: number; done: boolean };

/** GET /api/tasks : la journée (todayPlan). */
export type TodayPlan = {
  date: string; // "AAAA-MM-JJ"
  googleConnected: boolean;
  tasks: PlanTask[];
  events: PlanEvent[];
};

/** GET /api/people : une personne de l'entourage. */
export type Person = {
  id: string;
  name: string;
  birthday: string | null;
  grp: string | null;
  facts: string[];
  interests: string[];
  gift_ideas: string[];
  relations: { name: string; type: string }[];
};
