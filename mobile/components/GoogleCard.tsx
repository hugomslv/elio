import { StyleSheet, Text, View } from "react-native";
import { useGoogleConnect } from "../lib/google";
import { type, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Button, Card } from "./ui";

/** Invite à connecter Google Agenda tant que ce n'est pas fait. */
export function GoogleCard({ onDone }: { onDone: () => void }) {
  const p = useTheme();
  const { connect, busy } = useGoogleConnect(onDone);

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <Icon name="cal" size={22} color={p.accent} />
        <View style={{ flex: 1 }}>
          <Text style={[type.subhead, { color: p.ink }]}>Connecte Google Agenda</Text>
          <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]}>
            Elio verra tes rendez-vous et placera tes tâches dans les trous.
          </Text>
        </View>
      </View>
      <Button label="Connecter mon agenda" onPress={connect} busy={busy} kind="glass" small />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14, marginBottom: 20 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
});
