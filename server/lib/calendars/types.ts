// Ce qu'Elio attend de n'importe quel agenda (Google, iCloud, Outlook, iPhone) : lire ce qui est occupé, créer,
// déplacer et supprimer ses propres événements.

import type { Busy } from "../planner";

export type ProviderId = "google" | "icloud" | "outlook" | "iphone";

/** Agendas reliés par un compte enregistré dans calendar_accounts (Google reste dans profiles). */
export type LinkedProviderId = Exclude<ProviderId, "google">;

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  google: "Google Agenda",
  icloud: "iCloud",
  outlook: "Outlook",
  iphone: "Calendrier de l'iPhone",
};

export type EventInput = {
  title: string;
  start: number;
  end: number;
  description?: string;
  /** Tâche flexible d'Elio : l'événement porte son id pour être reconnu (et déplacé) plus tard. */
  taskId?: string;
};

/**
 * Créneau lu dans un agenda. `elioEventId` : rendez-vous fixe créé par Elio (son id chez le fournisseur), qu'Elio
 * peut donc déplacer, modifier ou supprimer ; absent pour les événements de l'utilisateur, qu'Elio ne touche jamais.
 * `provider` : agenda qui le porte, ajouté par listAllBusy quand `elioEventId` est présent.
 * `source` : nom du lien iCal d'où vient l'événement (« École », « Gym »…, ELIO-52).
 */
export type CalendarBusy = Busy & { elioEventId?: string; provider?: ProviderId; source?: string };

export interface CalendarProvider {
  readonly id: ProviderId;
  /** Tout ce qui occupe l'agenda entre deux instants. Les journées entières et les créneaux « libres » ne bloquent pas. */
  listBusy(from: number, to: number): Promise<CalendarBusy[]>;
  /** Crée l'événement et renvoie son identifiant chez le fournisseur. */
  createEvent(input: EventInput): Promise<string>;
  /** Déplace ou renomme un événement créé par Elio (titre et horaires). */
  updateEvent(eventId: string, input: EventInput): Promise<void>;
  /** Supprime un événement créé par Elio ; un événement déjà absent n'est pas une erreur. */
  deleteEvent(eventId: string): Promise<void>;
}

/** Nom de la propriété qui marque les tâches d'Elio dans les événements (ics : X-ELIO-TASK). */
export const TASK_PROPERTY = "elioTask";

/** Propriété qui marque les rendez-vous fixes créés par Elio (Google, Outlook ; iCloud : uid en « @elio »). */
export const EVENT_PROPERTY = "elioEvent";
