// Notes : tout ce qu'Elio a noté pour toi, façon Obsidian, avec recherche et accès au graphe.

import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NoteCard } from "../../components/NoteCard";
import { Rise } from "../../components/Rise";
import { Skeleton } from "../../components/Skeleton";
import { EmptyState, ErrorBanner, Header } from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import { matchesNote } from "../../lib/noteText";
import { useNotes } from "../../lib/notes";
import { useNow } from "../../lib/useNow";
import { raised, shadow, useTheme } from "../../theme";

function RoundButton({
  icon,
  label,
  onPress,
  filled,
  busy,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  filled?: boolean;
  busy?: boolean;
}) {
  const p = useTheme();
  const color = filled ? "white" : p.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      hitSlop={6}
      style={({ pressed }) => [
        styles.round,
        { backgroundColor: filled ? p.accent : p.surface },
        raised(p),
        pressed && { transform: [{ scale: 0.94 }] },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {busy ? <ActivityIndicator size="small" color={color} /> : <Ionicons name={icon} size={20} color={color} />}
    </Pressable>
  );
}

export default function NotesScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const { notes, error, refreshing, refresh, upsert } = useNotes();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const filtered = useMemo(() => (notes ?? []).filter((n) => matchesNote(n, query)), [notes, query]);
  const count = notes?.length ?? 0;

  const create = async () => {
    setCreating(true);
    setCreateError(null);
    try {
      const note = await api.createNote({ text: "" });
      upsert(note);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push(`/note/${note.id}`);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : "Impossible de créer la note.");
    } finally {
      setCreating(false);
    }
  };

  const header = (
    <View>
      <View style={styles.top}>
        <View style={{ flex: 1 }}>
          <Header title="Notes" subtitle={count ? `${count} note${count > 1 ? "s" : ""}, toutes reliées` : undefined} />
        </View>
        <View style={styles.actions}>
          <RoundButton icon="git-network-outline" label="Voir le graphe" onPress={() => router.push("/graph")} />
          <RoundButton icon="add" label="Nouvelle note" onPress={create} filled busy={creating} />
        </View>
      </View>
      {error ? <ErrorBanner message={error} onRetry={() => refresh(true)} /> : null}
      {createError ? <ErrorBanner message={createError} onRetry={create} /> : null}
      {count > 0 ? (
        <View style={[styles.search, { backgroundColor: p.surface, borderColor: p.line }, shadow(p)]}>
          <Ionicons name="search" size={17} color={p.ink3} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Rechercher dans tes notes"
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
      keyExtractor={(n) => n.id}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={header}
      renderItem={({ item, index }) => (
        <Rise index={index}>
          <NoteCard note={item} now={now} onPress={() => router.push(`/note/${item.id}`)} />
        </Rise>
      )}
      ListEmptyComponent={
        !notes && !error ? (
          <Skeleton variant="person" rows={4} />
        ) : notes && count === 0 ? (
          <EmptyState
            icon="document-text-outline"
            title="Aucune note pour l'instant"
            body="Dis à Elio « note que… » ou touche + pour écrire. Relie tes idées avec [[crochets]]."
          />
        ) : notes ? (
          <EmptyState icon="search-outline" title="Aucun résultat" body={`Aucune note ne contient « ${query.trim()} ».`} />
        ) : undefined
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor={p.ink3} />}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  actions: { flexDirection: "row", gap: 10, paddingTop: 6 },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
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
