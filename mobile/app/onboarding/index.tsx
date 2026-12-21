// Introduction, étape 1 : Elio se présente.

import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useRef, type ComponentProps } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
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

/** Le logo posé sur deux halos corail, le plus large respire doucement. */
function Hero() {
  const p = useTheme();
  const breath = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breath]);
  const scale = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
  return (
    <View style={styles.hero}>
      <Animated.View style={[styles.halo, styles.haloOuter, { backgroundColor: p.accentSoft, transform: [{ scale }] }]} />
      <View style={[styles.halo, styles.haloInner, { backgroundColor: p.accentSoft }]} />
      <ElioMark size={88} />
    </View>
  );
}

export default function WelcomeStep() {
  const p = useTheme();
  const { finishOnboarding } = useProfile();
  const tints = [p.accent, p.school, p.task];
  const softs = [p.accentSoft, p.schoolSoft, p.taskSoft];

  return (
    <OnboardingFrame
      step={1}
      hero={<Hero />}
      title="Salut, moi c'est Elio."
      subtitle="Je range ta semaine entre tes cours, ton boulot et tout le reste. On règle l'essentiel en moins d'une minute."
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
  hero: { width: 168, height: 168, alignItems: "center", justifyContent: "center", marginLeft: -40, marginBottom: -20 },
  halo: { position: "absolute", borderRadius: 999 },
  haloOuter: { width: 168, height: 168, opacity: 0.6 },
  haloInner: { width: 124, height: 124 },
  points: { gap: 18 },
  point: { flexDirection: "row", alignItems: "center", gap: 14 },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
