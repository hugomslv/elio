// Notes (maquette v2) : dicter une note d'un tap, filtrer par tag, chercher, et ouvrir le graphe.

import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDockSpace } from "../../components/Dock";
import { Icon } from "../../components/Icon";
import { NoteCard } from "../../components/NoteCard";
import { Orb } from "../../components/Orb";
import { Rise } from "../../components/Rise";
import { Skeleton } from "../../components/Skeleton";
import { EmptyState, ErrorBanner, FilterChips, Header, IconButton } from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import { matchesNote, tagsOf } from "../../lib/noteText";
import { useNotes } from "../../lib/notes";
import { useNow } from "../../lib/useNow";
import { font, glass, type, useTheme } from "../../theme";

const ALL = "__all";

export default function NotesScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const dockSpace = useDockSpace();
  const now = useNow();
  const { notes, error, refreshing, refresh, upsert } = useNotes();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState(ALL);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const list = notes ?? [];
  const tags = useMemo(() => tagsOf(list), [list]);
  const filtered = useMemo(
    () => list.filter((n) => matchesNote(n, query) && (tag === ALL || n.tags.includes(tag))),
    [list, query, tag],
  );
  const count = list.length;

  /** Nouvelle note ; `dictate` ouvre l'éditeur prêt à dicter avec le micro du clavier. */
  const create = async (dictate: boolean) => {
    if (creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const note = await api.createNote({ text: "" });
      upsert(note);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push(dictate ? `/note/${note.id}?dictate=1` : `/note/${note.id}`);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : "Impossible de créer la note.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: dockSpace }]}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor={p.ink3} />}
    >
      <Header
        title="Notes"
        right={
          <View style={styles.actions}>
            <IconButton icon="graph" label="Ouvrir le graphe" color={p.accent} onPress={() => router.push("/graph")} />
            <IconButton icon="plus" label="Nouvelle note" onPress={() => create(false)} busy={creating} />
          </View>
        }
      />
      {error ? <ErrorBanner message={error} onRetry={() => refresh(true)} /> : null}
      {createError ? <ErrorBanner message={createError} onRetry={() => create(false)} /> : null}

      <Pressable
        onPress={() => create(true)}
        disabled={creating}
        style={({ pressed }) => [styles.dictate, glass(p), pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel="Dicter une note"
        accessibilityHint="Crée une note et ouvre le clavier : touche son micro pour dicter"
      >
        <Text style={[type.callout, { color: p.ink2, flex: 1 }]}>Dicte une note, Elio la range…</Text>
        <Orb size={42} glow={false}>
          <Icon name="mic" size={18} color={p.onAccent} strokeWidth={2.2} />
        </Orb>
      </Pressable>

      {count > 3 ? (
        <View style={[styles.search, glass(p)]}>
          <Icon name="search" size={18} color={p.ink3} />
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
            keyboardAppearance="dark"
            accessibilityLabel="Rechercher dans tes notes"
          />
        </View>
      ) : null}

      {tags.length ? (
        <View style={styles.filters}>
          <FilterChips options={[{ value: ALL, label: "Toutes" }, ...tags.map((t) => ({ value: t, label: t }))]} value={tag} onChange={setTag} />
        </View>
      ) : null}

      {!notes && !error ? (
        <Skeleton variant="person" rows={4} />
      ) : notes && count === 0 ? (
        <EmptyState
          icon="note"
          title="Aucune note pour l'instant"
          body="Dicte une note ou dis à Elio « note que… ». Relie tes idées avec [[crochets]]."
        />
      ) : filtered.length ? (
        filtered.map((item, index) => (
          <Rise key={item.id} index={index}>
            <NoteCard note={item} now={now} onPress={() => router.push(`/note/${item.id}`)} />
          </Rise>
        ))
      ) : notes ? (
        <EmptyState icon="search" title="Aucun résultat" body={query.trim() ? `Aucune note ne contient « ${query.trim()} ».` : "Aucune note avec ce tag."} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20 },
  actions: { flexDirection: "row", gap: 10 },
  dictate: { flexDirection: "row", alignItems: "center", gap: 12, height: 56, borderRadius: 28, paddingLeft: 18, paddingRight: 7, marginBottom: 14 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 46, borderRadius: 23, paddingHorizontal: 16, marginBottom: 14 },
  searchInput: { flex: 1, fontFamily: font.regular, fontSize: 15, paddingVertical: 10 },
  filters: { marginBottom: 16 },
});
