import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useGoogleConnect } from "../lib/google";
import { radius, type, useTheme } from "../theme";

/** Invite à connecter Google Agenda tant que ce n'est pas fait. */
export function GoogleCard({ onDone }: { onDone: () => void }) {
  const p = useTheme();
  const { connect, busy } = useGoogleConnect(onDone);

  return (
    <View style={[styles.card, { backgroundColor: p.schoolSoft }]}>
      <View style={styles.top}>
        <View style={[styles.icon, { backgroundColor: p.school }]}>
          <Ionicons name="calendar" size={18} color="white" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[type.subhead, { color: p.ink }]}>Connecte Google Agenda</Text>
          <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]}>
            Elio verra tes rendez-vous et placera tes tâches dans les trous.
          </Text>
        </View>
      </View>
      <Pressable
        onPress={connect}
        disabled={busy}
        style={({ pressed }) => [styles.button, { backgroundColor: p.school }, (pressed || busy) && { opacity: 0.8 }]}
        accessibilityRole="button"
      >
        {busy ? <ActivityIndicator color="white" size="small" /> : <Text style={styles.buttonText}>Connecter mon agenda</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius, padding: 16, marginBottom: 28, gap: 14 },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  button: { borderRadius: 14, paddingVertical: 11, alignItems: "center", minHeight: 42, justifyContent: "center" },
  buttonText: { color: "white", fontWeight: "600", fontSize: 15 },
});
