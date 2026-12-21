// Écran explicatif avant la fenêtre système d'autorisation des notifications (montré une fois, après la connexion).

import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioMark } from "../components/ElioMark";
import { Rise } from "../components/Rise";
import { rememberDismissed, requestAndRegister } from "../lib/pushDevice";
import { raised, type, useTheme } from "../theme";

const MOMENTS = [
  { time: "Le matin", text: "ta to-do du jour, dans l'ordre" },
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
          <View style={[styles.preview, { backgroundColor: p.surface }, raised(p)]}>
            <ElioMark size={38} flat />
            <View style={styles.previewText}>
              <View style={styles.previewHead}>
                <Text style={[type.caption, { color: p.ink2 }]}>ELIO</Text>
                <Text style={[type.caption, { color: p.ink3, fontWeight: "400" }]}>7:30</Text>
              </View>
              <Text style={[type.subhead, { color: p.ink }]}>Bonjour, voici ta journée</Text>
              <Text style={[type.footnote, { color: p.ink2 }]} numberOfLines={2}>
                08:15 Cours de maths{"\n"}17:00 Réviser l'anglais (45 min)
              </Text>
            </View>
          </View>
        </Rise>

        <Rise index={1}>
          <Text style={[type.largeTitle, styles.title, { color: p.ink }]} accessibilityRole="header">
            Elio t'envoie ta journée chaque matin
          </Text>
          <Text style={[type.body, styles.lead, { color: p.ink2 }]}>Trois moments, pas plus. Jamais de pub.</Text>
        </Rise>

        <Rise index={2} style={styles.moments}>
          {MOMENTS.map((m) => (
            <View key={m.time} style={styles.moment}>
              <View style={[styles.dot, { backgroundColor: p.accent }]} />
              <Text style={[type.callout, { color: p.ink2, flex: 1 }]}>
                <Text style={{ color: p.ink, fontWeight: "600" }}>{m.time}</Text> : {m.text}
              </Text>
            </View>
          ))}
        </Rise>
      </View>

      <View>
        <Pressable
          onPress={enable}
          disabled={busy}
          style={({ pressed }) => [styles.button, { backgroundColor: p.accent, opacity: pressed || busy ? 0.85 : 1 }]}
          accessibilityRole="button"
        >
          {busy ? <ActivityIndicator color="white" /> : <Text style={styles.buttonText}>Activer les notifications</Text>}
        </Pressable>
        <Pressable onPress={later} disabled={busy} hitSlop={8} style={styles.later} accessibilityRole="button">
          <Text style={[type.callout, { color: p.ink2, fontWeight: "600" }]}>Plus tard</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 24, justifyContent: "space-between" },
  top: { gap: 28 },
  preview: { flexDirection: "row", gap: 12, padding: 14, borderRadius: 20, alignItems: "flex-start" },
  previewText: { flex: 1, gap: 2 },
  previewHead: { flexDirection: "row", justifyContent: "space-between" },
  title: { marginTop: 4 },
  lead: { marginTop: 10 },
  moments: { gap: 12 },
  moment: { flexDirection: "row", alignItems: "center", gap: 12 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  button: { borderRadius: 16, paddingVertical: 15, alignItems: "center", minHeight: 52, justifyContent: "center" },
  buttonText: { color: "white", fontWeight: "600", fontSize: 17 },
  later: { alignItems: "center", paddingVertical: 14 },
});
