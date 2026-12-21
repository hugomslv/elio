import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { API_URL } from "../lib/env";
import { type, useTheme } from "../theme";

/** Invite à connecter Google Agenda tant que ce n'est pas fait. */
export function GoogleCard({ onDone }: { onDone: () => void }) {
  const p = useTheme();

  const connect = async () => {
    await WebBrowser.openBrowserAsync(`${API_URL}/api/google/auth`);
    onDone();
  };

  return (
    <View style={[styles.card, { backgroundColor: p.schoolSoft }]}>
      <View style={[styles.icon, { backgroundColor: p.school }]}>
        <Ionicons name="calendar" size={18} color="white" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.headline, { color: p.ink, fontSize: 15 }]}>Connecte Google Agenda</Text>
        <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]}>Elio placera tes tâches entre tes rendez-vous.</Text>
      </View>
      <Pressable
        onPress={connect}
        style={({ pressed }) => [styles.button, { backgroundColor: p.school }, pressed && { opacity: 0.8 }]}
        accessibilityRole="button"
      >
        <Text style={styles.buttonText}>Connecter</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, padding: 14, marginBottom: 24 },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  button: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99 },
  buttonText: { color: "white", fontWeight: "600", fontSize: 13 },
});
