// Pages du site ouvertes dans l'app. ?app=1 : sans menu, pied de page ni mesure d'audience (server/lib/appPages.ts).

import * as WebBrowser from "expo-web-browser";
import { Alert } from "react-native";
import { SITE_URL } from "./env";

const TITLES = { confidentialite: "Confidentialité", aide: "Aide", cgv: "Conditions" } as const;

function openSitePage(page: keyof typeof TITLES) {
  WebBrowser.openBrowserAsync(`${SITE_URL}/${page}?app=1`).catch(() =>
    Alert.alert(TITLES[page], "La page n'a pas pu s'ouvrir. Vérifie ta connexion et réessaie."),
  );
}

export const openPrivacy = () => openSitePage("confidentialite");
export const openHelp = () => openSitePage("aide");
export const openTerms = () => openSitePage("cgv");
