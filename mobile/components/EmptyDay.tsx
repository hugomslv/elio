// Journée vide : des phrases toutes prêtes à dire à Elio (Aujourd'hui et la to-do).

import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useChat } from "../lib/chat";
import { type, useTheme } from "../theme";
import { Card } from "./ui";

/** Exemples de phrases pour lancer Elio quand la journée est vide. */
const SUGGESTIONS = ["Réviser les maths 2 h cette semaine", "Appeler maman demain soir", "Sport mardi et jeudi à 18 h"];

export function EmptyDay() {
  const p = useTheme();
  const { setDraft } = useChat();
  return (
    <Card style={styles.card}>
      <Text style={[type.headline, { color: p.ink }]}>Ta to-do est vide</Text>
      <Text style={[type.callout, { color: p.ink2, marginTop: 4 }]}>
        Dis à Elio ce que tu as à faire : il trouve le bon moment entre tes cours et tes rendez-vous.
      </Text>
      <View style={styles.suggestions}>
        {SUGGESTIONS.map((s) => (
          <Pressable
            key={s}
            onPress={() => {
              setDraft(s);
              router.push("/talk");
            }}
            style={({ pressed }) => [styles.suggestion, { borderColor: p.edge }, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityHint="Ouvre Parler avec cette phrase"
          >
            <Text style={[type.footnote, { color: p.ink }]}>{`«\u00a0${s}\u00a0»`}</Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 20 },
  suggestions: { marginTop: 16, gap: 8 },
  suggestion: { borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 14 },
});
