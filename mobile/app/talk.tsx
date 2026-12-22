// Parler à Elio (maquette v2) : la mascotte en gros bouton Parler, et la conversation au-dessus.
// La dictée passe par le micro du clavier iPhone : « Parler » ouvre la zone de saisie, prête à dicter.
// Pendant que tu parles, Elio écoute (il tremble et sautille à chaque mot dicté), réfléchit pendant l'appel,
// est content à la réponse, et s'endort la nuit ou après une longue pause.
// La reconnaissance vocale intégrée demandera un module natif (hors Expo Go).

import { router } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Composer } from "../components/Composer";
import { Conversation } from "../components/Conversation";
import { Icon } from "../components/Icon";
import { ElioMascot } from "../components/ElioMascot";
import { Rise } from "../components/Rise";
import { Button, Eyebrow, IconButton } from "../components/ui";
import { useChat } from "../lib/chat";
import { useTalkMood } from "../lib/useTalkMood";
import { useVoiceLevel } from "../lib/useVoiceLevel";
import { font, glass, type, useTheme } from "../theme";

const EXAMPLES = [
  "Exam de maths lundi à 8 h, je dois réviser 3 h avant",
  "Rappelle-moi l'anniv de Maya le 23 janvier",
  "Sport mardi et jeudi à 18 h",
];

export default function TalkScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { messages, thinking, draft, setDraft } = useChat();
  /** null : le gros bouton ; "voice" : saisie ouverte pour dicter ; "text" : saisie au clavier. */
  const [mode, setMode] = useState<null | "voice" | "text">(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const mood = useTalkMood({ listening: mode !== null, thinking, messages, draft });
  const level = useVoiceLevel(mode === "voice" && !thinking, draft);

  const open = (next: "voice" | "text") => {
    setMode(next);
    requestAnimationFrame(() => input.current?.focus());
  };
  // Arrivé avec un brouillon (« + » de Personnes, suggestions d'Aujourd'hui) : la saisie s'ouvre pour qu'on le voie,
  // une seule fois, à l'ouverture de l'écran.
  useEffect(() => {
    if (draft.trim()) open("text");
  }, []);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const empty = !messages.length && !thinking;

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top + 12 }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.top}>
        <IconButton icon="x" label="Fermer" onPress={close} />
        <View style={styles.topTitle}>
          <Eyebrow>{thinking ? "Elio réfléchit" : mode ? "Elio t'écoute" : "Parle à Elio"}</Eyebrow>
        </View>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        {empty ? (
          <Rise>
            <Text style={[styles.prompt, { color: p.ink }]} accessibilityRole="header">
              Dis-moi tout en vrac.
            </Text>
            <Text style={[type.callout, { color: p.ink2, marginTop: 10 }]}>
              Rendez-vous, choses à faire, ce que tu apprends sur tes proches : je range tout.
            </Text>
            <View style={styles.examples}>
              {EXAMPLES.map((e) => (
                <Pressable
                  key={e}
                  onPress={() => {
                    setDraft(e);
                    open("text");
                  }}
                  style={({ pressed }) => [styles.example, glass(p), pressed && { opacity: 0.7 }]}
                  accessibilityRole="button"
                  accessibilityHint="Préremplit le message pour Elio"
                >
                  <Text style={[type.callout, { color: p.ink }]}>« {e} »</Text>
                </Pressable>
              ))}
            </View>
          </Rise>
        ) : (
          <Conversation messages={messages} thinking={thinking} />
        )}
      </ScrollView>

      {mode ? (
        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <ElioMascot size={72} mood={mood} level={level} style={styles.listening} />
          {mode === "voice" ? (
            <View style={styles.hint}>
              <Icon name="mic" size={15} color={p.accent} />
              <Text style={[type.footnote, { color: p.ink2, flex: 1 }]}>Touche le micro du clavier pour dicter, puis envoie.</Text>
            </View>
          ) : null}
          <Composer inputRef={input} placeholder={mode === "voice" ? "Je t'écoute…" : "Dis-le à Elio…"} onBlur={() => setMode(null)} />
        </View>
      ) : (
        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <IconButton icon="kbd" label="Écrire plutôt" onPress={() => open("text")} />
          <Pressable
            onPress={() => open("voice")}
            style={({ pressed }) => [styles.talk, pressed && { transform: [{ scale: 0.95 }] }]}
            accessibilityRole="button"
            accessibilityLabel="Parler"
            accessibilityHint="Ouvre la saisie : touche le micro du clavier pour dicter"
          >
            <ElioMascot size={96} mood={mood} />
            <Text style={[type.button, { color: p.ink }]}>Parler</Text>
          </Pressable>
          <Button label="Terminé" kind="glass" small onPress={close} style={styles.done} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20 },
  topTitle: { flex: 1, alignItems: "center" },
  body: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24, flexGrow: 1 },
  prompt: { fontFamily: font.medium, fontSize: 24, lineHeight: 32 },
  examples: { gap: 8, marginTop: 24 },
  example: { borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14 },
  composer: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  hint: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 6 },
  bottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 8 },
  talk: { alignItems: "center", gap: 14 },
  listening: { alignSelf: "center", marginBottom: 6 },
  done: { minWidth: 96 },
});
