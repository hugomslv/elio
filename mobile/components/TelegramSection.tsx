// Réglages > Telegram : relier un chat pour parler à Elio depuis Telegram, y recevoir les rappels, délier.

import { useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, AppState, Linking, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { api, ApiError } from "../lib/api";
import { isTelegramLink, telegramLabel, telegramVisible } from "../lib/telegram";
import type { TelegramStatus } from "../lib/types";
import { font, type, useTheme } from "../theme";
import { RowValue, SettingRow, StatusChip } from "./SettingRow";
import { Button, Card, SectionLabel } from "./ui";

export function TelegramSection() {
  const p = useTheme();
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [busy, setBusy] = useState<"link" | "notify" | "unlink" | null>(null);

  const load = useCallback(() => {
    api
      .telegram()
      .then(setStatus)
      .catch(() => undefined); // état inconnu : la section reste cachée
  }, []);

  useFocusEffect(load);
  // Retour depuis Telegram après « Démarrer » : on relit l'état pour afficher « Relié ».
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "active" && load());
    return () => sub.remove();
  }, [load]);

  const link = async () => {
    setBusy("link");
    try {
      const { url } = await api.telegramLink();
      if (!isTelegramLink(url)) throw new Error("lien inattendu");
      await Linking.openURL(url);
    } catch (err) {
      Alert.alert("Telegram", err instanceof ApiError ? err.message : "Telegram n'a pas pu s'ouvrir. Réessaie.");
    } finally {
      setBusy(null);
    }
  };

  const toggleNotify = async (notify: boolean) => {
    if (!status) return;
    setStatus({ ...status, notify });
    setBusy("notify");
    try {
      setStatus(await api.telegramNotify(notify));
      Haptics.selectionAsync();
    } catch (err) {
      setStatus({ ...status, notify: !notify });
      Alert.alert("Telegram", err instanceof ApiError ? err.message : "Le réglage n'a pas pu être enregistré.");
    } finally {
      setBusy(null);
    }
  };

  const unlink = () =>
    Alert.alert("Délier Telegram ?", "Elio ne répondra plus dans ce chat et n'y enverra plus de rappels.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Délier",
        style: "destructive",
        onPress: async () => {
          setBusy("unlink");
          try {
            setStatus(await api.telegramUnlink());
          } catch (err) {
            Alert.alert("Telegram", err instanceof ApiError ? err.message : "La déliaison n'a pas abouti. Réessaie.");
          } finally {
            setBusy(null);
          }
        },
      },
    ]);

  if (!telegramVisible(status)) return null;
  const linked = status.linked;

  return (
    <>
      <SectionLabel>Messages</SectionLabel>
      <Card style={styles.card}>
        <SettingRow icon="send" label="Telegram" right={linked ? <StatusChip label={telegramLabel(status)} /> : <RowValue value={telegramLabel(status)} />} />

        {linked ? (
          <>
            <View style={[styles.separator, { backgroundColor: p.line }]} />
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: p.ink }]}>Rappels sur Telegram</Text>
                <Text style={[type.footnote, { color: p.ink2 }]}>To-do du matin, anniversaires, colis</Text>
              </View>
              <Switch
                value={status.notify}
                onValueChange={toggleNotify}
                disabled={busy === "notify"}
                trackColor={{ true: p.accent, false: p.surface2 }}
                thumbColor={status.notify ? p.onAccent : p.ink3}
                ios_backgroundColor={p.surface2}
                accessibilityLabel="Recevoir les rappels sur Telegram"
              />
            </View>
            <View style={[styles.separator, { backgroundColor: p.line }]} />
            <Pressable onPress={unlink} disabled={busy === "unlink"} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]} accessibilityRole="button">
              <Text style={[styles.label, { color: p.danger, flex: 1 }]}>Délier Telegram</Text>
              {busy === "unlink" ? <ActivityIndicator size="small" color={p.ink3} /> : null}
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[type.footnote, styles.hint, { color: p.ink2 }]}>
              Écris à Elio depuis Telegram, ou transfère-lui un message à ranger. Il te répond là-bas.
            </Text>
            <Button label="Relier Telegram" onPress={link} kind="glass" small busy={busy === "link"} style={styles.button} />
          </>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  card: { paddingTop: 0, paddingBottom: 12, paddingHorizontal: 16, marginBottom: 24 },
  separator: { height: StyleSheet.hairlineWidth },
  label: { fontFamily: font.medium, fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingLeft: 31 },
  hint: { marginLeft: 31 },
  button: { marginTop: 12 },
});
