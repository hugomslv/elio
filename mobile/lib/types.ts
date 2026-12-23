// Formes des réponses de l'API serveur (voir server/lib/routines.ts et server/lib/db.ts).

export type EventKind = "fixed" | "school" | "flexible";

/** `source` : nom du lien iCal d'où vient l'événement (« École », « Gym »…, ELIO-52 ; absent sinon). */
export type PlanEvent = { title: string; time: string; end: string; kind: EventKind; source?: string };

/** Un projet (vacances, week-end) qui couvre un jour de l'agenda (ELIO-58). */
export type DayPlan = { id: string; title: string; confirmed: boolean; people: string[]; noteId: string | null };

export type PlanTask = {
  id: string;
  title: string;
  time: string;
  durationMin: number;
  done: boolean;
  /** Reportée par le bilan du soir (ELIO-59 ; absent d'un ancien serveur). */
  movedByElio?: boolean;
  /** Jour où elle était prévue avant son premier report, « AAAA-MM-JJ » (ELIO-59). */
  from?: string | null;
};

/** GET /api/tasks : la journée (todayPlan). */
export type TodayPlan = {
  date: string; // "AAAA-MM-JJ"
  googleConnected: boolean;
  /** Au moins un agenda relié : Google, iCloud, Outlook ou iPhone (ELIO-26 ; absent d'un ancien serveur). */
  calendarConnected?: boolean;
  /** HyperPlanning n'a pas répondu : les cours manquent à la journée (ELIO-38 ; absent d'un ancien serveur). */
  schoolUnavailable?: boolean;
  /** Noms des liens iCal qui n'ont pas répondu (ELIO-52 ; absent d'un ancien serveur). */
  unavailableFeeds?: string[];
  tasks: PlanTask[];
  events: PlanEvent[];
  /** Tâches à faire sans créneau (ELIO-41 ; absent d'un ancien serveur). */
  toPlace?: ToPlaceTask[];
};

/** Tâche de la liste « À placer » : pas de créneau trouvé, ou aucun agenda relié. */
export type ToPlaceTask = { id: string; title: string; durationMin: number; deadline: string | null };

/** POST /api/tasks/:id/place : « Trouve-moi un créneau ». */
export type PlaceResult = { placed: boolean; message: string };

/** GET /api/streak : la série de jours tenus (server/lib/streak-core.ts, ELIO-42). */
export type DayStatus = "held" | "perfect" | "joker" | "missed";
export type Streak = {
  today: string; // "AAAA-MM-JJ"
  current: number;
  best: number;
  /** Jours tenus depuis le début : fait évoluer Elio, ne baisse jamais. */
  total: number;
  jokers: number;
  maxJokers: number;
  heldToday: boolean;
  perfectToday: boolean;
  /** Les tâches du jour sont déjà passées à demain et rien n'est coché : la série est en jeu. */
  leftoverToday?: boolean;
  /** Dernière série terminée, tant qu'une nouvelle n'a pas commencé. */
  broken: { length: number; day: string } | null;
  /** Jours du mois en cours qui ne sont pas neutres. */
  days: Record<string, DayStatus>;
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
  /** Ce que la personne est pour l'utilisateur (« Amie », « Frère »…), ELIO-49 ; null si inconnu. */
  relationToMe?: string | null;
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
  /** Jours de repos, 1 = lundi … 7 = dimanche (ELIO-42 ; absent d'un ancien serveur). */
  restDays?: number[];
  /** Où vit la personne, pour les fêtes, les jours fériés et les vacances ; absent tant qu'elle ne l'a pas dit. */
  region?: Region;
};

/** Pays (« XX » : ailleurs), canton ou zone scolaire, et si la personne étudie (server/lib/dates.ts). */
export type Region = { country: "CH" | "FR" | "BE" | "LU" | "XX"; area: string | null; student: boolean };

/** Rythme de la journée réglé dans l'introduction et les réglages. */
export type Rhythm = Pick<Settings, "dayStart" | "dayEnd" | "morningTime">;

/** GET/PATCH /api/profile : ce que l'app voit du profil (server/lib/profile.ts, profileView). */
export type Profile = {
  firstName: string | null;
  timezone: string;
  email: string | null;
  googleConnected: boolean;
  /** « reconnect » : l'accès Google enregistré n'est plus lisible, il faut reconnecter (ELIO-40 ; absent d'un ancien serveur). */
  googleStatus?: "connected" | "reconnect" | "disconnected";
  /** Gmail accordé et activé (ELIO-18). */
  gmailConnected: boolean;
  hyperplanningConnected: boolean;
  /** Introduction terminée ou passée sur un appareil du compte (absent d'un ancien serveur). */
  onboarded?: boolean;
  /** Adresse d'aide, pour « Signaler cette réponse » (null tant qu'elle n'est pas remplie ; absente d'un ancien serveur). */
  supportEmail?: string | null;
  settings: Settings;
};

