import { StyleSheet, Text, View } from "react-native";
import { useGoogleAvailable, useGoogleConnect } from "../lib/google";
import { useIphone } from "../lib/iphone";
import { IPHONE } from "../lib/iphoneDevice";
import { type, useTheme } from "../theme";
import { Icon } from "./Icon";
import { useIphoneConnect } from "./IphoneSection";
import { Button, Card } from "./ui";

/** Invite à relier un agenda tant qu'aucun ne l'est : celui de l'iPhone en premier, Google sinon (si le serveur sait le faire). */
export function ConnectCard({ onDone }: { onDone: () => void }) {
  const p = useTheme();
  const google = useGoogleConnect(onDone);
  const googleOk = useGoogleAvailable() === true;
  const iphone = useIphoneConnect("calendar");
  const { lost, denied } = useIphone();
  const again = lost || denied.calendar;
  // Ni Calendrier de l'iPhone ici (Expo Go, Android) ni Google côté serveur : rien à proposer.
  if (!IPHONE && !googleOk) return null;

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <Icon name="cal" size={22} color={p.accent} />
        <View style={{ flex: 1 }}>
          <Text style={[type.subhead, { color: p.ink }]}>{again ? "Reconnecte le Calendrier de l'iPhone" : "Connecte ton agenda"}</Text>
          <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]}>
            {again
              ? "Elio n'a plus accès à ton calendrier : ce qu'il ajoute n'y arrive plus."
              : "Elio verra tes rendez-vous et placera tes tâches dans les trous."}
          </Text>
        </View>
      </View>
      {IPHONE ? <Button label="Calendrier de l'iPhone" onPress={iphone.connect} busy={iphone.busy} kind="glass" small /> : null}
      {again || !googleOk ? null : <Button label="Google Agenda" onPress={google.connect} busy={google.busy} kind={IPHONE ? "ghost" : "glass"} small />}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14, marginBottom: 20 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
});
