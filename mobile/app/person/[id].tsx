// Fiche d'une personne (maquette v2) : photo, anniversaire, à retenir, goûts, idées, photos, souvenirs, liens,
// liens vers les autres proches (cliquables quand Elio les connaît) et notes qui en parlent.

import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "../../components/Avatar";
import { Ideas } from "../../components/person/Ideas";
import { Links } from "../../components/person/Links";
import { Memories } from "../../components/person/Memories";
import { MentionText } from "../../components/person/MentionText";
import { PersonAvatar } from "../../components/person/PersonAvatar";
import { Photos } from "../../components/person/Photos";
import { usePersonPhotos } from "../../components/person/usePersonPhotos";
import { Icon } from "../../components/Icon";
import { NoteCard } from "../../components/NoteCard";
import { Card, Chip, EmptyState, IconButton, SectionLabel, Title } from "../../components/ui";
import { api } from "../../lib/api";
import { birthdayBadge, frenchDayMonth, localIsoDate } from "../../lib/format";
import { findByName } from "../../lib/peopleView";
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
  const [notes, setNotes] = useState<PersonDetail["notes"]>([]);
  const photos = usePersonPhotos(id);

  // Ouverte depuis une note, la fiche peut arriver avant la liste des personnes.
  useEffect(() => {
    if (!people) refresh();
  }, [people, refresh]);

  // Les notes qui parlent de cette personne, relues à chaque retour sur la fiche (une note vient
  // peut-être d'être écrite ou modifiée) ; en cas d'échec, on garde ce qui était affiché.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      api
        .person(id)
        .then((d) => alive && setNotes(d.notes))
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
  const badge = birthdayBadge(person.birthday, today);
  const firstName = person.name.trim().split(/\s+/)[0];
  const meta = [
    person.grp,
    person.birthday
      ? `${frenchDayMonth(person.birthday)}${badge ? `, ${badge.replace("Anniv. ", "")}` : ""}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}>
      {top}
      <View style={styles.hero}>
        <PersonAvatar name={person.name} size={64} state={photos} />
        <View style={{ flex: 1, gap: 8 }}>
          <Title size={24}>{person.name}</Title>
          {meta ? <Text style={[type.footnote, { color: p.ink2, fontSize: 13.5 }]}>{meta}</Text> : null}
        </View>
      </View>

      {person.facts.length ? (
        <Section label="À retenir">
          <View style={styles.facts}>
            {person.facts.map((f, i) => (
              <View key={`${i}-${f}`} style={styles.fact}>
                <View style={[styles.bullet, { backgroundColor: p.ink3 }]} />
                <MentionText text={f} people={people ?? []} style={[type.callout, { color: p.ink2, flex: 1 }]} />
              </View>
            ))}
          </View>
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

      <Ideas personId={person.id} ideas={person.gift_ideas} onSaved={() => refresh()} />

      <Photos state={photos} />
      <Memories personId={person.id} people={people ?? []} />
      <Links personId={person.id} />

      {person.relations.length ? (
        <Section label="Liens">
          <Card style={styles.links}>
            {person.relations.map((r, i) => {
              const target = findByName(people ?? [], r.name);
              const row = (
                <>
                  <Avatar name={r.name} size={34} />
                  <Text style={[type.callout, { color: p.ink, flex: 1, fontFamily: type.subhead.fontFamily }]} numberOfLines={1}>
                    {r.name} <Text style={{ color: p.ink3, fontFamily: type.callout.fontFamily }}>· {r.type}</Text>
                  </Text>
                  {target ? <Icon name="chev" size={18} color={p.ink3} /> : null}
                </>
              );
              const style = [styles.link, i > 0 && { borderTopColor: p.line, borderTopWidth: StyleSheet.hairlineWidth }];
              return target ? (
                <Pressable
                  key={`${i}-${r.name}`}
                  onPress={() => router.push(`/person/${target.id}`)}
                  style={({ pressed }) => [...style, pressed && { opacity: 0.6 }]}
                  accessibilityRole="link"
                  accessibilityLabel={`${r.name}, ${r.type}. Ouvrir la fiche`}
                >
                  {row}
                </Pressable>
              ) : (
                <View key={`${i}-${r.name}`} style={style} accessible accessibilityLabel={`${r.name}, ${r.type}`}>
                  {row}
                </View>
              );
            })}
          </Card>
        </Section>
      ) : null}

      {notes.length ? (
        <Section label={`Notes qui parlent de ${firstName}`}>
          {notes.map((n) => (
            <NoteCard key={n.id} note={n} onPress={() => router.push(`/note/${n.id}`)} />
          ))}
        </Section>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 48 },
  top: { flexDirection: "row", alignItems: "center", marginBottom: 20 },
  hero: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 24 },
  section: { marginBottom: 22 },
  facts: { gap: 8 },
  fact: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  bullet: { width: 5, height: 5, borderRadius: 3, marginTop: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  links: { paddingVertical: 2 },
  link: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 },
});
