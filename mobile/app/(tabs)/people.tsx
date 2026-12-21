// Personnes (maquette v2) : recherche, l'anniversaire qui approche en avant, filtres par groupe, puis la liste.

import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDockSpace } from "../../components/Dock";
import { Icon } from "../../components/Icon";
import { PersonRow, SoonCard } from "../../components/PersonCard";
import { Skeleton } from "../../components/Skeleton";
import { Card, EmptyState, ErrorBanner, FilterChips, Header, SectionLabel } from "../../components/ui";
import { localIsoDate, matchesQuery } from "../../lib/format";
import { groupsOf, nextBirthday } from "../../lib/peopleView";
import { usePeople } from "../../lib/people";
import { font, glass, useTheme } from "../../theme";

const ALL = "__all";

export default function PeopleScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const dockSpace = useDockSpace();
  const { people, error, refreshing, refresh } = usePeople();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(ALL);
  const today = localIsoDate();

  useEffect(() => {
    refresh();
  }, [refresh]);

  const list = people ?? [];
  const groups = useMemo(() => groupsOf(list), [list]);
  const soon = query.trim() || group !== ALL ? null : nextBirthday(list, today);
  const filtered = useMemo(
    () => list.filter((person) => matchesQuery(person, query) && (group === ALL || person.grp === group)),
    [list, query, group],
  );
  const count = list.length;
  const open = (id: string) => router.push(`/person/${id}`);

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: dockSpace }]}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor={p.ink3} />}
    >
      <Header
        title="Personnes"
        subtitle={count ? `${count} personne${count > 1 ? "s" : ""} dont Elio se souvient` : undefined}
      />
      {error ? <ErrorBanner message={error} onRetry={() => refresh(true)} /> : null}

      {count > 0 ? (
        <View style={[styles.search, glass(p)]}>
          <Icon name="search" size={18} color={p.ink3} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Chercher quelqu'un…"
            placeholderTextColor={p.ink3}
            style={[styles.searchInput, { color: p.ink }]}
            clearButtonMode="while-editing"
            autoCorrect={false}
            returnKeyType="search"
            selectionColor={p.accent}
            keyboardAppearance="dark"
            accessibilityLabel="Chercher quelqu'un"
          />
        </View>
      ) : null}

      {soon ? (
        <>
          <SectionLabel>Bientôt</SectionLabel>
          <SoonCard person={soon} today={today} onPress={() => open(soon.id)} />
        </>
      ) : null}

      {groups.length > 1 ? (
        <View style={styles.filters}>
          <FilterChips
            options={[{ value: ALL, label: "Tous" }, ...groups.map((g) => ({ value: g, label: g }))]}
            value={group}
            onChange={setGroup}
          />
        </View>
      ) : null}

      {!people && !error ? (
        <Skeleton variant="person" rows={4} />
      ) : people && count === 0 ? (
        <EmptyState
          icon="people"
          title="Personne pour l'instant"
          body="Parle de tes proches à Elio : « Léa adore l'escalade, son anniversaire c'est le 9 mars. »"
        />
      ) : filtered.length ? (
        <Card style={styles.list}>
          {filtered.map((person, i) => (
            <PersonRow key={person.id} person={person} today={today} onPress={() => open(person.id)} last={i === filtered.length - 1} />
          ))}
        </Card>
      ) : people ? (
        <EmptyState icon="search" title="Aucun résultat" body={query.trim() ? `Personne ne correspond à « ${query.trim()} ».` : "Personne dans ce groupe."} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 46, borderRadius: 23, paddingHorizontal: 16, marginBottom: 20 },
  searchInput: { flex: 1, fontFamily: font.regular, fontSize: 15, paddingVertical: 10 },
  filters: { marginBottom: 14 },
  list: { paddingVertical: 2, paddingHorizontal: 16 },
});
