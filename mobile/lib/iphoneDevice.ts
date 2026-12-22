// Accès aux apps Calendrier, Rappels et Contacts de l'iPhone (ELIO-51). Seul fichier qui touche aux modules natifs.
//
// expo-calendar/legacy : la nouvelle API d'expo-calendar ne marche pas dans Expo Go au SDK 58 (elle y arrive au SDK 59).
// Modules chargés à la demande : une app installée sans eux s'ouvre quand même.
//
// Attention : au SDK 58, updateReminderAsync et updateEventAsync effacent le titre, le lieu et les notes qu'on ne
// redonne pas. On relit donc toujours l'élément avant de le modifier.

import { Platform } from "react-native";
import { keepReminder, localDay, markOf, type ContactBirthday, birthdaysOf, type DeviceEvent, type DeviceReminder, type NativeEvent } from "./iphoneLogic";

export const IPHONE = Platform.OS === "ios";

const calendarModule = () => import("expo-calendar/legacy");
const contactsModule = () => import("expo-contacts");

export type Access = "calendar" | "reminders" | "contacts";

export async function hasAccess(what: Access): Promise<boolean> {
  if (what === "contacts") return (await (await contactsModule()).getPermissionsAsync()).granted;
  const cal = await calendarModule();
  return (await (what === "calendar" ? cal.getCalendarPermissionsAsync() : cal.getRemindersPermissionsAsync())).granted;
}

/** Affiche la demande d'iOS. Une fois refusée, iOS ne la montre plus : il faut passer par les Réglages. */
export async function askAccess(what: Access): Promise<boolean> {
  if (what === "contacts") return (await (await contactsModule()).requestPermissionsAsync()).granted;
  const cal = await calendarModule();
  return (await (what === "calendar" ? cal.requestCalendarPermissionsAsync() : cal.requestRemindersPermissionsAsync())).granted;
}

export type Source = { id: string; title: string; color: string | null; account: string };

/** Agendas montrés à l'utilisateur : sans les anniversaires (déjà dans Contacts) ni l'agenda qu'Elio remplit. */
export async function calendarSources(elioCalendarId: string | null): Promise<Source[]> {
  const cal = await calendarModule();
  const all = await cal.getCalendarsAsync(cal.EntityTypes.EVENT);
  return all
    .filter((c) => c.type !== cal.CalendarType.BIRTHDAYS && c.id !== elioCalendarId)
    .map((c) => ({ id: c.id, title: c.title, color: c.color ?? null, account: c.source?.name ?? "" }));
}

export async function reminderSources(): Promise<Source[]> {
  const cal = await calendarModule();
  const all = await cal.getCalendarsAsync(cal.EntityTypes.REMINDER);
  return all.map((c) => ({ id: c.id, title: c.title, color: c.color ?? null, account: c.source?.name ?? "" }));
}

/**
 * Événements à heure fixe qui occupent vraiment l'agenda, entre deux instants. `skip` : agendas masqués.
 * Les événements d'Elio sont lus partout, même si l'utilisateur les a rangés dans un agenda masqué.
 */
export async function readEvents(from: number, to: number, skip: string[]): Promise<NativeEvent[]> {
  const cal = await calendarModule();
  const ids = (await cal.getCalendarsAsync(cal.EntityTypes.EVENT)).filter((c) => c.type !== cal.CalendarType.BIRTHDAYS).map((c) => c.id);
  if (!ids.length) return [];
  const events = await cal.getEventsAsync(ids, new Date(from), new Date(to));
  // Expo annonce « canceled », mais iOS renvoie « cancelled ».
  const cancelled = new Set<string | undefined>([cal.EventStatus.CANCELED, "cancelled"]);
  return events
    .filter((e) => {
      if (e.url?.startsWith("elio://event/")) return true;
      return !e.allDay && !skip.includes(e.calendarId) && e.availability !== cal.Availability.FREE && !cancelled.has(e.status);
    })
    .map((e) => ({
      id: e.id,
      title: e.title || "(sans titre)",
      start: new Date(e.startDate).getTime(),
      end: new Date(e.endDate).getTime(),
      url: e.url ?? null,
      recurring: !!e.recurrenceRule,
    }));
}

const ELIO_TITLE = "Elio";
const ELIO_COLOR = "#3BE8FF";

