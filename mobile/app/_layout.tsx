// Racine : session, thème clair/sombre, données partagées et garde de connexion.

import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ChatProvider } from "../lib/chat";
import { NotesProvider } from "../lib/notes";
import { PeopleProvider } from "../lib/people";
import { SessionProvider, useSession } from "../lib/session";
import { TodayProvider } from "../lib/today";
import { dark, light } from "../theme";

SplashScreen.preventAutoHideAsync();

/** Données de l'utilisateur connecté ; remontées à neuf à chaque changement de compte. */
function UserData({ userId, children }: { userId: string; children: ReactNode }) {
  return (
    <TodayProvider key={userId}>
      <PeopleProvider>
        <NotesProvider>
          <ChatProvider>{children}</ChatProvider>
        </NotesProvider>
      </PeopleProvider>
    </TodayProvider>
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
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  /** En-tête discret des écrans de détail (fiche personne, note). */
  const detailHeader = {
    headerShown: true,
    title: "",
    headerShadowVisible: false,
    headerTintColor: p.accent,
    headerStyle: { backgroundColor: p.bg },
  };

  const stack = (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }}>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="person/[id]" options={{ ...detailHeader, headerBackTitle: "Retour" }} />
        <Stack.Screen name="note/[id]" options={{ ...detailHeader, headerBackTitle: "Notes" }} />
        <Stack.Screen name="graph" options={{ animation: "fade_from_bottom" }} />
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
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SessionProvider>
          <Root />
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
