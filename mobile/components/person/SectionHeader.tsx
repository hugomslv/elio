// Titre de section d'une fiche avec un bouton d'ajout à droite (ELIO-27).

import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { type, useTheme } from "../../theme";

type Props = {
  label: string;
  actionLabel?: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
  busy?: boolean;
  onAction?: () => void;
};

export function SectionHeader({ label, actionLabel, icon = "add", busy, onAction }: Props) {
  const p = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[type.footnote, styles.label, { color: p.ink3 }]}>{label}</Text>
      {onAction ? (
        <Pressable
          onPress={onAction}
          disabled={busy}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={actionLabel ?? label}
          style={({ pressed }) => [styles.action, { backgroundColor: p.accentSoft, opacity: pressed ? 0.6 : 1 }]}
        >
          {busy ? <ActivityIndicator size="small" color={p.accent} /> : <Ionicons name={icon} size={16} color={p.accent} />}
          {actionLabel ? <Text style={[type.caption, { color: p.accent }]}>{actionLabel}</Text> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  label: { fontWeight: "600", marginLeft: 4 },
  action: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99, minHeight: 28 },
});
