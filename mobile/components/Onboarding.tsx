// Cadre commun des écrans d'introduction : progression, retour, « Passer », titre et gros bouton.

import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useRef, type ReactNode } from "react";
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { glass, type, useTheme } from "../theme";
import { CheckCircle } from "./CheckCircle";
import { Icon } from "./Icon";
import { Rise } from "./Rise";
import { Button } from "./ui";

export const ONBOARDING_STEPS = 5;

/** Barre en segments : les étapes passées sont pleines, l'étape courante se remplit à l'arrivée. */
function Progress({ step }: { step: number }) {
  const p = useTheme();
  const fill = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fill, {
      toValue: 1,
      duration: 520,
      delay: 120,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      useNativeDriver: false,
    }).start();
  }, [fill]);

  const width = fill.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  return (
    <View style={styles.progress} accessibilityLabel={`Étape ${step} sur ${ONBOARDING_STEPS}`} accessibilityRole="progressbar">
      {Array.from({ length: ONBOARDING_STEPS }, (_, i) => (
        <View key={i} style={[styles.segment, { backgroundColor: p.surface2 }]}>
          {i + 1 < step ? <View style={[styles.segmentFill, { backgroundColor: p.accent, width: "100%" }]} /> : null}
          {i + 1 === step ? <Animated.View style={[styles.segmentFill, { backgroundColor: p.accent, width }]} /> : null}
        </View>
      ))}
    </View>
  );
}

/** Gros bouton plein cyan, pour l'action principale d'un écran. */
export function BigButton({
  label,
  onPress,
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <Button
      label={label}
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      disabled={disabled}
      busy={busy}
    />
  );
}

export function OnboardingFrame({
  step,
  title,
  subtitle,
  children,
  primary,
  onSkip,
  skipLabel = "Passer",
  error,
}: {
  step: number;
  title: string;
  subtitle?: string;
  children?: ReactNode;
  primary: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean };
  /** Étape facultative : bouton « Passer » en haut à droite. */
  onSkip?: () => void;
  skipLabel?: string;
  error?: string | null;
}) {
  const p = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top + 8 }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.top}>
        {step > 1 && router.canGoBack() ? (
          <Pressable onPress={() => router.back()} hitSlop={12} style={styles.topButton} accessibilityRole="button" accessibilityLabel="Retour">
            <Icon name="back" size={24} color={p.ink2} />
          </Pressable>
        ) : (
          <View style={styles.topButton} />
        )}
        <Progress step={step} />
        {onSkip ? (
          <Pressable onPress={onSkip} hitSlop={12} style={[styles.topButton, styles.skip]} accessibilityRole="button">
            <Text style={[type.subhead, { color: p.ink2 }]}>{skipLabel}</Text>
          </Pressable>
        ) : (
          <View style={[styles.topButton, styles.skip]} />
        )}
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Rise>
          <Text style={[styles.title, { color: p.ink }]} accessibilityRole="header">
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

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        {error ? (
          <Text style={[type.footnote, styles.error, { color: p.danger }]} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <BigButton {...primary} />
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
        Haptics.selectionAsync();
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
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 12, height: 44 },
  topButton: { minWidth: 56, height: 44, justifyContent: "center" },
  skip: { alignItems: "flex-end" },
  progress: { flex: 1, flexDirection: "row", gap: 6 },
  segment: { flex: 1, height: 4, borderRadius: 99, overflow: "hidden" },
  segmentFill: { height: "100%", borderRadius: 99 },
  body: { paddingHorizontal: 24, paddingTop: 28, paddingBottom: 24 },
  title: { ...type.largeTitle, fontSize: 28, lineHeight: 34 },
  subtitle: { marginTop: 10 },
  content: { marginTop: 28 },
  footer: { paddingHorizontal: 24, paddingTop: 8 },
  error: { textAlign: "center", marginBottom: 12 },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, padding: 16 },
});