/** L'agenda « Elio » connu, s'il existe encore sur le téléphone. */
export async function calendarExists(id: string): Promise<boolean> {
  const cal = await calendarModule();
  return (await cal.getCalendarsAsync(cal.EntityTypes.EVENT)).some((c) => c.id === id);
}

/**
 * Agenda où écrire : « Elio » s'il existe, sinon on le crée. Certains comptes (Google) refusent qu'une app crée un
 * agenda : on essaie iCloud, puis le téléphone lui-même, et à défaut l'agenda par défaut de l'utilisateur.
 */
export async function elioCalendar(known: string | null): Promise<string> {
  const cal = await calendarModule();
  const all = await cal.getCalendarsAsync(cal.EntityTypes.EVENT);
  const found = all.find((c) => c.id === known) ?? all.find((c) => c.title === ELIO_TITLE && c.allowsModifications);
  if (found) return found.id;

  const fallback = await cal.getDefaultCalendarAsync().catch(() => null);
  const sources = await cal.getSourcesAsync();
  const order = [
    ...sources.filter((s) => s.name.toLowerCase() === "icloud"),
    ...sources.filter((s) => s.type === cal.SourceType.LOCAL),
    ...sources.filter((s) => s.id === fallback?.source.id),
  ];
  for (const source of order) {
    try {
      return await cal.createCalendarAsync({ title: ELIO_TITLE, color: ELIO_COLOR, entityType: cal.EntityTypes.EVENT, sourceId: source.id });
    } catch (err) {
      console.warn("agenda Elio", source.name, (err as Error).message);
    }
  }
  const writable = fallback ?? all.find((c) => c.allowsModifications);
  if (!writable) throw new Error("aucun agenda modifiable sur cet iPhone");
  return writable.id;
}

export async function createEvent(calendarId: string, event: DeviceEvent, userId: string): Promise<string> {
  const cal = await calendarModule();
  return cal.createEventAsync(calendarId, {
    title: event.title,
    startDate: new Date(event.start),
    endDate: new Date(event.end),
    url: markOf(event.id, userId),
  });
}

/** Déplace ou renomme un événement d'Elio, en gardant ce que l'utilisateur y a ajouté (lieu, notes, alertes). */
export async function updateEvent(nativeId: string, event: DeviceEvent): Promise<void> {
  const cal = await calendarModule();
  const now = await cal.getEventAsync(nativeId);
  await cal.updateEventAsync(nativeId, {
    title: event.title,
    startDate: new Date(event.start),
    endDate: new Date(event.end),
    // iOS refuse null pour ces deux champs.
    location: now.location ?? "",
    notes: now.notes ?? "",
    alarms: now.alarms,
    availability: now.availability,
  });
}

export async function deleteEvent(nativeId: string): Promise<void> {
  await (await calendarModule()).deleteEventAsync(nativeId);
}

/** null : iOS n'a rien rendu alors qu'il y a des listes, ce qui arrive aussi quand sa lecture échoue. */
export async function readReminders(skip: string[], now: number): Promise<DeviceReminder[] | null> {
  const cal = await calendarModule();
  const lists = (await cal.getCalendarsAsync(cal.EntityTypes.REMINDER)).filter((l) => !skip.includes(l.id)).map((l) => l.id);
  if (!lists.length) return [];
  // Sans état ni dates, iOS rend tous les rappels (les types d'Expo n'acceptent pas null, son code si).
  const all = await cal.getRemindersAsync(lists, null as never, null as never, null as never);
  if (!all.length) return null;
  return all.flatMap((r) =>
    r.id && keepReminder(r, now) ? [{ id: r.id, title: r.title?.trim() || "(sans titre)", due: localDay(r.dueDate), done: !!r.completed, recurring: !!r.recurrenceRule }] : [],
  );
}

export async function setReminderDone(id: string, done: boolean): Promise<void> {
  const cal = await calendarModule();
  const now = await cal.getReminderAsync(id);
  await cal.updateReminderAsync(id, { title: now.title, location: now.location, notes: now.notes, completed: done });
}

export async function readBirthdays(): Promise<{ people: ContactBirthday[]; limited: boolean }> {
  const { Contact, ContactField, getPermissionsAsync } = await contactsModule();
  const [contacts, access] = await Promise.all([
    Contact.getAllDetails([ContactField.FULL_NAME, ContactField.BIRTHDAY] as const),
    getPermissionsAsync(),
  ]);
  return { people: birthdaysOf(contacts), limited: access.accessPrivileges === "limited" };
}
