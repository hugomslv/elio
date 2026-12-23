// Synchronisation avec les apps de l'iPhone (ELIO-51), logique pure : comparer ce que le serveur attend et ce que le
// téléphone contient. Aucun module natif ici (voir lib/iphoneDevice.ts).

/** Instants en ms. */
export type Slot = { title: string; start: number; end: number };
export type DeviceEvent = Slot & { id: string };
/** Événement du téléphone, avec son adresse (`url`) : c'est elle qui porte la marque d'Elio. */
export type NativeEvent = DeviceEvent & { url?: string | null; recurring?: boolean };
/** Événement d'Elio tel qu'écrit la dernière fois, avec son id sur le téléphone. */
export type Written = Slot & { native?: string };
export type DeviceReminder = { id: string; title: string; due: string | null; done: boolean; recurring: boolean };

export type SyncBody = {
  from: number;
  to: number;
  calendar?: { events: DeviceEvent[]; edits: DeviceEvent[]; deleted: string[] };
  reminders?: DeviceReminder[];
};
export type SyncResult = { changed: boolean; events: DeviceEvent[] | null; reminders: { id: string; done: boolean }[] };

/** Ce qui est gardé sur le téléphone, par compte Elio. */
export type IphonePrefs = {
  calendar: boolean;
  reminders: boolean;
  /** Agendas et listes que l'utilisateur ne veut pas montrer à Elio. */
  skipCalendars: string[];
  skipLists: string[];
  /** Agenda « Elio » créé dans l'app Calendrier. */
  calendarId: string | null;
  /** Événements d'Elio tels qu'écrits la dernière fois : un écart veut dire que l'utilisateur les a changés. */
  written: Record<string, Written>;
  /** Tous les événements d'Elio ont disparu d'un coup à cet instant : on attend avant d'y croire. */
  missingSince: number | null;
  /** Des rappels ont été lus la dernière fois. */
  hadReminders: boolean;
  /** Anniversaires trouvés au dernier import, ou null si jamais importés. */
  birthdays: number | null;
};

export const NO_PREFS: IphonePrefs = {
  calendar: false,
  reminders: false,
  skipCalendars: [],
  skipLists: [],
  calendarId: null,
  written: {},
  missingSince: null,
  hadReminders: false,
  birthdays: null,
};

export const prefsKey = (userId: string) => `elio.iphone.${userId}`;

export function parsePrefs(raw: string | null): IphonePrefs {
  try {
    const saved = raw ? (JSON.parse(raw) as Partial<IphonePrefs> | null) : null;
    return { ...NO_PREFS, ...saved };
  } catch {
    return NO_PREFS;
  }
}

const DAY = 86_400_000;

/** Événements lus pour planifier : de la veille à 90 jours, comme les autres agendas. */
export const photoWindow = (now: number) => ({ from: now - DAY, to: now + 90 * DAY });
/** Événements d'Elio comparés : assez loin pour les rendez-vous pris un an à l'avance. */
export const ownWindow = (now: number) => ({ from: now - 7 * DAY, to: now + 400 * DAY });

/** Marque d'un événement d'Elio. Le début du compte évite de toucher à ceux d'un autre compte sur le même téléphone. */
export const markOf = (eventId: string, userId: string) => `elio://event/${eventId}?u=${userId.slice(0, 8)}`;

const MARK = /^elio:\/\/event\/([0-9a-f-]{36})\?u=(.+)$/i;
function ownId(url: string | null | undefined, userId: string): string | null {
  const m = url ? MARK.exec(url) : null;
  return m && m[2] === userId.slice(0, 8) ? m[1].toLowerCase() : null;
}

// EventKit garde les secondes : on compare à la minute, pour ne jamais voir un changement qui n'en est pas un.
const minute = (ms: number) => Math.floor(ms / 60_000);
const sameSlot = (a: Slot, b: Slot) => a.title.trim() === b.title.trim() && minute(a.start) === minute(b.start) && minute(a.end) === minute(b.end);

/**
 * Événements d'Elio présents sur le téléphone, par id Elio. Une copie faite par l'utilisateur, ou une répétition qu'il a
 * ajoutée, porte la même marque : seul l'événement déjà connu (`written`) est à Elio, le reste est à l'utilisateur.
 */
export function ownEvents(
  events: NativeEvent[],
  userId: string,
  window: { from: number; to: number },
  written: Record<string, Written>,
): Map<string, NativeEvent> {
  const groups = new Map<string, NativeEvent[]>();
  for (const e of [...events].sort((a, b) => a.start - b.start)) {
    const id = ownId(e.url, userId);
    if (id && e.start >= window.from && e.start < window.to) groups.set(id, [...(groups.get(id) ?? []), e]);
  }
  const out = new Map<string, NativeEvent>();
  for (const [id, group] of groups) {
    const before = written[id];
    // Jamais écrit d'ici, ou déjà sorti de la fenêtre : une répétition appartient à l'utilisateur.
    const inWindow = !!before && before.start >= window.from && before.start < window.to;
    const candidates = inWindow ? group : group.filter((e) => !e.recurring);
    const known = before?.native ? candidates.filter((e) => e.id === before.native) : [];
    const pool = known.length ? known : candidates;
    const pick = (before && pool.find((e) => sameSlot(e, before))) ?? pool[0];
    if (pick) out.set(id, pick);
  }
  return out;
}

/** Ce que l'utilisateur a déplacé, renommé ou supprimé lui-même dans l'app Calendrier depuis la dernière fois. */
export function userChanges(
  actual: Map<string, NativeEvent>,
  written: Record<string, Written>,
  window: { from: number; to: number },
): { edits: DeviceEvent[]; deleted: string[] } {
  const edits: DeviceEvent[] = [];
  const deleted: string[] = [];
  for (const [id, before] of Object.entries(written)) {
    if (before.start < window.from || before.start >= window.to) continue;
    const now = actual.get(id);
    if (!now) deleted.push(id);
    else if (!sameSlot(now, before) && now.end > now.start) edits.push({ id, title: now.title, start: now.start, end: now.end });
  }
  return { edits, deleted };
}

