// Les apps de l'iPhone reliées à Elio (ELIO-51) : ce qui est branché, et la synchronisation à chaque ouverture.
// L'app envoie l'agenda et les rappels au serveur, puis recopie sur le téléphone ce qu'Elio a créé ou coché.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import * as device from "./iphoneDevice";
import {
  coalesce,
  NO_PREFS,
  ownEvents,
  ownWindow,
  parsePrefs,
  photoOf,
  photoWindow,
  planWrites,
  prefsKey,
  userChanges,
  type IphonePrefs,
  type NativeEvent,
  suspectLoss,
  type SyncBody,
} from "./iphoneLogic";

export type IphoneApp = "calendar" | "reminders";

type IphoneState = {
  prefs: IphonePrefs;
  /** Accès retiré dans les Réglages d'iOS alors que l'app est reliée. */
  denied: Record<IphoneApp, boolean>;
  /** Le compte est relié à un iPhone, mais pas à celui-ci (réinstallation, nouveau téléphone) : à relier de nouveau. */
  lost: boolean;
  /** Synchronise ce qui est relié. Vrai si la journée d'Elio a changé. Ne lève jamais d'erreur. */
  sync: () => Promise<boolean>;
  /** Demande l'accès à iOS et relie. Faux si l'accès est refusé. */
  connect: (app: IphoneApp) => Promise<boolean>;
  disconnect: (app: IphoneApp) => Promise<void>;
  /** Montre ou masque un agenda ou une liste. */
  setSkipped: (app: IphoneApp, id: string, skipped: boolean) => Promise<void>;
  /** Retient combien de contacts ont été ajoutés (gardé sous `birthdays`, son nom d'origine). */
  saveImported: (count: number) => Promise<void>;
};

const IphoneContext = createContext<IphoneState | null>(null);

export function IphoneProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [prefs, setPrefs] = useState<IphonePrefs>(NO_PREFS);
  const [denied, setDenied] = useState({ calendar: false, reminders: false });
  const [lost, setLost] = useState(false);
  const checked = useRef(false);
  const ref = useRef(prefs);
  const alive = useRef(true);

  // Lues une fois ; tout le monde attend cette lecture avant d'agir.
  const loaded = useRef<Promise<void> | null>(null);
  loaded.current ??= AsyncStorage.getItem(prefsKey(userId))
    .catch(() => null)
    .then((raw) => {
      ref.current = parsePrefs(raw);
      if (alive.current) setPrefs(ref.current);
    });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false; // changement de compte : une synchronisation en cours n'écrit plus rien
    };
  }, []);

  const save = useCallback(
    async (patch: Partial<IphonePrefs>) => {
      ref.current = { ...ref.current, ...patch };
      if (alive.current) setPrefs(ref.current);
      await AsyncStorage.setItem(prefsKey(userId), JSON.stringify(ref.current));
    },
    [userId],
  );

  const sync = useMemo(
    () =>
      coalesce(async () => {
        if (!device.IPHONE) return false;
        await loaded.current;
        try {
          if (!ref.current.calendar && !checked.current) {
            const linked = (await api.calendars()).accounts.some((a) => a.provider === "iphone");
            checked.current = true;
            if (linked && (await device.hasAccess("calendar"))) await save({ calendar: true });
            else if (alive.current) setLost(linked);
          }
          if (!ref.current.calendar && !ref.current.reminders) return false;
          return await runSync(userId, () => ref.current, save, setDenied, () => alive.current);
        } catch (err) {
          // Hors ligne, serveur occupé : la prochaine ouverture rattrape tout.
          console.warn("synchro iPhone", (err as Error).message);
          return false;
        }
      }),
    [userId, save],
  );

  const connect = useCallback(
    async (app: IphoneApp) => {
      await loaded.current;
      if (!(await device.askAccess(app))) return false;
      if (app === "calendar") await api.linkIphone();
      await save(app === "calendar" ? { calendar: true } : { reminders: true });
      if (app === "calendar") setLost(false);
      await sync();
      return true;
    },
    [save, sync],
  );

  const disconnect = useCallback(
    async (app: IphoneApp) => {
      checked.current = true;
      await save({ [app]: false });
      try {
        // Laisse finir la synchronisation en cours : arrivée après, elle annulerait la déconnexion.
        await sync();
        if (app === "calendar") await api.unlinkIphone();
        // Une liste vide fait retirer d'Elio les rappels copiés ; l'app Rappels n'est pas touchée.
        else await api.syncDevice({ ...ownWindow(Date.now()), reminders: [] });
      } catch (err) {
        await save({ [app]: true });
        throw err;
      }
    },
    [save, sync],
  );

  const setSkipped = useCallback(
    async (app: IphoneApp, id: string, skipped: boolean) => {
      const key = app === "calendar" ? "skipCalendars" : "skipLists";
      const others = ref.current[key].filter((x) => x !== id);
      await save({ [key]: skipped ? [...others, id] : others });
    },
    [save],
  );

  const saveImported = useCallback((birthdays: number) => save({ birthdays }), [save]);

  const value = useMemo(
    () => ({ prefs, denied, lost, sync, connect, disconnect, setSkipped, saveImported }),
    [prefs, denied, lost, sync, connect, disconnect, setSkipped, saveImported],
  );
  return <IphoneContext.Provider value={value}>{children}</IphoneContext.Provider>;
}

