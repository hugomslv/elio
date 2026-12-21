// Introduction, étape 1 : Elio se présente.

import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";
import { ElioMark } from "../../components/ElioMark";
import { OnboardingFrame } from "../../components/Onboarding";
import { Rise } from "../../components/Rise";
import { useProfile } from "../../lib/profile";
import { type, useTheme } from "../../theme";

const POINTS: { icon: ComponentProps<typeof Ionicons>["name"]; text: string }[] = [
  { icon: "chatbubble-ellipses", text: "Tu me dis ce que tu as à faire, en écrivant ou à la voix." },
  { icon: "calendar", text: "Je trouve le bon moment entre tes cours et tes rendez-vous." },
  { icon: "sparkles", text: "Si ta journée bouge, je réorganise tout et je te préviens." },
];

export default function WelcomeStep() {
  const p = useTheme();
  const { finishOnboarding } = useProfile();
  const tints = [p.accent, p.school, p.task];
  const softs = [p.accentSoft, p.schoolSoft, p.taskSoft];

  return (
    <OnboardingFrame
      step={1}
      hero={<ElioMark size={88} />}
      title="Salut, moi c'est Elio."
      subtitle="Ton assistant de la vie de tous les jours. On règle l'essentiel en moins d'une minute."
      primary={{ label: "On commence", onPress: () => router.push("/onboarding/name") }}
      onSkip={finishOnboarding}
    >
      <View style={styles.points}>
        {POINTS.map((point, i) => (
          <Rise key={point.text} index={i + 3} style={styles.point}>
            <View style={[styles.icon, { backgroundColor: softs[i] }]}>
              <Ionicons name={point.icon} size={20} color={tints[i]} />
            </View>
            <Text style={[type.body, { color: p.ink, flex: 1 }]}>{point.text}</Text>
          </Rise>
        ))}
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  points: { gap: 18 },
  point: { flexDirection: "row", alignItems: "center", gap: 14 },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
