// Racine : session, thème clair/sombre, données partagées et garde de connexion.

import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ChatProvider } from "../lib/chat";
import { PeopleProvider } from "../lib/people";
import { SessionProvider, useSession } from "../lib/session";
import { TodayProvider } from "../lib/today";
import { usePushRegistration } from "../lib/usePushRegistration";
import { dark, light } from "../theme";

SplashScreen.preventAutoHideAsync();

/** Données de l'utilisateur connecté ; remontées à neuf à chaque changement de compte. */
function UserData({ userId, children }: { userId: string; children: ReactNode }) {
  return (
    <TodayProvider key={userId}>
      <PeopleProvider>
        <ChatProvider>{children}</ChatProvider>
      </PeopleProvider>
    </TodayProvider>
  );
}

function Root() {
  const { session, ready } = useSession();
  usePushRegistration(session?.user.id ?? null);
  const scheme = useColorScheme();
  const p = scheme === "dark" ? dark : light;
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, primary: p.accent, background: p.bg, card: p.bg, text: p.ink, border: p.line },
  };

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  const stack = (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }}>
      <Stack.Protected guard={!!session}>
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
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      {session ? <UserData userId={session.user.id}>{stack}</UserData> : stack}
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
