// Ligne sous le nom d'une fiche (ELIO-49) : « Amie · Gym · 23 janv., dans 12 jours ». Un appui ouvre une petite
// saisie pour dire ce que la personne est pour toi (« Amie », « Frère », « Collègue ») ; vide efface.

import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError } from "../../lib/api";
import { personMedia } from "../../lib/personMedia";
import { font, glass, type, useTheme } from "../../theme";

/** Même limite que le serveur (migration 018). */
const MAX = 40;

type Props = {
  personId: string;
  /** La ligne déjà composée (relation, groupe, anniversaire) ; vide si rien n'est connu. */
  meta: string;
  relation: string | null;
  onSaved: () => void;
};

export function RelationMeta({ personId, meta, relation, onSaved }: Props) {
  const p = useTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const open = () => {
    setDraft(relation ?? "");
    setEditing(true);
  };

  const save = async () => {
    if (saving) return;
    const next = draft.trim();
    if (next === (relation ?? "")) return setEditing(false);
    setSaving(true);
    try {
      await personMedia.setRelation(personId, next || null);
      setEditing(false);
      onSaved();
    } catch (err) {
      Alert.alert("Pas enregistré", err instanceof ApiError ? err.message : "Réessaie dans un instant.");
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <Pressable
        onPress={open}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={meta ? `${meta}. Modifier ce que cette personne est pour toi` : "Dire ce que cette personne est pour toi"}
      >
        <Text style={[type.footnote, styles.meta, { color: meta ? p.ink2 : p.ink3 }]}>{meta || "Ce qu'elle ou il est pour toi…"}</Text>
      </Pressable>
    );
  }

  return (
    <View style={[styles.editor, glass(p)]}>
      <TextInput
        autoFocus
        value={draft}
        onChangeText={setDraft}
        onSubmitEditing={save}
        placeholder="Amie, Frère, Collègue…"
        placeholderTextColor={p.ink3}
        autoCapitalize="sentences"
        keyboardAppearance="dark"
        selectionColor={p.accent}
        returnKeyType="done"
        maxLength={MAX}
        accessibilityLabel="Ce que cette personne est pour toi"
        style={[type.callout, styles.input, { color: p.ink }]}
      />
      {saving ? (
        <ActivityIndicator size="small" color={p.accent} />
      ) : (
        <>
          <Pressable onPress={() => setEditing(false)} hitSlop={8} accessibilityRole="button">
            <Text style={[type.subhead, { color: p.ink2 }]}>Annuler</Text>
          </Pressable>
          <Pressable onPress={save} hitSlop={8} accessibilityRole="button">
            <Text style={[type.subhead, { color: p.accent }]}>OK</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { fontSize: 13.5 },
  editor: { flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  input: { flex: 1, paddingVertical: 4, fontFamily: font.regular },
});
