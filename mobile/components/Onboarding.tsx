// Cadre commun des écrans d'introduction (ELIO-37) : barre de progression fine, retour, « Passer » discret,
// mascotte facultative, titre, contenu et bouton principal en bas. Fond noir, aucun halo.

import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { nextStep, ONBOARDING_STEPS, stepLabel, stepNumber, stepProgress, stepRoute, type OnboardingStep } from "../lib/onboarding";
import { glass, type, useTheme } from "../theme";
import { CheckCircle } from "./CheckCircle";
import { Icon } from "./Icon";
import { Rise } from "./Rise";
import { Button } from "./ui";

/** Passe à l'écran suivant du parcours (le dernier écran termine l'introduction lui-même). */
export function goToNextStep(step: OnboardingStep) {
  const next = nextStep(step);
  if (next) router.push(stepRoute(next));
}

/** Barre fine et continue : elle part de l'écran précédent et glisse jusqu'à l'écran courant. */
function Progress({ step }: { step: OnboardingStep }) {
  const p = useTheme();
  const reduceMotion = useReducedMotion();
  const target = stepProgress(step);
  const fill = useSharedValue(reduceMotion ? target : Math.max(0, target - 1 / ONBOARDING_STEPS.length));

  useEffect(() => {
    fill.value = reduceMotion ? target : withTiming(target, { duration: 520, easing: Easing.bezier(0.2, 0.8, 0.2, 1) });
  }, [fill, target, reduceMotion]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  return (
    <View
      style={[styles.track, { backgroundColor: p.surface2 }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={stepLabel(step)}
      accessibilityValue={{ min: 1, max: ONBOARDING_STEPS.length, now: stepNumber(step) }}
    >
      <Animated.View style={[styles.fill, { backgroundColor: p.accent }, fillStyle]} />
    </View>
  );
}

export function OnboardingFrame({
  step,
  hero,
  title,
  subtitle,
  children,
  primary,
  secondary,
  onSkip,
  skipLabel = "Passer",
  error,
}: {
  step: OnboardingStep;
  /** Au-dessus du titre (la mascotte). */
  hero?: ReactNode;
  title: string;
  subtitle?: string;
  children?: ReactNode;
  primary: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean };
  /** Action discrète sous le bouton principal (« Plus tard »…). */
  secondary?: { label: string; onPress: () => void; disabled?: boolean };
  /** « Passer » en haut à droite. */
  onSkip?: () => void;
  skipLabel?: string;
  error?: string | null;
}) {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const canGoBack = stepNumber(step) > 1 && router.canGoBack();

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top + 8 }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.top}>
        {canGoBack ? (
          <Pressable onPress={() => router.back()} hitSlop={12} style={styles.topButton} accessibilityRole="button" accessibilityLabel="Retour">
            <Icon name="back" size={22} color={p.ink2} />
          </Pressable>
        ) : (
          <View style={styles.topButton} />
        )}
        <Progress step={step} />
        {onSkip ? (
          <Pressable
            onPress={onSkip}
            hitSlop={12}
            style={[styles.topButton, styles.skip]}
            accessibilityRole="button"
            accessibilityLabel={skipLabel}
          >
            <Text style={[type.footnote, { color: p.ink3 }]}>{skipLabel}</Text>
          </Pressable>
        ) : (
          <View style={[styles.topButton, styles.skip]} />
        )}
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {hero ? <View style={styles.hero}>{hero}</View> : null}
        <Rise>
          <Text style={[type.largeTitle, { color: p.ink }]} accessibilityRole="header">
            {title}
          </Text>
        </Rise>
        {subtitle ? (
          <Rise index={1}>
            <Text style={[type.body, styles.subtitle, { color: p.ink2 }]}>{subtitle}</Text>
          </Rise>
        ) : null}
        <Rise index={2} style={styles.content}>
          {children}
        </Rise>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        {error ? (
          <Text style={[type.footnote, styles.error, { color: p.danger }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <Button
          label={primary.label}
          onPress={() => {
            Haptics.selectionAsync().catch(() => undefined);
            primary.onPress();
          }}
          disabled={primary.disabled}
          busy={primary.busy}
        />
        {secondary ? (
          <Button label={secondary.label} kind="ghost" onPress={secondary.onPress} disabled={secondary.disabled} style={styles.secondary} />
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

/** Carte de choix (radio) : titre, explication, coche quand elle est choisie. */
export function ChoiceCard({
  title,
  body,
  selected,
  onPress,
}: {
  title: string;
  body: string;
  selected: boolean;
  onPress: () => void;
}) {
  const p = useTheme();
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      style={({ pressed }) => [
        styles.choice,
        glass(p),
        selected && { backgroundColor: p.accentSoft, borderColor: p.accentEdge },
        pressed && { opacity: 0.85 },
      ]}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
    >
      <View style={{ flex: 1 }}>
        <Text style={[type.subhead, { color: p.ink }]}>{title}</Text>
        <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]}>{body}</Text>
      </View>
      <CheckCircle checked={selected} size={24} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8, height: 44 },
  topButton: { minWidth: 56, height: 44, justifyContent: "center", paddingHorizontal: 4 },
  skip: { alignItems: "flex-end" },
  track: { flex: 1, height: 3, borderRadius: 99, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 99 },
  body: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 24 },
  hero: { alignItems: "center", marginTop: 8, marginBottom: 28 },
  subtitle: { marginTop: 10 },
  content: { marginTop: 28 },
  footer: { paddingHorizontal: 24, paddingTop: 8 },
  error: { textAlign: "center", marginBottom: 12 },
  secondary: { marginTop: 2 },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, padding: 16 },
});
