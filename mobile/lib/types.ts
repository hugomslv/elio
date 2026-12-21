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

/** Réglages du planificateur (server/lib/planner.ts, type Settings). */
export type MoveMode = "auto" | "ask";

export type Settings = {
  dayStart: string; // "07:00"
  dayEnd: string; // "22:00"
  meals: { start: string; end: string }[];
  bufferMin: number;
  horizonDays: number;
  maxPostpones: number;
  morningTime: string;
  eveningTime: string;
  moveMode: MoveMode;
  schoolTasks: "none" | "small";
};

/** Rythme de la journée réglé dans l'introduction et les réglages. */
export type Rhythm = Pick<Settings, "dayStart" | "dayEnd" | "morningTime">;

/** GET/PATCH /api/profile : ce que l'app voit du profil (server/lib/profile.ts, profileView). */
export type Profile = {
  firstName: string | null;
  timezone: string;
  email: string | null;
  googleConnected: boolean;
  hyperplanningConnected: boolean;
  settings: Settings;
};

/** Corps de PATCH /api/profile : tout est facultatif, on n'envoie que ce qui change. */
export type ProfilePatch = {
  first_name?: string | null;
  hyperplanning_url?: string | null;
  settings?: Partial<Pick<Settings, "dayStart" | "dayEnd" | "morningTime" | "moveMode">>;
};
