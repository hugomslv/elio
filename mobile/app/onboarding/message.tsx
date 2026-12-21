// Introduction, étape 5 : premier message à Elio, puis arrivée sur Aujourd'hui.

import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { OnboardingFrame } from "../../components/Onboarding";
import { Rise } from "../../components/Rise";
import { useChat } from "../../lib/chat";
import { useProfile } from "../../lib/profile";
import { shadow, type, useTheme } from "../../theme";

const EXAMPLES = [
  "Exam de maths lundi à 8 h, je dois réviser 3 h avant",
  "Sport mardi et jeudi à 18 h, et appeler mamie ce week-end",
  "Rendre mon dossier d'apprentissage vendredi, ça me prend environ 4 h",
];

export default function FirstMessageStep() {
  const p = useTheme();
  const { send, setDraft } = useChat();
  const { finishOnboarding } = useProfile();
  const [text, setText] = useState("");

  const submit = () => {
    if (!text.trim()) return;
    // La réponse arrive dans la conversation de l'écran Aujourd'hui, où l'on bascule tout de suite.
    // En cas d'échec, le texte revient dans la zone de saisie pour réessayer sans tout retaper.
    send(text).then((ok) => ok || setDraft((current) => current || text));
    finishOnboarding();
  };

  return (
    <OnboardingFrame
      step={5}
      title="Qu'est-ce qui t'attend cette semaine ?"
      subtitle="Écris en vrac, comme à un pote. Je trie et je place tout au bon endroit."
      primary={{ label: "Envoyer à Elio", onPress: submit, disabled: !text.trim() }}
      onSkip={finishOnboarding}
      skipLabel="Plus tard"
    >
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Cette semaine, j'ai…"
        placeholderTextColor={p.ink3}
        multiline
        maxLength={2000}
        selectionColor={p.accent}
        style={[styles.input, { backgroundColor: p.surface, borderColor: p.line, color: p.ink }, shadow(p)]}
        accessibilityLabel="Message pour Elio"
      />
      <Text style={[type.footnote, styles.label, { color: p.ink3 }]}>Pas d'idée ? Touche un exemple :</Text>
      <View style={styles.examples}>
        {EXAMPLES.map((example, i) => (
          <Rise key={example} index={i + 3}>
            <Pressable
              onPress={() => setText(example)}
              style={({ pressed }) => [
                styles.example,
                { backgroundColor: text === example ? p.accentSoft : p.surface2 },
                pressed && { opacity: 0.7 },
              ]}
              accessibilityRole="button"
              accessibilityHint="Préremplit le message pour Elio"
            >
              <Text style={[type.callout, { color: p.ink }]}>« {example} »</Text>
            </Pressable>
          </Rise>
        ))}
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 16,
    fontSize: 17,
    lineHeight: 23,
    minHeight: 120,
    maxHeight: 200,
    textAlignVertical: "top",
  },
  label: { marginTop: 22, marginBottom: 10, fontWeight: "600" },
  examples: { gap: 8 },
  example: { borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14 },
});
