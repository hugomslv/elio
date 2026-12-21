// Réglages (minimal) : le compte connecté et la déconnexion.

import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import type { ComponentProps } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Card, Header, SectionLabel } from "../../components/ui";
import { useSession } from "../../lib/session";
import { supabase } from "../../lib/supabase";
import { type, useTheme } from "../../theme";

function Row({
  icon,
  label,
  value,
  tint,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  value?: string;
  tint: string;
  onPress?: () => void;
}) {
  const p = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <View style={[styles.rowIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={16} color="white" />
      </View>
      <Text style={[type.body, { color: onPress ? p.accent : p.ink, flex: 1 }]}>{label}</Text>
      {value ? (
        <Text style={[type.callout, { color: p.ink2, flexShrink: 1 }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
    </Pressable>
  );
}

export default function SettingsScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { session } = useSession();

  const signOut = () =>
    Alert.alert("Se déconnecter ?", "Tu pourras te reconnecter avec ton e-mail.", [
      { text: "Annuler", style: "cancel" },
      { text: "Se déconnecter", style: "destructive", onPress: () => supabase.auth.signOut() },
    ]);

  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 20 }]}>
      <Header title="Réglages" />
      <SectionLabel>Compte</SectionLabel>
      <Card style={styles.group}>
        <Row icon="mail" label="E-mail" value={session?.user.email ?? "—"} tint={p.school} />
      </Card>
      <Card style={[styles.group, { marginTop: 16 }]}>
        <Row icon="log-out-outline" label="Se déconnecter" tint={p.accent} onPress={signOut} />
      </Card>
      <Text style={[type.footnote, styles.footer, { color: p.ink3 }]}>
        Elio {Constants.expoConfig?.version ?? ""} · ton assistant de la vie de tous les jours
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  group: { paddingVertical: 4, paddingHorizontal: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  rowIcon: { width: 30, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  footer: { textAlign: "center", marginTop: 32 },
});
