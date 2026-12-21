// Idées libres pour une personne (cadeau, sortie, truc à faire ensemble) : remplace les « idées cadeaux » (ELIO-27).
// Les anciennes idées cadeaux (people.gift_ideas) s'affichent ici telles quelles.

import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError } from "../../lib/api";
import { personMedia } from "../../lib/personMedia";
import { addIdea, removeIdea } from "../../lib/personMediaLogic";
import { type, useTheme } from "../../theme";
import { SectionHeader } from "./SectionHeader";

type Props = { personId: string; ideas: string[]; onSaved: (ideas: string[]) => void };

export function Ideas({ personId, ideas: initial, onSaved }: Props) {
  const p = useTheme();
  const [ideas, setIdeas] = useState(initial);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => setIdeas(initial), [initial]);

  const save = async (next: string[]) => {
    const before = ideas;
    setIdeas(next);
    try {
      const { gift_ideas } = await personMedia.setIdeas(personId, next);
      setIdeas(gift_ideas);
      onSaved(gift_ideas);
    } catch (err) {
      setIdeas(before);
      Alert.alert("Idée non enregistrée", err instanceof ApiError ? err.message : "Réessaie dans un instant.");
    }
  };

  const submit = () => {
    const next = addIdea(ideas, draft);
    setDraft("");
    setAdding(false);
    if (next !== ideas) void save(next);
  };

  return (
    <View style={styles.section}>
      <SectionHeader label="Idées" actionLabel="Ajouter" onAction={() => setAdding(true)} />
      {adding ? (
        <TextInput
          autoFocus
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={submit}
          onBlur={() => (draft.trim() ? submit() : setAdding(false))}
          placeholder="Une idée : resto thaï, place de concert…"
          placeholderTextColor={p.ink3}
          returnKeyType="done"
          maxLength={200}
          style={[type.callout, styles.input, { color: p.ink, backgroundColor: p.surface2 }]}
        />
      ) : null}
      <View style={styles.chips}>
        {ideas.map((idea) => (
          <View key={idea} style={[styles.chip, { backgroundColor: p.surface2 }]}>
            <Text style={[type.footnote, { color: p.ink }]}>{idea}</Text>
            <Pressable
              hitSlop={8}
              onPress={() => void save(removeIdea(ideas, idea))}
              accessibilityRole="button"
              accessibilityLabel={`Retirer ${idea}`}
            >
              <Ionicons name="close" size={14} color={p.ink3} />
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 24 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 12, paddingRight: 8, paddingVertical: 6, borderRadius: 99 },
  input: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10 },
});
