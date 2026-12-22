// Parler à Elio (maquette v2, au niveau de la planche depuis ELIO-47) : la mascotte en gros bouton Parler,
// « Écrire plutôt » à gauche, « Valider » à droite ; au-dessus, ta phrase en citation et ce qu'Elio a compris.
// Dans un build natif (ELIO-34), « Parler » écoute vraiment : ta phrase s'affiche en direct, le halo suit ta voix,
// et elle part chez Elio après ~1,5 s de silence (ou un nouvel appui). En cas d'échec, retour au clavier.
// Dans Expo Go, la dictée passe par le micro du clavier iPhone : « Parler » ouvre la zone de saisie, prête à dicter.
// Elio écoute (il tremble et sautille à chaque mot), réfléchit pendant l'appel, est content à la réponse,
// et s'endort la nuit ou après une longue pause.
// elio://talk?listen=1 ouvre l'écran directement en écoute (Siri, bouton Action, widget plus tard).

import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Composer } from "../components/Composer";
import { Conversation } from "../components/Conversation";
import { Icon } from "../components/Icon";
import { ElioMascot } from "../components/ElioMascot";
import { Rise } from "../components/Rise";
import { Eyebrow, IconButton } from "../components/ui";
import { useChat } from "../lib/chat";
import { dictationMessage, initialTalkMode } from "../lib/dictation";
import { useDictation } from "../lib/useDictation";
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
  const { messages, thinking, draft, setDraft, send } = useChat();
  const { listen } = useLocalSearchParams<{ listen?: string }>();
  /**
   * null : le gros bouton ; "listen" : vraie dictée en cours ; "voice" : saisie ouverte pour le micro du clavier ;
   * "text" : saisie au clavier.
   */
  const [mode, setMode] = useState<null | "listen" | "voice" | "text">(null);
  /** Pourquoi la dictée n'a pas marché, affiché au-dessus du clavier. */
  const [notice, setNotice] = useState<string | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const thinkingRef = useRef(thinking);
  thinkingRef.current = thinking;
  /** Ajoute ce qui a été entendu à la saisie (sans écraser un brouillon). */
  const keep = (heard: string) => {
    if (heard) setDraft((current) => [current.trim(), heard].filter(Boolean).join(" "));
  };
  const open = (next: "voice" | "text") => {
    setMode(next);
    requestAnimationFrame(() => input.current?.focus());
  };
  const dictation = useDictation({
    // Même chemin que l'envoi au clavier : en cas d'échec, la phrase reste dans la saisie pour réessayer.
    onPhrase: async (text) => {
      // Elio répond encore au message précédent : pas de double envoi, la phrase attend dans la saisie.
      if (thinkingRef.current) {
        keep(text);
        open("text");
        return;
      }
      setMode(null);
      if (!(await send(text)).ok) setDraft((current) => current || text);
    },
    onFail: (error, heard) => {
      keep(heard);
      setNotice(dictationMessage(error));
      open("text");
    },
  });
  const startListening = () => {
    setNotice(null);
    setMode("listen");
    dictation.toggle();
  };
  /** « Clavier » pendant l'écoute : on coupe et on garde ce qui a été entendu dans la saisie. */
  const toKeyboard = () => {
    keep(dictation.cancel());
    open("text");
  };
  const talk = () => (dictation.available ? startListening() : open("voice"));

  const listening = mode === "listen";
  // Écoute annulée (nouvel appui pendant le démarrage) : retour au gros bouton.
  const phase = dictation.state.phase;
  useEffect(() => {
    if (listening && phase === "idle") setMode(null);
  }, [listening, phase]);
  const mood = useTalkMood({ listening: mode !== null, thinking, messages, draft: listening ? dictation.transcript : draft });
  const simulated = useVoiceLevel(mode === "voice" && !thinking, draft);
  const level = listening ? dictation.level : simulated;

  // À l'ouverture de l'écran, une seule fois : un brouillon (« + » de Personnes, suggestions d'Aujourd'hui) ouvre
  // la saisie pour qu'on le voie ; elio://talk?listen=1 lance l'écoute.
  useEffect(() => {
    const initial = initialTalkMode({ draft, listen, dictation: dictation.available });
    if (initial === "listen") startListening();
    else if (initial) open(initial);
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
          <Eyebrow>{thinking ? "Elio réfléchit" : "Elio t'écoute"}</Eyebrow>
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
                  <Text style={[type.callout, { color: p.ink }]}>{`«\u00a0${e}\u00a0»`}</Text>
                </Pressable>
              ))}
            </View>
          </Rise>
        ) : (
          <Conversation messages={messages} thinking={thinking} />
        )}
      </ScrollView>

      {listening ? (
        <View style={[styles.listen, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <Text
            style={[styles.heard, { color: dictation.transcript ? p.ink : p.ink3 }]}
            accessibilityLiveRegion="polite"
            numberOfLines={6}
          >
            {dictation.transcript ? `«\u00a0${dictation.transcript}\u00a0»` : "Je t'écoute…"}
          </Text>
          <View style={styles.bottom}>
            <IconButton icon="kbd" label="Passer au clavier" onPress={toKeyboard} />
            <Pressable
              onPress={dictation.toggle}
              style={({ pressed }) => [styles.talk, pressed && { transform: [{ scale: 0.95 }] }]}
              accessibilityRole="button"
              accessibilityLabel="Envoyer à Elio"
              accessibilityHint="Arrête l'écoute et envoie ta phrase"
            >
              <ElioMascot size={88} mood={mood} level={level} />
              <Text style={[styles.talkLabel, { color: p.ink2 }]}>Touche pour envoyer</Text>
            </Pressable>
            <View style={{ width: 44 }} />
          </View>
        </View>
      ) : mode ? (
        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <ElioMascot size={72} mood={mood} level={level} style={styles.listening} />
          {mode === "voice" ? (
            <View style={styles.hint}>
              <Icon name="mic" size={15} color={p.accent} />
              <Text style={[type.footnote, { color: p.ink2, flex: 1 }]}>Touche le micro du clavier pour dicter, puis envoie.</Text>
            </View>
          ) : null}
          {notice ? (
            <Text style={[type.footnote, styles.notice, { color: p.danger }]} accessibilityRole="alert">
              {notice}
            </Text>
          ) : null}
          <Composer
            inputRef={input}
            placeholder={mode === "voice" ? "Je t'écoute…" : "Dis-le à Elio…"}
            onBlur={() => {
              setMode(null);
              setNotice(null);
            }}
          />
        </View>
      ) : (
        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <IconButton icon="kbd" label="Écrire plutôt" onPress={() => open("text")} />
          <Pressable
            onPress={talk}
            style={({ pressed }) => [styles.talk, pressed && { transform: [{ scale: 0.95 }] }]}
            accessibilityRole="button"
            accessibilityLabel="Parler"
            accessibilityHint={dictation.available ? "Elio t'écoute, puis envoie ta phrase" : "Ouvre la saisie : touche le micro du clavier pour dicter"}
          >
            <ElioMascot size={88} mood={mood} />
            <Text style={[styles.talkLabel, { color: p.ink }]}>Parler</Text>
          </Pressable>
          <Pressable
            onPress={close}
            style={({ pressed }) => [styles.done, glass(p), pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel="Valider"
            accessibilityHint="Revient à ta journée"
          >
            <Text style={[styles.doneLabel, { color: p.accent }]}>Valider</Text>
          </Pressable>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20 },
  topTitle: { flex: 1, alignItems: "center" },
  body: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, flexGrow: 1 },
  prompt: { fontFamily: font.medium, fontSize: 22, lineHeight: 31 },
  examples: { gap: 8, marginTop: 24 },
  example: { borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14 },
  listen: { paddingHorizontal: 20, paddingTop: 8, gap: 14 },
  heard: { fontFamily: font.medium, fontSize: 18, lineHeight: 26, textAlign: "center", paddingHorizontal: 8 },
  notice: { paddingHorizontal: 6 },
  composer: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  hint: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 6 },
  bottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 8 },
  talk: { alignItems: "center", gap: 10 },
  talkLabel: { fontFamily: font.semibold, fontSize: 15, lineHeight: 18 },
  listening: { alignSelf: "center", marginBottom: 6 },
  done: { height: 44, paddingHorizontal: 16, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  doneLabel: { fontFamily: font.semibold, fontSize: 14 },
});