/** Écritures à faire pour que le téléphone montre exactement ce que le serveur attend. */
export function planWrites(wanted: DeviceEvent[], actual: Map<string, NativeEvent>) {
  const ids = new Set(wanted.map((w) => w.id));
  return {
    create: wanted.filter((w) => !actual.has(w.id)),
    update: wanted.flatMap((w) => {
      const now = actual.get(w.id);
      return now && !sameSlot(now, w) ? [{ native: now.id, event: w }] : [];
    }),
    // Une répétition ajoutée par l'utilisateur n'est jamais supprimée : iOS effacerait ses occurrences une à une.
    remove: [...actual].flatMap(([id, e]) => (ids.has(id) || e.recurring ? [] : [{ id, native: e.id }])),
  };
}

/** Événements de l'utilisateur : sans ceux d'Elio (déjà connus du serveur), ni ceux d'un autre compte Elio. */
export function photoOf(events: NativeEvent[], own: Map<string, NativeEvent>, userId: string): DeviceEvent[] {
  const mine = new Set(own.values());
  return events
    .filter((e) => !mine.has(e) && e.end > e.start && (!e.url || !MARK.test(e.url) || !!ownId(e.url, userId)))
    .map(({ id, title, start, end }) => ({ id, title, start, end }));
}

const HOUR = 3_600_000;

/**
 * Plusieurs événements d'Elio disparus tous ensemble : iCloud n'a peut-être pas fini de charger (téléphone restauré).
 * On attend une heure avant d'y croire, sans rien supprimer ni recréer.
 */
export function suspectLoss(ownCount: number, deleted: number, since: number | null, now: number): { hold: boolean; since: number | null } {
  if (ownCount > 0 || deleted < 3) return { hold: false, since: null };
  const start = since ?? now;
  return { hold: now - start < HOUR, since: start };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Jour local « AAAA-MM-JJ » d'une date du téléphone, ou null. */
export function localDay(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Un rappel terminé depuis plus longtemps n'intéresse plus Elio. */
const DONE_KEPT_MS = 30 * DAY;

export function keepReminder(r: { completed?: boolean; completionDate?: string | Date }, now: number): boolean {
  if (!r.completed) return true;
  const at = r.completionDate ? new Date(r.completionDate).getTime() : NaN;
  return at > now - DONE_KEPT_MS;
}

/** Un contact de l'iPhone : son nom et, s'il est noté, son anniversaire (« AAAA-MM-JJ », ou « MM-JJ » sans année). */
export type DeviceContact = { name: string; birthday: string | null };

/** Contacts envoyés par requête, et cochés au plus à la fois. */
export const IMPORT_BATCH = 100;
export const MAX_IMPORT = 900;

type RawContact = { fullName?: string | null; birthday?: { year?: number; month: number; day: number } | null };

function contactBirthday(b: RawContact["birthday"]): string | null {
  // Les mois vont de 1 à 12.
  if (!b || !(b.month >= 1 && b.month <= 12) || !(b.day >= 1 && b.day <= 31)) return null;
  const day = `${pad(b.month)}-${pad(b.day)}`;
  // Certains carnets enregistrent « 1604 » quand l'année est inconnue.
  return b.year && b.year >= 1900 ? `${b.year}-${day}` : day;
}

/** Les contacts qui ont un nom, un par nom, par ordre alphabétique. */
export function contactsOf(raw: RawContact[]): DeviceContact[] {
  const out = new Map<string, DeviceContact>();
  for (const c of raw) {
    const name = c.fullName?.trim().slice(0, 120).trim();
    if (!name) continue;
    const birthday = contactBirthday(c.birthday);
    const known = out.get(name.toLowerCase());
    if (!known) out.set(name.toLowerCase(), { name, birthday });
    else known.birthday ??= birthday;
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Les contacts qui apportent quelque chose : pas encore dans Elio, ou avec un anniversaire qu'Elio ignore. Ceux qui en ont un d'abord. */
export function newContacts(contacts: DeviceContact[], people: { name: string; birthday: string | null }[]): DeviceContact[] {
  const known = new Map(people.map((p) => [p.name.toLowerCase(), p]));
  return contacts
    .filter((c) => {
      const person = known.get(c.name.toLowerCase());
      return !person || (!person.birthday && !!c.birthday);
    })
    .sort((a, b) => Number(!!b.birthday) - Number(!!a.birthday));
}

export function importedLabel({ added, completed }: { added: number; completed: number }): string {
  if (!added && !completed) return "Tout était déjà à jour.";
  const parts = [
    added ? `${added} ${added > 1 ? "fiches créées" : "fiche créée"}` : "",
    completed ? `${completed} ${completed > 1 ? "fiches complétées" : "fiche complétée"}` : "",
  ].filter(Boolean);
  return `${parts.join(", ")}. Ouvre une fiche pour la compléter.`;
}

/**
 * Une seule synchronisation à la fois. Demandée pendant qu'une autre tourne, elle repart une fois à la fin : ce
 * qu'Elio vient d'ajouter n'attend pas la prochaine ouverture de l'app.
 */
export function coalesce(job: () => Promise<boolean>): () => Promise<boolean> {
  let running: Promise<boolean> | null = null;
  let again = false;
  return () => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      let changed = false;
      do {
        again = false;
        changed = (await job()) || changed;
      } while (again);
      return changed;
    })().finally(() => {
      running = null;
    });
    return running;
  };
}
