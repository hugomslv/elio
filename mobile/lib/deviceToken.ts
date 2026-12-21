// Jeton Expo de cet appareil, gardé pour pouvoir le retirer côté serveur à la déconnexion.

import AsyncStorage from "@react-native-async-storage/async-storage";

const TOKEN_KEY = "elio.push.token";

export const readDeviceToken = () => AsyncStorage.getItem(TOKEN_KEY);
export const saveDeviceToken = (token: string) => AsyncStorage.setItem(TOKEN_KEY, token);
export const clearDeviceToken = () => AsyncStorage.removeItem(TOKEN_KEY);
