// Notifications sur l'appareil : jeton Expo, inscription auprès du serveur, oubli à la déconnexion.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api, forgetDeviceAndSignOut } from "./api";
import { saveDeviceToken } from "./deviceToken";
import { pushAvailable, resolveProjectId, type PermissionState } from "./pushLogic";
import { supabase } from "./supabase";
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
export async function ensureChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync("default", {
    name: "Elio",
    importance: Notifications.AndroidImportance.DEFAULT,
    lightColor: "#3BE8FF",
  });
}

/** Affiche la fenêtre système d'autorisation, puis inscrit l'appareil si c'est accepté (et possible). */
export async function requestAndRegister(): Promise<boolean> {
  await ensureChannel();
  const p = await Notifications.requestPermissionsAsync();
  if (!p.granted && p.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) return false;
  return registerDevice();
}

/**
 * Vrai si l'app peut afficher des notifications posées sur le téléphone (ELIO-56) : partout sauf sur le web.
 * Ni jeton Expo ni projectId requis, donc aussi dans une version signée sans licence Apple.
 */
export const canNotify = () => Platform.OS === "ios" || Platform.OS === "android";

/** Vrai si cet appareil peut recevoir les notifications envoyées par le serveur (voir pushAvailable). */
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
    await saveDeviceToken(token);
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

/** Déconnexion choisie dans les réglages : le serveur oublie d'abord ce téléphone (voir forgetDeviceAndSignOut). */
export const signOutAndForgetDevice = () =>
  forgetDeviceAndSignOut(async () => (await supabase.auth.getSession()).data.session?.access_token ?? null);
