// Personnes (maquette « People v2 ») : titre et « + », recherche, l'anniversaire qui approche en carte calme,
// filtres par groupe, puis la liste (sans la personne déjà mise en avant).

import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDockSpace } from "../../components/Dock";
import { useContactImport } from "../../components/ContactImport";
import { Icon } from "../../components/Icon";
import { PersonRow, SoonCard } from "../../components/PersonCard";
import { Skeleton } from "../../components/Skeleton";
import { Button, Card, EmptyState, ErrorBanner, FilterChips, Header, IconButton, SectionLabel } from "../../components/ui";
import { useChat } from "../../lib/chat";
import { localIsoDate, matchesQuery } from "../../lib/format";
import { groupsOf, nextBirthday } from "../../lib/peopleView";
import { IPHONE } from "../../lib/iphoneDevice";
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
  const { setDraft } = useChat();
  const contacts = useContactImport();
  const today = localIsoDate();

  useEffect(() => {
    refresh();
  }, [refresh]);

  const list = people ?? [];
  const groups = useMemo(() => groupsOf(list), [list]);
  const soon = query.trim() || group !== ALL ? null : nextBirthday(list, today);
  // La personne de la carte « Bientôt » n'est pas répétée dans la liste (comme sur la planche).
  const filtered = useMemo(
    () =>
      list.filter(
        (person) => person.id !== soon?.id && matchesQuery(person, query) && (group === ALL || person.grp === group),
      ),
    [list, query, group, soon?.id],
  );
  const count = list.length;
  const open = (id: string) => router.push(`/person/${id}`);
  // Pas d'écran de création : on présente quelqu'un à Elio, qui crée la fiche.
  const add = () => {
    setDraft("Je te présente ");
    router.push("/talk");
  };

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: dockSpace }]}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor={p.ink3} />}
    >
      <Header title="Personnes" right={<IconButton icon="plus" label="Ajouter une personne" onPress={add} />} />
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
        <View style={styles.soon}>
          <SectionLabel>Bientôt</SectionLabel>
          <SoonCard person={soon} today={today} onPress={() => open(soon.id)} />
        </View>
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
        <View style={styles.none}>
          <EmptyState
            icon="people"
            title="Personne pour l'instant"
            body={"Parle de tes proches à Elio : «\u00a0Léa adore l'escalade, son anniversaire c'est le 9 mars.\u00a0»"}
          />
          {IPHONE ? <Button label="Importer mes contacts" kind="glass" icon="people" onPress={contacts.start} busy={contacts.busy} /> : null}
        </View>
      ) : filtered.length ? (
        <Card style={styles.list}>
          {filtered.map((person, i) => (
            <PersonRow key={person.id} person={person} onPress={() => open(person.id)} last={i === filtered.length - 1} />
          ))}
        </Card>
      ) : people && !soon ? (
        <EmptyState icon="search" title="Aucun résultat" body={query.trim() ? `Personne ne correspond à «\u00a0${query.trim()}\u00a0».` : "Personne dans ce groupe."} />
      ) : null}
      {contacts.sheet}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 46, borderRadius: 23, paddingHorizontal: 16, marginBottom: 16 },
  searchInput: { flex: 1, fontFamily: font.regular, fontSize: 15, paddingVertical: 10 },
  soon: { marginBottom: 16 },
  filters: { marginBottom: 16 },
  none: { gap: 14 },
  list: { paddingVertical: 2, paddingHorizontal: 16 },
});
