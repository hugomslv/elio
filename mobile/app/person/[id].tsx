// Fiche d'une personne : anniversaire, goûts, idées cadeaux, faits, relations et notes qui en parlent.

import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Avatar } from "../../components/Avatar";
import { NoteCard } from "../../components/NoteCard";
import { Badge, Card, Chip, EmptyState, SectionLabel } from "../../components/ui";
import { birthdayBadge, frenchDayMonth, localIsoDate } from "../../lib/format";
import { api } from "../../lib/api";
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

function Rows({ rows, icon }: { rows: { key: string; title: string; detail?: string }[]; icon: ComponentProps<typeof Ionicons>["name"] }) {
  const p = useTheme();
  return (
    <Card style={styles.rows}>
      {rows.map((r, i) => (
        <View key={r.key} style={[styles.row, i > 0 && { borderTopColor: p.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
          <Ionicons name={icon} size={16} color={p.ink3} style={{ marginTop: 2 }} />
          <Text style={[type.callout, { color: p.ink, flex: 1 }]}>
            {r.title}
            {r.detail ? <Text style={{ color: p.ink2 }}>{`  ${r.detail}`}</Text> : null}
          </Text>
        </View>
      ))}
    </Card>
  );
}

export default function PersonScreen() {
  const p = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { people, refresh } = usePeople();
  const person = people?.find((x) => x.id === id);
  const [notes, setNotes] = useState<PersonDetail["notes"]>([]);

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

  if (!person) {
    return (
      <View style={[styles.content, { backgroundColor: p.bg, flex: 1 }]}>
        <EmptyState icon="person-outline" title="Fiche introuvable" body="Cette personne n'existe plus ou n'est pas encore chargée." />
      </View>
    );
  }

  const badge = birthdayBadge(person.birthday, localIsoDate());
  const empty =
    !person.interests.length && !person.gift_ideas.length && !person.facts.length && !person.relations.length && !notes.length;
  const firstName = person.name.trim().split(/\s+/)[0];

  return (
    <ScrollView style={{ backgroundColor: p.bg }} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Avatar name={person.name} size={88} />
        <Text style={[type.largeTitle, { color: p.ink, marginTop: 14, textAlign: "center" }]}>{person.name}</Text>
        {person.grp ? <Text style={[type.callout, { color: p.ink2, marginTop: 2 }]}>{person.grp}</Text> : null}
        {person.birthday ? (
          <View style={styles.birthday}>
            <Ionicons name="gift-outline" size={15} color={p.ink2} />
            <Text style={[type.footnote, { color: p.ink2 }]}>Anniversaire le {frenchDayMonth(person.birthday)}</Text>
            {badge ? <Badge label={badge} /> : null}
          </View>
        ) : null}
      </View>

      {empty ? (
        <EmptyState
          icon="chatbubble-ellipses-outline"
          title="Encore rien à retenir"
          body={`Raconte à Elio ce que ${person.name} aime, il s'en souviendra.`}
        />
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

      {person.gift_ideas.length ? (
        <Section label="Idées cadeaux">
          <View style={styles.chips}>
            {person.gift_ideas.map((g) => (
              <Chip key={g} label={g} tone="gift" icon="gift-outline" />
            ))}
          </View>
        </Section>
      ) : null}

      {person.facts.length ? (
        <Section label="À retenir">
          <Rows icon="sparkles-outline" rows={person.facts.map((f, i) => ({ key: `${i}-${f}`, title: f }))} />
        </Section>
      ) : null}

      {person.relations.length ? (
        <Section label="Relations">
          <Rows
            icon="people-outline"
            rows={person.relations.map((r, i) => ({ key: `${i}-${r.name}`, title: r.name, detail: r.type }))}
          />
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
  content: { padding: 20, paddingBottom: 48 },
  hero: { alignItems: "center", marginBottom: 28 },
  birthday: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 },
  section: { marginBottom: 24 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  rows: { paddingVertical: 4 },
  row: { flexDirection: "row", gap: 10, paddingVertical: 11 },
});
