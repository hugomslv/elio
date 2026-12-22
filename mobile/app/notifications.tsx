// Écran explicatif avant la fenêtre système d'autorisation des notifications (montré une fois, après la connexion).

import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioMark } from "../components/ElioMark";
import { Rise } from "../components/Rise";
import { Button } from "../components/ui";
import { rememberDismissed, requestAndRegister } from "../lib/pushDevice";
import { font, glass, type, useTheme } from "../theme";

const MOMENTS = [
  { time: "Le matin", text: "ta to-do du jour, dans l'ordre" },
  { time: "Dans la journée", text: "10 min avant, puis pour savoir si c'est fait" },
  { time: "Le soir", text: "le bilan, et ce qui glisse à demain" },
  { time: "Avant un anniversaire", text: "un rappel, avec des idées de cadeau" },
];

export default function NotificationsScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const decided = useRef(false);

  // Fermé d'un glissement sans choisir : même effet que « Plus tard ».
  useEffect(
    () => () => {
      if (!decided.current) void rememberDismissed();
    },
    [],
  );

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const enable = async () => {
    if (busy) return;
    decided.current = true;
    setBusy(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    // Refus ou erreur : iOS ne redemandera plus, rien d'autre à faire ici.
    await requestAndRegister().catch(() => false);
    close();
  };

  const later = async () => {
    decided.current = true;
    await rememberDismissed();
    close();
  };

  return (
    <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: 36, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.top}>
        <Rise index={0}>
          {/* Aperçu de la notification du matin, telle qu'elle arrivera sur l'écran verrouillé. */}
          <View style={[styles.preview, glass(p)]}>
            <ElioMark size={38} />
            <View style={styles.previewText}>
              <View style={styles.previewHead}>
                <Text style={[type.eyebrow, { color: p.ink2, fontSize: 11 }]}>Elio</Text>
                <Text style={[type.mono, { color: p.ink3, fontSize: 11.5 }]}>7:30</Text>
              </View>
              <Text style={[type.subhead, { color: p.ink }]}>Bonjour, voici ta journée</Text>
              <Text style={[type.footnote, { color: p.ink2 }]} numberOfLines={2}>
                08:15 Cours de maths{"\n"}17:00 Réviser l'anglais (45 min)
              </Text>
            </View>
          </View>
        </Rise>

        <Rise index={1}>
          <Text style={[type.largeTitle, styles.title, { color: p.ink, fontSize: 26, lineHeight: 32 }]} accessibilityRole="header">
            Elio t'envoie ta journée chaque matin
          </Text>
          <Text style={[type.body, styles.lead, { color: p.ink2 }]}>Tu choisis lesquelles tu gardes dans les réglages. Jamais de pub.</Text>
        </Rise>

        <Rise index={2} style={styles.moments}>
          {MOMENTS.map((m) => (
            <View key={m.time} style={styles.moment}>
              <View style={[styles.dot, { backgroundColor: p.accent }]} />
              <Text style={[type.callout, { color: p.ink2, flex: 1 }]}>
                <Text style={{ color: p.ink, fontFamily: font.semibold }}>{m.time}</Text> : {m.text}
              </Text>
            </View>
          ))}
        </Rise>
      </View>

      <View>
        <Button label="Activer les notifications" onPress={enable} busy={busy} />
        <Button label="Plus tard" kind="ghost" onPress={later} disabled={busy} style={styles.later} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 24, justifyContent: "space-between" },
  top: { gap: 28 },
  preview: { flexDirection: "row", gap: 12, padding: 14, borderRadius: 22, alignItems: "flex-start" },
  previewText: { flex: 1, gap: 2 },
  previewHead: { flexDirection: "row", justifyContent: "space-between" },
  title: { marginTop: 4 },
  lead: { marginTop: 10 },
  moments: { gap: 12 },
  moment: { flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  later: { marginTop: 4 },
});
