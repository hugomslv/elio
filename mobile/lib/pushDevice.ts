// Notifications sur l'appareil : jeton Expo, inscription auprès du serveur, oubli à la déconnexion.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";
import { pushAvailable, resolveProjectId, type PermissionState } from "./pushLogic";
import { supabase } from "./supabase";

const TOKEN_KEY = "elio.push.token";
const DISMISSED_KEY = "elio.push.dismissedAt";

// Notification reçue app ouverte : on l'affiche quand même, sans son (l'utilisateur regarde déjà l'app).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function readPermission(): Promise<PermissionState> {
  const p = await Notifications.getPermissionsAsync();
  return {
    status: p.status,
    granted: p.granted,
    canAskAgain: p.canAskAgain,
    provisional: p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL,
  };
}

/** Android 13+ : le canal doit exister avant la demande d'autorisation. */
async function ensureChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("default", {
    name: "Elio",
    importance: Notifications.AndroidImportance.DEFAULT,
    lightColor: "#e8572f",
  });
}

/** Affiche la fenêtre système d'autorisation, puis inscrit l'appareil si c'est accepté. */
export async function requestAndRegister(): Promise<boolean> {
  await ensureChannel();
  const p = await Notifications.requestPermissionsAsync();
  if (!p.granted && p.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) return false;
  return registerDevice();
}

/** Vrai si cet appareil peut recevoir des notifications (voir pushAvailable). */
export function canReceivePush(): boolean {
  const projectId = resolveProjectId(Constants);
  if (!projectId && __DEV__ && Device.isDevice) {
    console.info("Notifications désactivées : lance `npx eas-cli@latest init` dans mobile/ pour obtenir un projectId.");
  }
  return pushAvailable({ os: Platform.OS, isDevice: Device.isDevice, expoGo: isRunningInExpoGo(), projectId });
}

/**
 * Obtient le jeton Expo et l'envoie au serveur. Renvoie false, sans planter, quand c'est impossible :
 * simulateur, Expo Go sur Android (plus de push depuis le SDK 53), projet sans `eas init`, pas de réseau.
 */
export async function registerDevice(): Promise<boolean> {
  const projectId = resolveProjectId(Constants);
  if (!projectId || !canReceivePush()) return false;
  try {
    await ensureChannel();
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api.registerPush(token);
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return true;
  } catch (err) {
    if (__DEV__) console.warn("Notifications : jeton indisponible", err);
    return false;
  }
}

export async function readDismissedAt(): Promise<number | null> {
  const v = await AsyncStorage.getItem(DISMISSED_KEY);
  return v === null ? null : Number(v);
}

export const rememberDismissed = () => AsyncStorage.setItem(DISMISSED_KEY, String(Date.now()));

/** Déconnexion : le serveur oublie d'abord ce téléphone (sinon il recevrait encore les notifications du compte). */
export async function signOutAndForgetDevice(): Promise<void> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (token) {
    // Hors ligne, on ne bloque pas la déconnexion plus de 4 s ; le jeton changera de compte à la prochaine connexion.
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 4000));
    await Promise.race([api.unregisterPush(token).catch(() => undefined), timeout]);
    await AsyncStorage.removeItem(TOKEN_KEY);
  }
  await supabase.auth.signOut();
}
