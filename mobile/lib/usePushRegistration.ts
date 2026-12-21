// Notifications, côté navigation : proposer l'autorisation après la connexion, inscrire l'appareil,
// et ouvrir le bon écran quand on touche une notification.

import * as Notifications from "expo-notifications";
import { useRootNavigationState, useRouter } from "expo-router";
import { useEffect } from "react";
import { canReceivePush, readDismissedAt, readPermission, registerDevice } from "./pushDevice";
import { pushStep, routeForUrl } from "./pushLogic";

/** Laisse l'écran Aujourd'hui s'afficher avant de proposer les notifications. */
const ASK_DELAY_MS = 1200;

export function usePushRegistration(userId: string | null) {
  const router = useRouter();
  const navReady = !!useRootNavigationState()?.key;
  const response = Notifications.useLastNotificationResponse();

  // À chaque connexion : inscrire l'appareil si c'est déjà autorisé, sinon proposer l'écran explicatif.
  useEffect(() => {
    // Simulateur, Expo Go Android ou pas de projectId : ne pas promettre des notifications qui n'arriveront pas.
    if (!userId || !navReady || !canReceivePush()) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const step = pushStep(await readPermission(), await readDismissedAt(), Date.now());
      if (cancelled) return;
      if (step === "register") await registerDevice();
      else if (step === "ask") timer = setTimeout(() => router.push("/notifications"), ASK_DELAY_MS);
    })().catch((err) => {
      if (__DEV__) console.warn("Notifications : vérification impossible", err);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [userId, navReady, router]);

  // Notification touchée (app ouverte, en arrière-plan ou fermée) : on ouvre l'écran indiqué par data.url.
  useEffect(() => {
    if (!userId || !navReady || !response) return;
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    Notifications.clearLastNotificationResponse();
    const target = routeForUrl(response.notification.request.content.data?.url);
    if (target) router.navigate(target);
  }, [response, userId, navReady, router]);
}
