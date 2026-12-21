// Réglages : le compte, Google Agenda et la déconnexion.

import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import type { ComponentProps } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioMark } from "../../components/ElioMark";
import { Card, Header, SectionLabel } from "../../components/ui";
import { useGoogleConnect } from "../../lib/google";
import { signOutAndForgetDevice } from "../../lib/pushDevice";
import { useSession } from "../../lib/session";
import { useToday } from "../../lib/today";
import { type, useTheme } from "../../theme";

function Row({
  icon,
  label,
  value,
  tint,
  onPress,
  destructive,
  busy,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  value?: string;
  tint: string;
  onPress?: () => void;
  destructive?: boolean;
  busy?: boolean;
}) {
  const p = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress || busy}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
      accessibilityRole={onPress ? "button" : undefined}
    >
      <View style={[styles.rowIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={16} color="white" />
      </View>
      <Text style={[type.body, { color: destructive ? p.accent : p.ink, flex: 1 }]}>{label}</Text>
      {busy ? <ActivityIndicator size="small" color={p.ink3} /> : null}
      {value ? (
        <Text style={[type.callout, { color: p.ink2, flexShrink: 1 }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {onPress && !destructive ? <Ionicons name="chevron-forward" size={16} color={p.ink3} /> : null}
    </Pressable>
  );
}

export default function SettingsScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const { plan, refresh } = useToday();
  const google = useGoogleConnect(() => refresh());
  const connected = plan?.googleConnected;

  const signOut = () =>
    Alert.alert("Se déconnecter ?", "Tu pourras te reconnecter avec ton e-mail.", [
      { text: "Annuler", style: "cancel" },
      { text: "Se déconnecter", style: "destructive", onPress: () => void signOutAndForgetDevice() },
    ]);

  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}>
      <Header title="Réglages" />

      <SectionLabel>Compte</SectionLabel>
      <Card style={styles.group}>
        <Row icon="mail" label="E-mail" value={session?.user.email ?? "—"} tint={p.ink2} />
      </Card>

      <SectionLabel>Agenda</SectionLabel>
      <Card style={styles.group}>
        {connected ? (
          <Row icon="calendar" label="Google Agenda" value="Connecté" tint={p.school} />
        ) : (
          <Row
            icon="calendar"
            label="Google Agenda"
            value={plan ? "Connecter" : undefined}
            tint={p.school}
            onPress={plan ? google.connect : undefined}
            busy={google.busy}
          />
        )}
      </Card>

      <Card style={[styles.group, styles.signOut]}>
        <Row icon="log-out-outline" label="Se déconnecter" tint={p.accent} onPress={signOut} destructive />
      </Card>

      <View style={styles.footer}>
        <ElioMark size={34} flat />
        <Text style={[type.footnote, { color: p.ink2, marginTop: 10, fontWeight: "600" }]}>
          Elio {Constants.expoConfig?.version ?? ""}
        </Text>
        <Text style={[type.footnote, { color: p.ink3 }]}>Ton assistant de la vie de tous les jours</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  group: { paddingVertical: 4, paddingHorizontal: 14, marginBottom: 24 },
  signOut: { marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, minHeight: 48 },
  rowIcon: { width: 30, height: 30, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  footer: { alignItems: "center", marginTop: 16 },
});
