// « Compléter la fiche » : anniversaire, relation, groupe, centres d'intérêt et choses à retenir, remplis à la main.
// Elio continue de les enrichir quand on lui parle de la personne.

import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, EmptyState, ErrorBanner, FilterChips, Header, IconButton } from "../../../components/ui";
import { ApiError } from "../../../lib/api";
import { groupsOf } from "../../../lib/peopleView";
import { usePeople } from "../../../lib/people";
import { personMedia } from "../../../lib/personMedia";
import { parseBirthday, showBirthday, splitList } from "../../../lib/personForm";
import { useToday } from "../../../lib/today";
import type { Person } from "../../../lib/types";
import { font, glass, type, useTheme } from "../../../theme";

const GROUPS = ["Famille", "Ami", "Couple", "Collègue", "Connaissance"];

const close = () => (router.canGoBack() ? router.back() : router.replace("/people"));

function Field({ label, hint, ...input }: { label: string; hint?: string } & TextInputProps) {
  const p = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[type.subhead, { color: p.ink }]}>{label}</Text>
      <TextInput
        placeholderTextColor={p.ink3}
        selectionColor={p.accent}
        keyboardAppearance="dark"
        accessibilityLabel={label}
        {...input}
        style={[styles.input, glass(p), { color: p.ink }, input.multiline && styles.tall]}
      />
      {hint ? <Text style={[type.footnote, { color: p.ink3 }]}>{hint}</Text> : null}
    </View>
  );
}

export default function EditPersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const person = usePeople().people?.find((x) => x.id === id);
  const p = useTheme();
  if (person) return <Form person={person} />;
  return (
    <View style={[styles.content, { flex: 1, backgroundColor: p.bg }]}>
      <Header title="Fiche" right={<IconButton icon="x" label="Fermer" onPress={close} />} />
      <EmptyState icon="user" title="Fiche introuvable" body="Cette personne n'existe plus ou n'est pas encore chargée." />
    </View>
  );
}

function Form({ person }: { person: Person }) {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { people, refresh } = usePeople();
  const { refresh: refreshToday } = useToday();
  const [birthday, setBirthday] = useState(showBirthday(person.birthday));
  const [relation, setRelation] = useState(person.relationToMe ?? "");
  const [grp, setGrp] = useState(person.grp ?? "");
  const [interests, setInterests] = useState(person.interests.join(", "));
  const [facts, setFacts] = useState(person.facts.join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groups = [...new Set([...GROUPS, ...groupsOf(people ?? [])])].map((g) => ({ value: g, label: g }));

  const save = async () => {
    const date = parseBirthday(birthday);
    if (date === undefined) return setError("Écris l'anniversaire comme 12.03.2004, ou 12.03 sans l'année.");
    setBusy(true);
    setError(null);
    try {
      // Seulement ce qui a changé : Elio a pu enrichir le reste entre-temps.
      const patch: Parameters<typeof personMedia.saveDetails>[1] = {};
      if (birthday.trim() !== showBirthday(person.birthday)) patch.birthday = date;
      if (relation.trim() !== (person.relationToMe ?? "")) patch.relationToMe = relation.trim() || null;
      if (grp !== (person.grp ?? "")) patch.grp = grp || null;
      if (interests !== person.interests.join(", ")) patch.interests = splitList(interests, /[,\n]/, 80);
      if (facts !== person.facts.join("\n")) patch.facts = splitList(facts, /\n/, 500);
      if (Object.keys(patch).length) {
        await personMedia.saveDetails(person.id, patch);
        await refresh();
        if (patch.birthday !== undefined) refreshToday(); // replanifie le rappel
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      close();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "La fiche n'a pas pu être enregistrée. Réessaie.");
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: p.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        <Header title={person.name} size={24} right={<IconButton icon="x" label="Fermer" onPress={close} />} />
        <Field label="Anniversaire" value={birthday} onChangeText={setBirthday} placeholder="12.03.2004" keyboardType="numbers-and-punctuation" maxLength={12} hint="Sans l'année si tu ne la connais pas." />
        <Field label="Pour toi, c'est" value={relation} onChangeText={setRelation} placeholder="Amie, frère, collègue…" maxLength={40} />
        <View style={styles.field}>
          <Text style={[type.subhead, { color: p.ink }]}>Groupe</Text>
          <FilterChips options={groups} value={grp} onChange={(g) => setGrp(g === grp ? "" : g)} />
        </View>
        <Field label="Centres d'intérêt" value={interests} onChangeText={setInterests} placeholder="Escalade, sushis, mangas" hint="Sépare-les par des virgules." />
        <Field label="À retenir" value={facts} onChangeText={setFacts} placeholder={"Commence un job en mars\nN'aime pas le chocolat"} multiline hint="Une chose par ligne." />
        {error ? <ErrorBanner message={error} onRetry={save} /> : null}
        <Button label="Enregistrer" onPress={save} busy={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 20 },
  field: { gap: 8, marginBottom: 22 },
  input: { borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, fontFamily: font.regular, fontSize: 16 },
  tall: { minHeight: 110, textAlignVertical: "top" },
});
