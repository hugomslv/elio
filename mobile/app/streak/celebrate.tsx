// La fête d'un jour tenu ou d'une journée parfaite (ELIO-42) : une feuille par-dessus Aujourd'hui.

import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioMascot } from "../../components/ElioMascot";
import { OrbitRing } from "../../components/streak/OrbitRing";
import { Button, Eyebrow, Title } from "../../components/ui";
import { celebrationText, orbitFill } from "../../lib/streak";
import { useToday } from "../../lib/today";
import { type, useTheme } from "../../theme";

export default function CelebrateScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { celebration, dismissCelebration } = useToday();
  // Gardée ici, et retirée tout de suite du contexte : sinon elle se rouvrirait au retour sur Aujourd'hui.
  const [shown] = useState(celebration);

  useEffect(dismissCelebration, [dismissCelebration]);
  useEffect(() => {
    if (!shown) router.back();
  }, [shown]);
  if (!shown) return null;

  const text = celebrationText(shown);
  return (
    <View style={styles.screen}>
      <Pressable style={styles.backdrop} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Fermer" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
        <OrbitRing size={188} fill={orbitFill(shown.streak.current)} stroke={4} drawLast={shown.kind === "held"}>
          <ElioMascot size={104} mood="content" ring={false} />
        </OrbitRing>
        <View style={styles.text}>
          <Eyebrow>{text.eyebrow}</Eyebrow>
          <Title size={26} style={styles.center}>{text.title}</Title>
          <Text style={[type.callout, styles.center, { color: p.ink2 }]}>{text.body}</Text>
        </View>
        <View style={styles.actions}>
          <Button label="Continuer" onPress={() => router.back()} />
          <Button label="Partager ma série" kind="ghost" onPress={() => router.replace("/streak/share")} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "flex-end" },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(3, 4, 6, 0.72)" },
  sheet: {
    alignItems: "center",
    gap: 20,
    paddingTop: 34,
    paddingHorizontal: 24,
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
    borderTopWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    backgroundColor: "#0D0F14",
  },
  text: { alignItems: "center", gap: 12 },
  center: { textAlign: "center" },
  actions: { alignSelf: "stretch", gap: 4 },
});
