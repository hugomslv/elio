// Racine : polices, session, thème sombre (DA v2), données partagées, garde de connexion et introduction.

import { Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold } from "@expo-google-fonts/geist";
import { GeistMono_400Regular, GeistMono_500Medium, GeistMono_600SemiBold } from "@expo-google-fonts/geist-mono";
import { Unbounded_500Medium, Unbounded_600SemiBold, Unbounded_700Bold } from "@expo-google-fonts/unbounded";
import { useFonts } from "expo-font";
import { DarkTheme, SplashScreen, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AiConsentProvider, useAiConsent } from "../lib/aiConsent";
import { ChatProvider } from "../lib/chat";
import { DatesProvider } from "../lib/importantDates";
import { IphoneProvider } from "../lib/iphone";
import { MascotLookRoot } from "../lib/mascotLook";
import { NotesProvider } from "../lib/notes";
import { NudgeProvider } from "../lib/nudges";
import { PeopleProvider } from "../lib/people";
import { ProfileProvider, useProfile } from "../lib/profile";
import { SessionProvider, useSession } from "../lib/session";
import { PendingShareProvider, ShareIntentRoot, useShareCapture } from "../lib/share";
import { TodayProvider } from "../lib/today";
import { usePushRegistration } from "../lib/usePushRegistration";
import { palette, useTheme } from "../theme";

SplashScreen.preventAutoHideAsync();

/** Pile de navigation : connexion, accord pour l'IA, introduction ou app, selon la session et le profil. */
function AppStack({ signedIn, consent, onboarding }: { signedIn: boolean; consent: boolean; onboarding: boolean }) {
  const p = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }}>
      <Stack.Protected guard={signedIn && consent && !onboarding}>
        <Stack.Screen name="(tabs)" />
        {/* Les écrans de détail ont leur propre barre du haut (boutons ronds en verre). */}
        <Stack.Screen name="person/[id]" />
        <Stack.Screen name="person/edit/[id]" options={{ presentation: "modal" }} />
        <Stack.Screen name="note/[id]" />
        <Stack.Screen name="mail" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="messages" />
        <Stack.Screen name="streak/index" />
        <Stack.Screen name="streak/evolution" />
        <Stack.Screen
          name="streak/celebrate"
          options={{ presentation: "transparentModal", animation: "fade", contentStyle: { backgroundColor: "transparent" } }}
        />
        <Stack.Screen name="streak/share" options={{ presentation: "modal" }} />
        <Stack.Screen name="streak/restart" options={{ presentation: "fullScreenModal", animation: "fade" }} />
        <Stack.Screen name="talk" options={{ presentation: "fullScreenModal", animation: "fade_from_bottom" }} />
        <Stack.Screen name="graph" options={{ animation: "fade_from_bottom" }} />
        <Stack.Screen name="notifications" options={{ presentation: "modal" }} />
        <Stack.Screen name="share" options={{ presentation: "modal" }} />
      </Stack.Protected>
      {/* Rien ne part vers l'IA avant l'accord (règle 5.1.2 d'Apple) : cet écran passe avant tout le reste. */}
      <Stack.Protected guard={signedIn && !consent}>
        <Stack.Screen name="consent" options={{ animation: "fade" }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && consent && onboarding}>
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
  const { ready: profileReady, showOnboarding } = useProfile();
  const { given: consent } = useAiConsent();
  const ready = profileReady && consent !== null;
  const open = ready && consent === true && !showOnboarding;
  const { session } = useSession();
  const p = useTheme();
  // Notifications proposées seulement une fois l'introduction terminée (l'écran est hors de sa pile).
  usePushRegistration(open ? (session?.user.id ?? null) : null);
  // Contenu reçu par le bouton Partager d'iOS : ouvert une fois connecté et l'introduction faite.
  useShareCapture(open);
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: p.bg }} />;
  return <AppStack signedIn consent={consent === true} onboarding={showOnboarding} />;
}

/** Données de l'utilisateur connecté ; remontées à neuf à chaque changement de compte. */
function UserData({ userId, children }: { userId: string; children: ReactNode }) {
  return (
    <ProfileProvider key={userId}>
      <IphoneProvider userId={userId}>
        <TodayProvider>
          <DatesProvider userId={userId}>
            <NudgeProvider userId={userId}>
              <PeopleProvider>
                <NotesProvider>
                  <ChatProvider>
                    <PendingShareProvider>{children}</PendingShareProvider>
                  </ChatProvider>
                </NotesProvider>
              </PeopleProvider>
            </NudgeProvider>
          </DatesProvider>
        </TodayProvider>
      </IphoneProvider>
    </ProfileProvider>
  );
}

/** Thème de la navigation, accordé à la DA v2 (l'app est toujours sombre). */
const navTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: palette.accent, background: palette.bg, card: palette.bg, text: palette.ink, border: palette.line },
};

function Root() {
  const { session, ready } = useSession();
  // Polices chargées sous l'écran de lancement : il ne disparaît qu'une fois tout prêt.
  const [fontsLoaded, fontError] = useFonts({
    Unbounded_500Medium,
    Unbounded_600SemiBold,
    Unbounded_700Bold,
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    Geist_700Bold,
    GeistMono_400Regular,
    GeistMono_500Medium,
    GeistMono_600SemiBold,
  });
  // Une police qui ne charge pas ne bloque pas l'app : le texte retombe sur la police système.
  const fontsReady = fontsLoaded || !!fontError;

  useEffect(() => {
    if (ready && fontsReady && !session) SplashScreen.hideAsync();
  }, [ready, fontsReady, session]);

  if (!ready || !fontsReady) return null;

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style="light" />
      {session ? (
        <UserData userId={session.user.id}>
          <AiConsentProvider userId={session.user.id}>
            <SignedIn />
          </AiConsentProvider>
        </UserData>
      ) : (
        <AppStack signedIn={false} consent={false} onboarding={false} />
      )}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* Les yeux d'Elio suivent le dernier toucher, n'importe où dans l'app. */}
        <MascotLookRoot>
          <ShareIntentRoot>
            <SessionProvider>
              <Root />
            </SessionProvider>
          </ShareIntentRoot>
        </MascotLookRoot>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
