import { StyleSheet, Text, View } from "react-native";
import { useGoogleConnect } from "../lib/google";
import { IPHONE } from "../lib/iphoneDevice";
import { type, useTheme } from "../theme";
import { Icon } from "./Icon";
import { useIphoneConnect } from "./IphoneSection";
import { Button, Card } from "./ui";

/** Invite à relier un agenda tant qu'aucun ne l'est : celui de l'iPhone en premier, Google sinon. */
export function ConnectCard({ onDone }: { onDone: () => void }) {
  const p = useTheme();
  const google = useGoogleConnect(onDone);
  const iphone = useIphoneConnect("calendar");

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <Icon name="cal" size={22} color={p.accent} />
        <View style={{ flex: 1 }}>
          <Text style={[type.subhead, { color: p.ink }]}>Connecte ton agenda</Text>
          <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]}>
            Elio verra tes rendez-vous et placera tes tâches dans les trous.
          </Text>
        </View>
      </View>
      {IPHONE ? <Button label="Calendrier de l'iPhone" onPress={iphone.connect} busy={iphone.busy} kind="glass" small /> : null}
      <Button label="Google Agenda" onPress={google.connect} busy={google.busy} kind={IPHONE ? "ghost" : "glass"} small />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14, marginBottom: 20 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
});
