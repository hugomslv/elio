// Introduction (ELIO-37) : six écrans plein écran, enchaînés par glissement (ordre : lib/onboarding.ts).

import { Stack } from "expo-router";
import { useTheme } from "../../theme";

export default function OnboardingLayout() {
  const p = useTheme();
  return (
    <Stack
      screenOptions={{ headerShown: false, animation: "slide_from_right", contentStyle: { backgroundColor: p.bg } }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="name" />
      <Stack.Screen name="rhythm" />
      <Stack.Screen name="calendar" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="message" />
    </Stack>
  );
}