/** Ville et trajet du brief du matin (GET/PATCH /api/profile/brief, ELIO-55). `located` : ville trouvée sur la carte. */
export type BriefPlace = { homePlace: string | null; located: boolean; commuteFrom: string | null; commuteTo: string | null };
export type BriefPatch = Partial<Pick<BriefPlace, "homePlace" | "commuteFrom" | "commuteTo">>;

/** Chat Telegram relié au compte (GET /api/telegram, ELIO-19b). */
/** `available` : le serveur a un bot (absent d'un ancien serveur). */
export type TelegramStatus = { linked: boolean; username: string | null; notify: boolean; available?: boolean };

/** Agendas qu'Elio sait lire et remplir (ELIO-26). */
export type CalendarProvider = "google" | "icloud" | "outlook" | "iphone";

/** GET /api/calendars : agendas reliés et agenda principal (celui qui reçoit ce qu'Elio crée). Jamais de secret. */
export type CalendarsStatus = {
  primary: CalendarProvider | null;
  google: { connected: boolean };
  accounts: { provider: Exclude<CalendarProvider, "google">; account: string | null; primary: boolean }[];
  hyperplanningConnected: boolean;
  /** Ce que le serveur sait relier (clés présentes). */
  available: { google?: boolean; gmail?: boolean; icloud: boolean; outlook: boolean; iphone?: boolean };
};

/** Un lien iCal en lecture seule (ELIO-52). Le serveur ne renvoie jamais l'URL, seulement son hôte. */
export type IcalFeed = { id: string; label: string; host: string; school: boolean };

/** GET/POST/DELETE /api/calendars/ical : les liens iCal et leur nombre maximal. */
export type IcalFeeds = { feeds: IcalFeed[]; max: number };

/** Corps de PATCH /api/profile : tout est facultatif, on n'envoie que ce qui change. */
export type ProfilePatch = {
  first_name?: string | null;
  hyperplanning_url?: string | null;
  settings?: Partial<Pick<Settings, "dayStart" | "dayEnd" | "morningTime" | "moveMode" | "restDays" | "region">>;
  onboarded?: true;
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

/** POST /api/notes/voice : le texte dicté, 10 000 caractères au plus. La réponse est la note créée (NoteDetail). */
export type VoiceNoteBody = { text: string };

/** GET /api/graph */
export type GraphNode = { id: string; type: "note" | "person"; label: string; weight: number };
export type GraphEdge = { from: string; to: string; kind: "link" | "relation" };
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] };

/** GET /api/people/[id] : la fiche, avec les notes qui en parlent. */
export type PersonDetail = Person & {
  notes: (Note & { displayTitle: string })[];
  /** Relations qui ont une fiche, pour ouvrir la fiche liée (ELIO-27). */
  related?: { id: string; name: string; type: string }[];
};

/** GET /api/planned-messages : un message WhatsApp à envoyer, préparé par Elio (ELIO-62). */
export type PlannedMessage = {
  id: string;
  to: string;
  /** « tous les mercredis à 18 h » */
  when: string;
  time: string; // "HH:MM"
  /** Prochains envois, avec la version du texte de chacun. */
  upcoming: { date: string; text: string }[];
};

/** Un colis repéré dans les mails (server/lib/mail-views.ts, parcelView). */
export type ParcelStatus = "ordered" | "shipped" | "out_for_delivery" | "delivered";

export type Parcel = {
  id: string;
  label: string;
  merchant: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  description: string | null;
  expectedDate: string | null; // "AAAA-MM-JJ"
  status: ParcelStatus;
};

/** Un mail important, résumé par Elio. */
export type MailItem = {
  id: string;
  from: string;
  subject: string;
  summary: string | null;
  category: string | null;
  receivedAt: string | null;
};

/** Une réponse préparée par Elio, en attente de validation. */
export type MailDraft = {
  id: string;
  to: string;
  toName: string;
  subject: string;
  body: string;
  status: string;
  createdAt: string;
  original: { from: string; subject: string | null; summary: string | null } | null;
};

/** GET /api/mail : l'écran Courrier. */
export type MailOverview = {
  connected: boolean;
  email: string | null;
  lastSyncAt: string | null;
  summary: string | null;
  parcels: Parcel[];
  important: MailItem[];
  drafts: MailDraft[];
};
