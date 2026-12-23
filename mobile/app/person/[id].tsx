// Fiche d'une personne (maquette « Person v2 ») : retour et graphe en haut, avatar cerclé de cyan avec le nom
// et « Amie · Gym · 23 janv., dans 12 jours » (un appui modifie « Amie », ELIO-49), puis souvenirs et inspi (grille + cartes), à retenir, liens vers les
// autres proches (cliquables quand Elio les connaît). Sous la planche : centres d'intérêt et notes qui en parlent.

import * as Haptics from "expo-haptics";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Inspi } from "../../components/person/Inspi";
import { MentionText } from "../../components/person/MentionText";
import { PersonAvatar } from "../../components/person/PersonAvatar";
import { RelationMeta } from "../../components/person/RelationMeta";
import { Relations } from "../../components/person/Relations";
import { usePersonPhotos } from "../../components/person/usePersonPhotos";
import { NoteCard } from "../../components/NoteCard";
import { Button, Chip, EmptyState, IconButton, SectionLabel, Title } from "../../components/ui";
import { api, ApiError } from "../../lib/api";
import { localIsoDate } from "../../lib/format";
import { deletePersonText, personHeroMeta } from "../../lib/peopleView";
import { usePeople } from "../../lib/people";
import type { PersonDetail } from "../../lib/types";
import { type, useTheme } from "../../theme";

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <SectionLabel>{label}</SectionLabel>
      {children}
    </View>
  );
}

const back = () => (router.canGoBack() ? router.back() : router.replace("/people"));

export default function PersonScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { people, refresh } = usePeople();
  const person = people?.find((x) => x.id === id);
  const [detail, setDetail] = useState<Pick<PersonDetail, "notes" | "related">>({ notes: [] });
  const photos = usePersonPhotos(id);
  const [deleting, setDeleting] = useState(false);

  // Ouverte depuis une note, la fiche peut arriver avant la liste des personnes.
  useEffect(() => {
    if (!people) refresh();
  }, [people, refresh]);

  // Les notes qui parlent de cette personne et ses relations qui ont une fiche, relues à chaque retour
  // (une note vient peut-être d'être écrite) ; en cas d'échec, on garde ce qui était affiché.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      api
        .person(id)
        .then((d) => alive && setDetail({ notes: d.notes, related: d.related }))
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, [id]),
  );

  const top = (
    <View style={styles.top}>
      <IconButton icon="back" label="Retour" onPress={back} />
      <View style={{ flex: 1 }} />
      {person ? <IconButton icon="note" label="Compléter la fiche" onPress={() => router.push(`/person/edit/${id}`)} /> : null}
      <IconButton icon="graph" label="Voir dans le graphe" onPress={() => router.push("/graph")} />
    </View>
  );

  if (!person) {
    return (
      <View style={[styles.content, { backgroundColor: p.bg, flex: 1, paddingTop: insets.top + 12 }]}>
        {top}
        <EmptyState icon="user" title="Fiche introuvable" body="Cette personne n'existe plus ou n'est pas encore chargée." />
      </View>
    );
  }

  const today = localIsoDate();
  const firstName = person.name.trim().split(/\s+/)[0];
  const meta = personHeroMeta(person, today);
  const { notes } = detail;

  const remove = async () => {
    setDeleting(true);
    try {
      await api.deletePerson(person.id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      back();
      refresh();
    } catch (err) {
      setDeleting(false);
      Alert.alert("Suppression impossible", err instanceof ApiError ? err.message : "Réessaie dans un instant.");
    }
  };

  const confirmDelete = () =>
    Alert.alert(`Supprimer la fiche de ${firstName} ?`, deletePersonText(person), [
      { text: "Annuler", style: "cancel" },
      { text: "Supprimer", style: "destructive", onPress: remove },
    ]);

  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}>
      {top}
      <View style={styles.hero}>
        <PersonAvatar name={person.name} size={64} state={photos} />
        <View style={styles.heroText}>
          <Title size={24}>{person.name}</Title>
          <RelationMeta personId={person.id} meta={meta} relation={person.relationToMe ?? null} onSaved={() => refresh()} />
        </View>
      </View>

      <Inspi personId={person.id} people={people ?? []} photos={photos} ideas={person.gift_ideas} onIdeasSaved={() => refresh()} />

      {!person.facts.length && !person.interests.length ? (
        <Button label="Compléter la fiche" kind="glass" icon="note" small onPress={() => router.push(`/person/edit/${person.id}`)} style={styles.complete} />
      ) : null}

      {person.facts.length ? (
        <Section label="À retenir">
          <View style={styles.facts}>
            {person.facts.map((f, i) => (
              <View key={`${i}-${f}`} style={styles.fact}>
                <View style={[styles.bullet, { backgroundColor: p.ink3 }]} />
                <MentionText text={f} people={people ?? []} style={[styles.factText, { color: p.ink2 }]} />
              </View>
            ))}
          </View>
        </Section>
      ) : null}

      {person.relations.length ? (
        <Section label="Liens">
          <Relations relations={person.relations} related={detail.related ?? []} people={people ?? []} />
        </Section>
      ) : null}

      {person.interests.length ? (
        <Section label="Centres d'intérêt">
          <View style={styles.chips}>
            {person.interests.map((c) => (
              <Chip key={c} label={c} />
            ))}
          </View>
        </Section>
      ) : null}

      {notes.length ? (
        <Section label={`Notes qui parlent de ${firstName}`}>
          {notes.map((n) => (
            <NoteCard key={n.id} note={n} onPress={() => router.push(`/note/${n.id}`)} />
          ))}
        </Section>
      ) : null}

      <Button label="Supprimer la fiche" kind="danger" icon="trash" small onPress={confirmDelete} busy={deleting} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 48 },
  top: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  complete: { marginBottom: 22 },
  hero: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 16 },
  heroText: { flex: 1, gap: 8 },
  section: { marginBottom: 22 },
  facts: { gap: 6 },
  fact: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  bullet: { width: 5, height: 5, borderRadius: 3, marginTop: 8 },
  factText: { flex: 1, fontFamily: type.callout.fontFamily, fontSize: 14.5, lineHeight: 20 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
