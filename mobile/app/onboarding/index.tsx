// Introduction, écran 1 : la mascotte se présente, puis une mini démo « tu dis → Elio range » :
// une phrase en vrac s'écrit, Elio réfléchit, et elle se range en trois cartes. Sobre, sans halo.

import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { ElioMascot } from "../../components/ElioMascot";
import { Icon, type IconName } from "../../components/Icon";
import { goToNextStep, OnboardingFrame } from "../../components/Onboarding";
import { DEMO_CARDS, DEMO_DURATION, DEMO_FINAL, DEMO_PHRASE, demoState, type DemoKind, type DemoState } from "../../lib/onboarding";
import { useProfile } from "../../lib/profile";
import { glass, type Palette, type, useTheme } from "../../theme";

const LOOK: Record<DemoKind, { icon: IconName; tint: (p: Palette) => string }> = {
  event: { icon: "cal", tint: (p) => p.school },
  task: { icon: "check", tint: (p) => p.accent },
  person: { icon: "gift", tint: (p) => p.neutral },
};

/** Fait avancer la démo (une image toutes les ~50 ms, arrêtée à la fin) ; immobile si « Réduire les animations ». */
function useDemo(): DemoState {
  const reduceMotion = useReducedMotion();
  const [state, setState] = useState<DemoState>(() => (reduceMotion ? DEMO_FINAL : demoState(0)));

  useEffect(() => {
    if (reduceMotion) {
      setState(DEMO_FINAL);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      const elapsed = Date.now() - started;
      setState(demoState(elapsed));
      if (elapsed >= DEMO_DURATION) clearInterval(timer);
    }, 50);
    return () => clearInterval(timer);
  }, [reduceMotion]);

  return state;
}

const DEMO_A11Y =
  "Exemple : tu écris «\u00a0dentiste jeudi 14h, appeler mamie, anniv de Léa le 3 mars\u00a0». " +
  "Elio en fait un rendez-vous chez le dentiste jeudi à 14 h, une tâche «\u00a0Appeler mamie\u00a0» et l'anniversaire de Léa le 3 mars.";

export default function WelcomeStep() {
  const p = useTheme();
  const reduceMotion = useReducedMotion();
  const { finishOnboarding } = useProfile();
  const demo = useDemo();
  const typing = demo.typed > 0 && demo.typed < DEMO_PHRASE.length;

  return (
    <OnboardingFrame
      step="bienvenue"
      hero={<ElioMascot size={112} mood={demo.mood} halo={false} />}
      title="Salut, moi c'est Elio"
      subtitle="Dis-moi tout en vrac. Je range dans ton agenda, ta to-do et tes proches."
      primary={{ label: "Commencer", onPress: () => goToNextStep("bienvenue") }}
      onSkip={finishOnboarding}
    >
      <View accessible accessibilityLabel={DEMO_A11Y}>
        <View style={[styles.said, glass(p)]}>
          <Text style={[type.eyebrow, { color: p.ink3 }]}>Tu dis</Text>
          <Text style={[type.callout, styles.saidText, { color: p.ink }]}>
            {DEMO_PHRASE.slice(0, demo.typed)}
            {typing ? <Text style={{ color: p.accent }}>|</Text> : null}
            {/* Le reste de la phrase, invisible, réserve la place : la carte ne change pas de taille. */}
            <Text style={{ color: "transparent" }}>{DEMO_PHRASE.slice(demo.typed)}</Text>
          </Text>
        </View>

        <View style={styles.arrow}>
          <Icon name="down" size={18} color={demo.cards > 0 ? p.accent : p.ink3} />
        </View>

        <View style={styles.cards}>
          {DEMO_CARDS.map((card, i) => {
            const look = LOOK[card.kind];
            const tint = look.tint(p);
            if (i >= demo.cards) return <View key={card.kind} style={[styles.card, styles.placeholder, { borderColor: p.line }]} />;
            return (
              <Animated.View
                key={card.kind}
                entering={reduceMotion ? undefined : FadeInDown.duration(320)}
                style={[styles.card, glass(p)]}
              >
                <Icon name={look.icon} size={18} color={tint} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.eyebrow, { color: p.ink3, fontSize: 10.5 }]}>{card.label}</Text>
                  <Text style={[type.subhead, { color: p.ink, marginTop: 2 }]}>{card.title}</Text>
                </View>
                <Text style={[type.mono, { color: p.ink2 }]}>{card.detail}</Text>
              </Animated.View>
            );
          })}
        </View>
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  said: { borderRadius: 20, paddingVertical: 14, paddingHorizontal: 18, gap: 8 },
  saidText: { fontFamily: type.subhead.fontFamily },
  arrow: { alignItems: "center", paddingVertical: 8 },
  cards: { gap: 8 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 16, minHeight: 60 },
  placeholder: { borderWidth: 1, borderStyle: "dashed" },
});
