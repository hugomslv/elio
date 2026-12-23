// Les petites notifs « Hey boss » (ELIO-56) : réglages de ce téléphone, recalcul quand la journée change,
// et réponse aux boutons « Fait » et « Plus tard ».

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Alert } from "react-native";
import { api, ApiError } from "./api";
import { dateNudges } from "./dates";
import { readDeviceToken } from "./deviceToken";
import { useDates } from "./importantDates";
import { asMessage, messageNudges } from "./messageLogic";
import { openWhatsapp } from "./messages";
import { applyNudges, DONE_ACTION, LATER_ACTION, nudgeGeneration, nudgesAllowed, scheduleNudge } from "./nudgeDevice";
import {
  afterNudge,
  DEFAULT_NUDGES,
  NUDGE_DAYS,
  nudgePrefsKey,
  parseNudgePrefs,
  parseSnoozes,
  planNudges,
  SNOOZE_MIN,
  snoozeKey,
  type NudgePrefs,
} from "./nudgeLogic";
import { useProfile } from "./profile";
import { useToday } from "./today";
import { zonedClock } from "./widgetData";

/** Plusieurs changements d'affilée (journée, puis série) ne font qu'un calcul. */
const REPLAN_DELAY_MS = 800;

type NudgeState = { prefs: NudgePrefs; setPrefs: (patch: Partial<NudgePrefs>) => void };

const NudgeContext = createContext<NudgeState | null>(null);

export function NudgeProvider({ userId, children }: { userId: string; children: ReactNode }) {
  // null tant que les réglages enregistrés ne sont pas lus : on ne pose rien avant.
  const [prefs, setState] = useState<NudgePrefs | null>(null);
  const { plan, streak, refresh, saveDone } = useToday();
  const dates = useDates();
  const settings = useProfile().profile?.settings;
  const tz = useProfile().profile?.timezone ?? null;
  const morningTime = settings?.morningTime;
  const eveningTime = settings?.eveningTime;

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(nudgePrefsKey(userId))
      .catch(() => null)
      .then((raw) => alive && setState((p) => p ?? parseNudgePrefs(raw)));
    return () => {
      alive = false;
    };
  }, [userId]);

  const setPrefs = useCallback(
    (patch: Partial<NudgePrefs>) =>
      setState((p) => {
        const next = { ...(p ?? DEFAULT_NUDGES), ...patch };
        AsyncStorage.setItem(nudgePrefsKey(userId), JSON.stringify(next)).catch(() => undefined);
        return next;
      }),
    [userId],
  );

  // `plan` change à chaque chargement (ouverture, message à Elio, tâche déplacée), `streak` à chaque case cochée.
  const seq = useRef(0);
  useEffect(() => {
    if (!prefs || !dates || !morningTime || !eveningTime) return;
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      const generation = nudgeGeneration();
      try {
        if (!plan || !(await nudgesAllowed())) return;
        const [planned, days] = await Promise.all([
          // Serveur plus ancien ou en panne : les autres notifs partent quand même. Hors ligne, tout reste en place.
          api.plannedMessages().catch((err) => {
            if (err instanceof ApiError && err.status > 0) return [];
            throw err;
          }),
          prefs.on ? api.agenda(zonedClock(new Date(), tz).date, NUDGE_DAYS).then((a) => a.days) : [],
        ]);
        const [snoozed, token] = await Promise.all([AsyncStorage.getItem(snoozeKey(userId)), readDeviceToken()]);
        // Le serveur envoie déjà les anniversaires aux téléphones enregistrés.
        const people = token || !prefs.on ? [] : await api.people();
        if (mine !== seq.current) return;
        const now = Date.now();
        const snoozes = parseSnoozes(snoozed, now);
        const far = dateNudges({ dates, people, now, tz, prefs });
        const messages = messageNudges(planned, now, tz);
        await applyNudges(planNudges({ days, now, tz, prefs, snoozes, morningTime, eveningTime, serverPush: !!token, dates: far, messages }), generation);
      } catch (err) {
        // Hors ligne : les notifs déjà posées restent, la prochaine ouverture les recale.
        console.warn("notifs", (err as Error).message);
      }
    }, REPLAN_DELAY_MS);
    return () => {
      clearTimeout(timer);
      seq.current += 1; // un calcul en vol s'arrête, y compris au démontage
    };
  }, [prefs, dates, plan, streak, tz, morningTime, eveningTime, userId]);

  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!response) return;
    const { actionIdentifier: action, notification } = response;
    // Message à envoyer touché : WhatsApp s'ouvre avec le texte (usePushRegistration affiche la liste derrière).
    const message = asMessage(notification.request.content.data?.message);
    if (message && action === Notifications.DEFAULT_ACTION_IDENTIFIER) {
      Notifications.clearLastNotificationResponse();
      void openWhatsapp(userId, message.to, message.text);
      return;
    }
    if (action !== DONE_ACTION && action !== LATER_ACTION) return;
    Notifications.clearLastNotificationResponse();
    const { identifier, content } = notification.request;
    const taskId = content.data?.taskId;
    if (typeof taskId !== "string") return;
    const title = typeof content.data?.title === "string" ? content.data.title : "Ta tâche";
    Notifications.dismissNotificationAsync(identifier).catch(() => undefined);
    (async () => {
      if (action === DONE_ACTION) {
        await saveDone(taskId, true);
        await refresh();
        return;
      }
      const at = Date.now() + SNOOZE_MIN * 60_000;
      const snoozes = parseSnoozes(await AsyncStorage.getItem(snoozeKey(userId)), Date.now());
      await AsyncStorage.setItem(snoozeKey(userId), JSON.stringify({ ...snoozes, [taskId]: at }));
      await scheduleNudge(afterNudge({ id: taskId, title }, at));
    })().catch(() =>
      Alert.alert(title, action === DONE_ACTION ? "Je n'ai pas pu cocher cette tâche. Réessaie dans ta to-do." : "Le rappel n'a pas pu être remis à plus tard."),
    );
  }, [response, saveDone, refresh, userId]);

  const value = useMemo(() => ({ prefs: prefs ?? DEFAULT_NUDGES, setPrefs }), [prefs, setPrefs]);
  return <NudgeContext.Provider value={value}>{children}</NudgeContext.Provider>;
}

export function useNudges(): NudgeState {
  const ctx = useContext(NudgeContext);
  if (!ctx) throw new Error("useNudges doit être utilisé sous <NudgeProvider>");
  return ctx;
}
