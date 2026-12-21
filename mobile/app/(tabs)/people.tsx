// Personnes : l'entourage dont Elio se souvient, avec recherche.

import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PersonCard } from "../../components/PersonCard";
import { Rise } from "../../components/Rise";
import { Skeleton } from "../../components/Skeleton";
import { EmptyState, ErrorBanner, Header } from "../../components/ui";
import { localIsoDate, matchesQuery } from "../../lib/format";
import { usePeople } from "../../lib/people";
import { shadow, useTheme } from "../../theme";

export default function PeopleScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { people, error, refreshing, refresh } = usePeople();
  const [query, setQuery] = useState("");
  const today = localIsoDate();

  useEffect(() => {
    refresh();
  }, [refresh]);

  const filtered = useMemo(() => (people ?? []).filter((person) => matchesQuery(person, query)), [people, query]);
  const count = people?.length ?? 0;

  const header = (
    <View>
      <Header
        title="Personnes"
        subtitle={people ? (count ? `${count} personne${count > 1 ? "s" : ""} dont Elio se souvient` : undefined) : undefined}
      />
      {error ? <ErrorBanner message={error} onRetry={() => refresh(true)} /> : null}
      {count > 0 ? (
        <View style={[styles.search, { backgroundColor: p.surface, borderColor: p.line }, shadow(p)]}>
          <Ionicons name="search" size={17} color={p.ink3} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Rechercher un nom, un groupe, un goût"
            placeholderTextColor={p.ink3}
            style={[styles.searchInput, { color: p.ink }]}
            clearButtonMode="while-editing"
            autoCorrect={false}
            returnKeyType="search"
            selectionColor={p.accent}
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
      data={filtered}
      keyExtractor={(person) => person.id}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      renderItem={({ item, index }) => (
        <Rise index={index}>
          <PersonCard person={item} today={today} onPress={() => router.push(`/person/${item.id}`)} />
        </Rise>
      )}
      ListEmptyComponent={
        !people && !error ? (
          <Skeleton variant="person" rows={4} />
        ) : people && count === 0 ? (
          <EmptyState
            icon="people-outline"
            title="Personne pour l'instant"
            body="Parle de tes proches à Elio : « Léa adore l'escalade, son anniversaire c'est le 9 mars. »"
          />
        ) : people ? (
          <EmptyState icon="search-outline" title="Aucun résultat" body={`Personne ne correspond à « ${query.trim()} ».`} />
        ) : undefined
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor={p.ink3} />}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 12 },
});
