// Introduction, écran 8 : premier vrai message à Elio (POST /api/message, via la conversation).
// La mascotte écoute, réfléchit pendant l'envoi, puis est contente et montre ce qu'elle a rangé.

import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { ElioMascot } from "../../components/ElioMascot";
import { Icon, type IconName } from "../../components/Icon";
import { OnboardingFrame } from "../../components/Onboarding";
import { ReportReply } from "../../components/ReportReply";
import { useChat } from "../../lib/chat";
import { savedText } from "../../lib/heard";
import { FIRST_MESSAGE_MAX, firstMessageIssue, firstMessageMood, recapSubtitle, recapTitle } from "../../lib/onboarding";
import { useProfile } from "../../lib/profile";
import type { SavedItem } from "../../lib/shareLogic";
import { font, glass, type Palette, type, useTheme } from "../../theme";

const EXAMPLES = [
  "Exam de maths lundi à 8h, je dois réviser 3h avant",
  "Sport mardi et jeudi à 18h, appeler mamie ce week-end",
  "Rendre mon dossier d'apprentissage vendredi, environ 4h de travail",
];

const LOOK: Record<SavedItem["kind"], { icon: IconName; label: string; tint: (p: Palette) => string }> = {
  event: { icon: "cal", label: "Rendez-vous", tint: (p) => p.school },
  task: { icon: "check", label: "Tâche", tint: (p) => p.accent },
  person: { icon: "user", label: "Personne", tint: (p) => p.neutral },
  note: { icon: "note", label: "Note", tint: (p) => p.neutral },
};

type Result = { reply: string; saved: SavedItem[] };

export default function FirstMessageStep() {
  const p = useTheme();
  const reduceMotion = useReducedMotion();
  const { send } = useChat();
  const { finishOnboarding } = useProfile();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const mood = firstMessageMood({ sending, sent: !!result, failed: !!error });

  const submit = async () => {
    const issue = firstMessageIssue(text);
    if (issue) return setError(issue);
    setSending(true);
    setError(null);
    const outcome = await send(text);
    setSending(false);
    if (outcome.ok) setResult({ reply: outcome.reply, saved: outcome.saved });
    else setError(outcome.error);
  };

  const hero = <ElioMascot size={96} mood={mood} halo={false} />;

  if (result) {
    return (
      <OnboardingFrame
        step="message"
        hero={hero}
        title={recapTitle(result.saved)}
        subtitle={recapSubtitle(result.saved)}
        primary={{ label: "C'est parti", onPress: finishOnboarding }}
      >
        <View style={styles.recap}>
          {result.saved.map((item, i) => {
            const look = LOOK[item.kind];
            return (
              <Animated.View
                key={`${item.kind}-${item.label}`}
                entering={reduceMotion ? undefined : FadeInDown.delay(i * 120).duration(320)}
                style={[styles.item, glass(p)]}
                accessible
                accessibilityLabel={`${look.label} : ${savedText(item)}`}
              >
                <Icon name={look.icon} size={18} color={look.tint(p)} />
                <View style={{ flex: 1 }}>
                  <Text style={[type.eyebrow, { color: p.ink3, fontSize: 10.5 }]}>{look.label}</Text>
                  <Text style={[type.subhead, { color: p.ink, marginTop: 2 }]}>{savedText(item)}</Text>
                </View>
              </Animated.View>
            );
          })}
          <Text style={[type.callout, styles.reply, { color: p.ink2 }]} accessibilityLabel={`Elio répond : ${result.reply}`}>
            {result.reply}
          </Text>
          <ReportReply reply={result.reply} />
        </View>
      </OnboardingFrame>
    );
  }

  return (
    <OnboardingFrame
      step="message"
      hero={hero}
      title="Dis-moi ce que tu as à faire cette semaine"
      subtitle="En vrac, comme à un pote. Je trie et je range tout."
      primary={{ label: "Envoyer à Elio", onPress: submit, disabled: !text.trim(), busy: sending }}
      onSkip={finishOnboarding}
      skipLabel="Plus tard"
      error={error}
    >
      <TextInput
        value={text}
        onChangeText={(v) => {
          setText(v);
          setError(null);
        }}
        placeholder="Cette semaine, j'ai…"
        placeholderTextColor={p.ink3}
        multiline
        maxLength={FIRST_MESSAGE_MAX}
        editable={!sending}
        selectionColor={p.accent}
        style={[styles.input, glass(p), { color: p.ink }]}
        accessibilityLabel="Message pour Elio"
      />
      <Text style={[type.footnote, styles.label, { color: p.ink3 }]}>Pas d'idée ? Touche un exemple :</Text>
      <View style={styles.examples}>
        {EXAMPLES.map((example) => (
          <Pressable
            key={example}
            onPress={() => {
              setText(example);
              setError(null);
            }}
            disabled={sending}
            style={({ pressed }) => [
              styles.example,
              { borderColor: text === example ? p.accentEdge : p.line },
              pressed && { opacity: 0.6 },
            ]}
            accessibilityRole="button"
            accessibilityHint="Préremplit le message pour Elio"
          >
            <Text style={[type.footnote, { color: p.ink2 }]}>{`«\u00a0${example}\u00a0»`}</Text>
          </Pressable>
        ))}
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  input: {
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 16,
    fontFamily: font.regular,
    fontSize: 17,
    lineHeight: 23,
    minHeight: 110,
    maxHeight: 200,
    textAlignVertical: "top",
  },
  label: { marginTop: 20, marginBottom: 10 },
  examples: { gap: 8 },
  example: { borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 14 },
  recap: { gap: 8 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 16 },
  reply: { marginTop: 12 },
});
