// Accès refusé à une app de l'iPhone : le message, et le chemin vers les Réglages.

import { Alert, Linking } from "react-native";

export const APP_NAMES = { calendar: "Calendrier", reminders: "Rappels", contacts: "Contacts" } as const;

/** iOS ne montre sa demande qu'une fois : après un refus, seul l'écran Réglages peut rendre l'accès. */
export function askInSettings(app: keyof typeof APP_NAMES) {
  Alert.alert(`Accès à ${APP_NAMES[app]} refusé`, `Pour relier ${APP_NAMES[app]}, autorise l'accès complet dans les Réglages de l'iPhone.`, [
    { text: "Plus tard", style: "cancel" },
    { text: "Ouvrir les Réglages", onPress: () => Linking.openSettings() },
  ]);
}
