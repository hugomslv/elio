// Synchronisation avec les apps de l'iPhone (ELIO-51), logique pure : comparer ce que le serveur attend et ce que le
// téléphone contient. Aucun module natif ici (voir lib/iphoneDevice.ts).

/** Instants en ms. */
export type Slot = { title: string; start: number; end: number };
export type DeviceEvent = Slot & { id: string };
/** Événement du téléphone, avec son adresse (`url`) : c'est elle qui porte la marque d'Elio. */
export type NativeEvent = DeviceEvent & { url?: string | null };
export type DeviceReminder = { id: string; title: string; due: string | null; done: boolean };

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
  written: Record<string, Slot>;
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
export const isMarked = (url: string | null | undefined) => !!url && MARK.test(url);
function ownId(url: string | null | undefined, userId: string): string | null {
  const m = url ? MARK.exec(url) : null;
  return m && m[2] === userId.slice(0, 8) ? m[1].toLowerCase() : null;
}

/** Événements d'Elio présents sur le téléphone, par id Elio. S'il y a des copies (répétition ajoutée), la première compte. */
export function ownEvents(events: NativeEvent[], userId: string, window: { from: number; to: number }): Map<string, NativeEvent> {
  const out = new Map<string, NativeEvent>();
  for (const e of [...events].sort((a, b) => a.start - b.start)) {
    const id = ownId(e.url, userId);
    if (id && !out.has(id) && e.start >= window.from && e.start < window.to) out.set(id, e);
  }
  return out;
}

// EventKit garde les secondes : on compare à la minute, pour ne jamais voir un changement qui n'en est pas un.
const minute = (ms: number) => Math.floor(ms / 60_000);
const sameSlot = (a: Slot, b: Slot) => a.title.trim() === b.title.trim() && minute(a.start) === minute(b.start) && minute(a.end) === minute(b.end);

/** Ce que l'utilisateur a déplacé, renommé ou supprimé lui-même dans l'app Calendrier depuis la dernière fois. */
export function userChanges(
  actual: Map<string, NativeEvent>,
  written: Record<string, Slot>,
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
    remove: [...actual].flatMap(([id, e]) => (ids.has(id) ? [] : [{ id, native: e.id }])),
  };
}

/** Événements de l'utilisateur, sans ceux d'Elio (déjà connus du serveur). */
export const photoOf = (events: NativeEvent[]): DeviceEvent[] =>
  events.filter((e) => !isMarked(e.url) && e.end > e.start).map(({ id, title, start, end }) => ({ id, title, start, end }));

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

export type ContactBirthday = { name: string; birthday: string };

/** Contacts qui ont un nom et un anniversaire : « AAAA-MM-JJ », ou « MM-JJ » sans année. Les mois vont de 1 à 12. */
export function birthdaysOf(contacts: { fullName?: string | null; birthday?: { year?: number; month: number; day: number } | null }[]): ContactBirthday[] {
  return contacts.flatMap(({ fullName, birthday: b }) => {
    const name = fullName?.trim();
    if (!name || !b || !(b.month >= 1 && b.month <= 12) || !(b.day >= 1 && b.day <= 31)) return [];
    const day = `${pad(b.month)}-${pad(b.day)}`;
    // Certains carnets enregistrent « 1604 » quand l'année est inconnue.
    return [{ name: name.slice(0, 120), birthday: b.year && b.year >= 1900 ? `${b.year}-${day}` : day }];
  });
}

export function importedLabel({ added, completed }: { added: number; completed: number }): string {
  if (!added && !completed) return "Tout était déjà à jour.";
  const parts = [
    added ? `${added} ${added > 1 ? "fiches créées" : "fiche créée"}` : "",
    completed ? `${completed} ${completed > 1 ? "fiches complétées" : "fiche complétée"}` : "",
  ].filter(Boolean);
  return `${parts.join(", ")}. Elio te prévient deux semaines avant, puis le jour même.`;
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
