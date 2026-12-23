// Messages WhatsApp à envoyer (ELIO-62), côté téléphone : numéros gardés ici et ouverture de WhatsApp.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, Linking } from "react-native";
import { countryOfZone, parsePhones, phoneName, phonesKey, whatsappNumber, whatsappUrl, type Phones } from "./messageLogic";

export const readPhones = async (userId: string): Promise<Phones> => parsePhones(await AsyncStorage.getItem(phonesKey(userId)).catch(() => null));

async function savePhone(userId: string, name: string, phone: string): Promise<Phones> {
  const next = { ...(await readPhones(userId)), [phoneName(name)]: phone };
  await AsyncStorage.setItem(phonesKey(userId), JSON.stringify(next));
  return next;
}

/** Ouvre la conversation avec le texte prêt. L'utilisateur appuie lui-même sur Envoyer. */
export async function openWhatsapp(userId: string, to: string, text: string): Promise<void> {
  const phone = (await readPhones(userId))[phoneName(to)] ?? null;
  await Linking.openURL(whatsappUrl(phone, text)).catch(() => Alert.alert("WhatsApp", "WhatsApp n'a pas pu s'ouvrir sur ce téléphone."));
}

/** Plusieurs numéros sur la fiche : lequel ? null si l'utilisateur annule. */
const chooseNumber = (numbers: string[]) =>
  new Promise<string | null>((resolve) =>
    Alert.alert("Quel numéro ?", undefined, [
      ...numbers.map((n) => ({ text: n, onPress: () => resolve(n) })),
      { text: "Annuler", style: "cancel" as const, onPress: () => resolve(null) },
    ]),
  );

/**
 * Sélecteur de contacts d'iOS : il ne donne à l'app que la personne choisie, sans autorisation à demander.
 * Renvoie les numéros à jour, ou null si rien n'a été choisi.
 */
export async function pickPhone(userId: string, name: string, tz: string | null): Promise<Phones | null> {
  // L'ancienne interface livre la fiche entière ; la nouvelle la relit ensuite, ce qui demande l'accès aux contacts.
  const { presentContactPickerAsync } = await import("expo-contacts/legacy");
  const contact = await presentContactPickerAsync();
  if (!contact) return null;
  const found = (contact.phoneNumbers ?? []).flatMap((n) => (n.number ? [{ shown: n.number, country: n.countryCode ?? null }] : []));
  if (!found.length) {
    Alert.alert("Pas de numéro", "Ce contact n'a pas de numéro de téléphone.");
    return null;
  }
  const shown = found.length > 1 ? await chooseNumber(found.map((n) => n.shown)) : found[0].shown;
  const picked = found.find((n) => n.shown === shown);
  if (!picked) return null;
  const phone = whatsappNumber(picked.shown, picked.country || countryOfZone(tz));
  if (!phone) {
    Alert.alert("Numéro incomplet", "Ajoute l'indicatif du pays à ce contact (par exemple +41), puis choisis-le à nouveau.");
    return null;
  }
  return savePhone(userId, name, phone);
}