async function runSync(
  userId: string,
  prefs: () => IphonePrefs,
  save: (patch: Partial<IphonePrefs>) => Promise<void>,
  setDenied: (d: Record<IphoneApp, boolean>) => void,
  alive: () => boolean,
): Promise<boolean> {
  const now = Date.now();
  const window = ownWindow(now);
  const { calendar: wantCalendar, reminders: wantReminders } = prefs();
  const calendarOk = wantCalendar && (await device.hasAccess("calendar"));
  const remindersOk = wantReminders && (await device.hasAccess("reminders"));
  if (!alive()) return false;
  setDenied({ calendar: wantCalendar && !calendarOk, reminders: wantReminders && !remindersOk });
  // Accès retiré : on n'envoie rien. Une liste vide ferait croire que tout a été supprimé.
  if (!calendarOk && !remindersOk) return false;

  const body: SyncBody = { ...window };
  let own = new Map<string, NativeEvent>();
  let hold: string[] = [];
  if (calendarOk) {
    // L'agenda « Elio » entier a été supprimé (ou le téléphone changé) : on le recrée, ce n'est pas une suppression une à une.
    const { calendarId } = prefs();
    if (calendarId && !(await device.calendarExists(calendarId))) await save({ calendarId: null, written: {} });
    const events = await device.readEvents(window.from, window.to, prefs().skipCalendars);
    const photo = photoWindow(now);
    own = ownEvents(events, userId, window, prefs().written);
    const changes = userChanges(own, prefs().written, window);
    const loss = suspectLoss(own.size, changes.deleted.length, prefs().missingSince, now);
    if (loss.since !== prefs().missingSince) await save({ missingSince: loss.since });
    if (loss.hold) {
      hold = changes.deleted;
      changes.deleted = [];
    }
    body.calendar = { events: photoOf(events, own, userId).filter((e) => e.start < photo.to && e.end > photo.from), ...changes };
  }
  if (remindersOk) {
    const reminders = await device.readReminders(prefs().skipLists, now);
    // Plus aucun rappel d'un coup : on attend une deuxième lecture avant de vider la to-do.
    if (reminders || !prefs().hadReminders) body.reminders = reminders ?? [];
    if (prefs().hadReminders !== !!reminders) await save({ hadReminders: !!reminders });
  }
  if (!alive()) return false;

  const result = await api.syncDevice(body);
  if (!alive()) return result.changed;
  // Relu après l'attente du réseau : l'utilisateur a pu déconnecter une app entre-temps.
  if (calendarOk && result.events && prefs().calendar) {
    await writeEvents(userId, result.events, own, hold, prefs, save);
  }
  for (const r of prefs().reminders ? result.reminders : []) {
    // Un rappel supprimé entre-temps n'arrête pas les autres.
    await device.setReminderDone(r.id, r.done).catch((err: Error) => console.warn("rappel", err.message));
  }
  return result.changed;
}

/** Recopie les événements d'Elio dans l'app Calendrier, et retient ce qui y est vraiment écrit. */
async function writeEvents(
  userId: string,
  wanted: NonNullable<Awaited<ReturnType<typeof api.syncDevice>>["events"]>,
  own: Map<string, NativeEvent>,
  /** Événements peut-être pas encore chargés par iCloud : ni recréés, ni oubliés. */
  hold: string[],
  prefs: () => IphonePrefs,
  save: (patch: Partial<IphonePrefs>) => Promise<void>,
) {
  const plan = planWrites(wanted, own);
  const held = new Set(hold);
  const create = plan.create.filter((e) => !held.has(e.id));
  const failed = new Set<string>();
  const natives = new Map([...own].map(([id, e]) => [id, e.id]));
  const attempt = async (id: string, job: () => Promise<void>) => {
    try {
      await job();
    } catch (err) {
      failed.add(id);
      console.warn("agenda iPhone", (err as Error).message);
    }
  };
  if (create.length) {
    const calendarId = await device.elioCalendar(prefs().calendarId);
    if (calendarId !== prefs().calendarId) await save({ calendarId });
    for (const e of create) {
      await attempt(e.id, async () => {
        natives.set(e.id, await device.createEvent(calendarId, e, userId));
      });
    }
  }
  for (const { native, event } of plan.update) await attempt(event.id, () => device.updateEvent(native, event));
  for (const { id, native } of plan.remove) await attempt(id, () => device.deleteEvent(native));
  // Une écriture ratée n'est pas retenue : elle sera refaite, sans passer pour un changement de l'utilisateur.
  const before = prefs().written;
  const written = wanted.flatMap((e) => {
    if (held.has(e.id)) return [[e.id, before[e.id]] as const];
    if (failed.has(e.id)) return [];
    return [[e.id, { title: e.title, start: e.start, end: e.end, native: natives.get(e.id) }] as const];
  });
  await save({ written: Object.fromEntries(written) });
}

export function useIphone(): IphoneState {
  const ctx = useContext(IphoneContext);
  if (!ctx) throw new Error("useIphone doit être utilisé sous <IphoneProvider>");
  return ctx;
}
