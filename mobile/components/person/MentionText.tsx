// Texte d'une fiche où chaque [[Nom]] qui désigne une fiche ouvre cette fiche (ELIO-27).

import { router } from "expo-router";
import { useMemo } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { mentionSegments } from "../../lib/personMediaLogic";
import { useTheme } from "../../theme";

type Props = { text: string; people: { id: string; name: string }[]; style?: StyleProp<TextStyle> };

export function MentionText({ text, people, style }: Props) {
  const p = useTheme();
  const segments = useMemo(() => mentionSegments(text, people), [text, people]);
  return (
    <Text style={style}>
      {segments.map((s, i) =>
        s.personId ? (
          <Text
            key={i}
            style={{ color: p.accent, fontWeight: "600" }}
            onPress={() => router.push(`/person/${s.personId}`)}
            accessibilityRole="link"
          >
            {s.text}
          </Text>
        ) : (
          s.text
        ),
      )}
    </Text>
  );
}
