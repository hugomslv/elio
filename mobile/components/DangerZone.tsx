// Zone sensible des réglages (ELIO-40) : supprimer son compte, exigé par Apple pour une app avec inscription.
// Double confirmation : une alerte, puis le mot SUPPRIMER à taper.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { api, ApiError } from "../lib/api";
import { deleteAccountFlow, DELETE_WORD, elioKeys, isDeleteWord } from "../lib/accountDeletion";
import { useGmailAvailable } from "../lib/google";
import { supabase } from "../lib/supabase";
import { clearWidget } from "../lib/widget";
import { font, type, useTheme } from "../theme";
import { Button, Card, SectionLabel } from "./ui";

/** Le compte n'existe plus côté serveur : on vide tout ce que cet appareil garde, puis on ferme la session. */
const deleteMyAccount = () =>
  deleteAccountFlow({
    remoteDelete: async () => {
      await api.deleteAccount();
    },
    clearLocal: async () => {
      clearWidget();
      // Jeton de notification, introduction vue, rappels refusés… (le serveur a déjà oublié l'appareil).
      await AsyncStorage.multiRemove(elioKeys(await AsyncStorage.getAllKeys()));
    },
    // « local » : l'utilisateur n'existe plus, inutile (et voué à l'échec) de prévenir Supabase.
    signOut: async () => {
      await supabase.auth.signOut({ scope: "local" });
    },
  });

/**
 * Le bouton « Supprimer mon compte » et ses deux confirmations, partagés entre les Réglages et l'écran d'accord pour l'IA
 * (le compte existe déjà à ce moment-là). `onConfirming` : le mot à taper est affiché ou non.
 */
export function DeleteAccount({ onConfirming, quiet }: { onConfirming?: (on: boolean) => void; quiet?: boolean }) {
  const gmailOk = useGmailAvailable();
  const p = useTheme();
  const [confirming, setConfirmingState] = useState(false);
  const setConfirming = (on: boolean) => {
    setConfirmingState(on);
    onConfirming?.(on);
  };
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);

  const ask = () =>
    Alert.alert(
      "Supprimer ton compte ?",
      `Tes tâches, notes, fiches, photos${gmailOk ? ", mails résumés" : ""} et réglages seront effacés pour de bon. Elio perd aussi l'accès à tes agendas. Ça ne peut pas être annulé.`,
      [
        { text: "Annuler", style: "cancel" },
        { text: "Continuer", style: "destructive", onPress: () => setConfirming(true) },
      ],
    );

  const confirm = async () => {
    if (!isDeleteWord(word)) return;
    setBusy(true);
    try {
      await deleteMyAccount();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // La session fermée renvoie d'elle-même à l'écran de connexion (garde de app/_layout.tsx).
    } catch (err) {
      setBusy(false);
      Alert.alert(
        "Suppression du compte",
        err instanceof ApiError ? err.message : "La suppression n'a pas abouti. Vérifie ta connexion et réessaie.",
      );
    }
  };

  const cancel = () => {
    setConfirming(false);
    setWord("");
  };

  return confirming ? (
    <>
      <Text style={[type.callout, { color: p.ink2 }]}>
        Tape {DELETE_WORD} pour confirmer la suppression définitive de ton compte.
      </Text>
      <TextInput
        value={word}
        onChangeText={setWord}
        placeholder={DELETE_WORD}
        placeholderTextColor={p.ink3}
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
        editable={!busy}
        selectionColor={p.danger}
        keyboardAppearance="dark"
        returnKeyType="done"
        onSubmitEditing={confirm}
        style={[type.body, styles.input, { color: p.ink, borderColor: p.line }]}
        accessibilityLabel={`Tape ${DELETE_WORD} pour confirmer`}
      />
      <View style={styles.actions}>
        <Button label="Annuler" kind="ghost" small onPress={cancel} disabled={busy} style={styles.action} />
        <Button
          label="Supprimer"
          kind="danger"
          icon="trash"
          small
          onPress={confirm}
          busy={busy}
          disabled={!isDeleteWord(word)}
          style={styles.action}
        />
      </View>
    </>
  ) : quiet ? (
    <Pressable onPress={ask} hitSlop={10} accessibilityRole="button">
      <Text style={[type.footnote, { color: p.danger, fontFamily: font.semibold }]}>Supprimer mon compte</Text>
    </Pressable>
  ) : (
    <Button label="Supprimer mon compte" kind="danger" icon="trash" onPress={ask} />
  );
}

export function DangerZone() {
  const p = useTheme();
  return (
    <>
      <SectionLabel>Zone sensible</SectionLabel>
      <Card style={styles.card}>
        <DeleteAccount />
      </Card>
      <Text style={[type.footnote, styles.note, { color: p.ink3 }]}>
        Tout est effacé de nos serveurs : données, photos et accès à tes agendas. Les rendez-vous déjà ajoutés à ton app Calendrier y restent.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, marginBottom: 8, gap: 12 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  actions: { flexDirection: "row", gap: 10 },
  action: { flex: 1 },
  note: { marginHorizontal: 4, marginBottom: 24 },
});
