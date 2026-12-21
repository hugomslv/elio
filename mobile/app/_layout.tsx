// Racine : session, thème clair/sombre, données partagées, garde de connexion et introduction.

import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { useColorScheme, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ChatProvider } from "../lib/chat";
import { PeopleProvider } from "../lib/people";
import { ProfileProvider, useProfile } from "../lib/profile";
import { SessionProvider, useSession } from "../lib/session";
import { TodayProvider } from "../lib/today";
import { usePushRegistration } from "../lib/usePushRegistration";
import { dark, light, useTheme } from "../theme";

SplashScreen.preventAutoHideAsync();

/** Pile de navigation : connexion, introduction ou app, selon la session et le profil. */
function AppStack({ signedIn, onboarding }: { signedIn: boolean; onboarding: boolean }) {
  const p = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }}>
      <Stack.Protected guard={signedIn && !onboarding}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="person/[id]"
          options={{
            headerShown: true,
            title: "",
            headerBackTitle: "Personnes",
            headerShadowVisible: false,
            headerTintColor: p.accent,
            headerStyle: { backgroundColor: p.bg },
          }}
        />
        <Stack.Screen name="notifications" options={{ presentation: "modal" }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && onboarding}>
        <Stack.Screen name="onboarding" options={{ animation: "fade" }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

/** Compte connecté : on attend le profil (sous l'écran de lancement) pour savoir s'il faut l'introduction. */
function SignedIn() {
  const { ready, showOnboarding } = useProfile();
  const { session } = useSession();
  const p = useTheme();
  // Notifications proposées seulement une fois l'introduction terminée (l'écran est hors de sa pile).
  usePushRegistration(ready && !showOnboarding ? (session?.user.id ?? null) : null);
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: p.bg }} />;
  return <AppStack signedIn onboarding={showOnboarding} />;
}

/** Données de l'utilisateur connecté ; remontées à neuf à chaque changement de compte. */
function UserData({ userId, children }: { userId: string; children: ReactNode }) {
  return (
    <ProfileProvider key={userId}>
      <TodayProvider>
        <PeopleProvider>
          <ChatProvider>{children}</ChatProvider>
        </PeopleProvider>
      </TodayProvider>
    </ProfileProvider>
  );
}

function Root() {
  const { session, ready } = useSession();
  const scheme = useColorScheme();
  const p = scheme === "dark" ? dark : light;
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, primary: p.accent, background: p.bg, card: p.bg, text: p.ink, border: p.line },
  };

  useEffect(() => {
    if (ready && !session) SplashScreen.hideAsync();
  }, [ready, session]);

  if (!ready) return null;

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      {session ? (
        <UserData userId={session.user.id}>
          <SignedIn />
        </UserData>
      ) : (
        <AppStack signedIn={false} onboarding={false} />
      )}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <Root />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
