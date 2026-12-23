// Réglages > Brief du matin (ELIO-55) : la ville (météo) et le trajet habituel en train (gare de départ, d'arrivée).
// Chaque champ est enregistré quand on le quitte ; le serveur situe la ville et refuse une ville inconnue.

import { useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from "react-native";
import { api, ApiError } from "../lib/api";
import { briefHint } from "../lib/brief";
import type { BriefPatch, BriefPlace } from "../lib/types";
import { font, type, useTheme } from "../theme";
import { Icon, type IconName } from "./Icon";
import { Card, SectionLabel } from "./ui";
import { SettingRows } from "./SettingRow";

type Key = keyof BriefPatch;

function Field({
  icon,
  label,
  placeholder,
  saved,
  disabled,
  onSave,
}: {
  icon: IconName;
  label: string;
  placeholder: string;
  saved: string | null;
  disabled: boolean;
  onSave: (value: string) => Promise<boolean>;
}) {
  const p = useTheme();
  const [value, setValue] = useState(saved ?? "");
  const [busy, setBusy] = useState(false);
  // Valeur relue du serveur (premier chargement, retour sur l'écran) : le champ la reprend.
  useEffect(() => setValue(saved ?? ""), [saved]);

  const commit = async () => {
    const clean = value.trim();
    if (clean === (saved ?? "")) return setValue(clean);
    setBusy(true);
    if (!(await onSave(clean))) setValue(saved ?? "");
    setBusy(false);
  };

  return (
    <View style={styles.row}>
      <Icon name={icon} size={19} color={p.ink2} />
      <Text style={[styles.label, { color: p.ink }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={setValue}
        onEndEditing={commit}
        placeholder={placeholder}
        placeholderTextColor={p.ink3}
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="done"
        maxLength={80}
        selectionColor={p.accent}
        keyboardAppearance="dark"
        editable={!disabled && !busy}
        style={[type.callout, styles.input, { color: p.ink2 }]}
        accessibilityLabel={label}
      />
      {busy ? <ActivityIndicator size="small" color={p.ink3} /> : null}
    </View>
  );
}

export function BriefSection() {
  const p = useTheme();
  const [brief, setBrief] = useState<BriefPlace | null>(null);

  useFocusEffect(
    useCallback(() => {
      api
        .brief()
        .then(setBrief)
        .catch(() => undefined); // état inconnu : les champs restent vides et non modifiables
    }, []),
  );

  const save = (key: Key) => async (value: string) => {
    try {
      setBrief(await api.saveBrief({ [key]: value || null }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return true;
    } catch (err) {
      Alert.alert("Brief du matin", err instanceof ApiError ? err.message : "Ce changement n'a pas pu être enregistré.");
      return false;
    }
  };

  return (
    <>
      <SectionLabel>Brief du matin</SectionLabel>
      <Card style={styles.card}>
        <SettingRows>
          <Field icon="sun" label="Ville" placeholder="Fribourg" saved={brief?.homePlace ?? null} disabled={!brief} onSave={save("homePlace")} />
          <Field icon="shift" label="Gare de départ" placeholder="Fribourg" saved={brief?.commuteFrom ?? null} disabled={!brief} onSave={save("commuteFrom")} />
          <Field icon="school" label="Gare d'arrivée" placeholder="Lausanne" saved={brief?.commuteTo ?? null} disabled={!brief} onSave={save("commuteTo")} />
        </SettingRows>
        <Text style={[type.footnote, styles.hint, { color: p.ink2 }]}>{briefHint(brief)}</Text>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  card: { paddingTop: 0, paddingBottom: 12, paddingHorizontal: 16, marginBottom: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 8 },
  label: { fontFamily: font.medium, fontSize: 15 },
  input: { flex: 1, textAlign: "right", paddingVertical: 8 },
  hint: { marginLeft: 31, marginTop: 4 },
});
