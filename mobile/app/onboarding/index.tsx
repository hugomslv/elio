// Introduction, étape 1 (maquette v2) : la démo « tu dis → Elio range », puis « Commencer ».

import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioMark } from "../../components/ElioMark";
import { Icon, type IconName } from "../../components/Icon";
import { Rise } from "../../components/Rise";
import { Button, Card, Title } from "../../components/ui";
import { useProfile } from "../../lib/profile";
import { type, useTheme } from "../../theme";

/** Ce qu'Elio a rangé dans la démo : une ligne par élément. */
const SORTED: { icon: IconName; tone: "school" | "accent"; title: string; where: string }[] = [
  { icon: "cal", tone: "school", title: "Dentiste", where: "jeu. 14:00" },
  { icon: "check", tone: "accent", title: "Appeler mamie", where: "To-do" },
];

export default function WelcomeStep() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { finishOnboarding } = useProfile();

  return (
    <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.top}>
        <ElioMark size={30} wordmark />
        <Button label="Passer" kind="ghost" small onPress={finishOnboarding} />
      </View>

      <View style={styles.demo} accessible accessibilityLabel="Exemple : tu dis « Dentiste jeudi 14 h, et rappelle-moi d'appeler mamie. » Elio range le dentiste dans ton agenda jeudi à 14 h et « Appeler mamie » dans ta to-do.">
        <Rise index={1}>
          <Card style={styles.said}>
            <Icon name="mic" size={18} color={p.accent} />
            <Text style={[type.callout, styles.saidText, { color: p.ink }]}>
              « Dentiste jeudi 14 h, et rappelle-moi d'appeler mamie. »
            </Text>
          </Card>
        </Rise>
        <Rise index={4} style={styles.arrow}>
          <Icon name="down" size={18} color={p.ink3} />
        </Rise>
        <Rise index={6}>
          <Card style={styles.sorted}>
            {SORTED.map((s, i) => (
              <View key={s.title} style={[styles.sortedRow, i > 0 && { borderTopColor: p.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
                <Icon name={s.icon} size={18} color={s.tone === "school" ? p.school : p.accent} />
                <Text style={[type.subhead, { color: p.ink, flex: 1 }]}>{s.title}</Text>
                <Text style={[type.mono, { color: p.ink2 }]}>{s.where}</Text>
              </View>
            ))}
          </Card>
        </Rise>
      </View>

      <View style={{ flex: 1 }} />

      <Rise index={8} style={styles.copy}>
        <Title size={30}>{"Tu parles.\nElio range ta vie."}</Title>
        <Text style={[type.callout, { color: p.ink2 }]}>Agenda, to-do, proches, notes. Dis tout en vrac, Elio s'occupe du reste.</Text>
      </Rise>
      <Rise index={9}>
        <Button label="Commencer" onPress={() => router.push("/onboarding/name")} />
      </Rise>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 24 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  demo: { marginTop: 40, gap: 10 },
  said: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 16, paddingHorizontal: 18, borderRadius: 20 },
  saidText: { flex: 1, fontFamily: type.subhead.fontFamily },
  arrow: { alignItems: "center" },
  sorted: { paddingVertical: 4, paddingHorizontal: 18, borderRadius: 20 },
  sortedRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  copy: { gap: 12, marginBottom: 24 },
});
