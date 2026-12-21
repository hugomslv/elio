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

/** Une note (GET /api/notes, voir server/lib/notes.ts). */
export type Note = {
  id: string;
  title: string | null;
  text: string;
  tags: string[];
  created_at: string;
  updated_at: string;
};

/** Une note ou une personne, juste de quoi l'afficher dans une liste de liens. */
export type LinkedItem = { type: "note" | "person"; id: string; label: string };

/** GET /api/notes/[id] : la note, ce qui pointe vers elle et ce vers quoi elle pointe. */
export type NoteDetail = Note & { displayTitle: string; backlinks: LinkedItem[]; outgoing: LinkedItem[] };

export type NotePatch = { title?: string | null; text?: string; tags?: string[] };

/** GET /api/graph */
export type GraphNode = { id: string; type: "note" | "person"; label: string; weight: number };
export type GraphEdge = { from: string; to: string; kind: "link" | "relation" };
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] };

/** GET /api/people/[id] : la fiche, avec les notes qui en parlent. */
export type PersonDetail = Person & { notes: (Note & { displayTitle: string })[] };
