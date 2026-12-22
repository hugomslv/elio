// Notes (maquette v2) : dicter une note qu'Elio range (titre, liens, tags), filtrer, chercher, et ouvrir le graphe.

import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDockSpace } from "../../components/Dock";
import { Icon } from "../../components/Icon";
import { NoteCard } from "../../components/NoteCard";
import { ElioMascot } from "../../components/ElioMascot";
import { Rise } from "../../components/Rise";
import { Skeleton } from "../../components/Skeleton";
import { EmptyState, ErrorBanner, FilterChips, Header, IconButton } from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import { matchesNote, tagsOf } from "../../lib/noteText";
import { useNotes } from "../../lib/notes";
import { keepDictationRaw, matchesNoteFilter, mentionsPerson, noteFilterOptions, NOTES_ALL } from "../../lib/notesView";
import { usePeople } from "../../lib/people";
import { useNow } from "../../lib/useNow";
import { font, glass, type, useTheme } from "../../theme";

/** Une dictée plus longue est refusée par le serveur (POST /api/notes/voice). */
const DICTATION_MAX = 10_000;

export default function NotesScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const dockSpace = useDockSpace();
  const now = useNow();
  const { notes, error, refreshing, refresh, upsert } = useNotes();
  const { people, refresh: refreshPeople } = usePeople();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(NOTES_ALL);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  /** null : la barre « Dicte une note » ; sinon le texte en cours de dictée. */
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    refresh();
    // Les personnes servent aux liens des cartes et au filtre « Personnes ».
    if (!people) refreshPeople();
  }, [refresh]);

  const list = notes ?? [];
  const tags = useMemo(() => tagsOf(list, 6), [list]);
  const hasPeople = useMemo(() => list.some((n) => mentionsPerson(n.text, people ?? [])), [list, people]);
  const filtered = useMemo(
    () => list.filter((n) => matchesNote(n, query) && matchesNoteFilter(n, filter, people ?? [])),
    [list, query, filter, people],
  );
  const count = list.length;

  const startDictation = () => {
    setCreateError(null);
    setDraft("");
    requestAnimationFrame(() => draftRef.current?.focus());
  };

  /** Note écrite à la main : une note vide s'ouvre dans l'éditeur. */
  const createBlank = async () => {
    if (creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const note = await api.createNote({ text: "" });
      upsert(note);
      setDraft(null);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push(`/note/${note.id}`);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : "Impossible de créer la note.");
    } finally {
      setCreating(false);
    }
  };

  /**
   * Note dictée : Elio la remet au propre, trouve le titre, les liens et les tags (POST /api/notes/voice).
   * Si Elio ne peut pas (abonnement, limite du jour), la dictée est gardée telle quelle : rien n'est perdu.
   */
  const saveDictation = async () => {
    const text = draft?.trim();
    if (!text || creating) return;
    setCreating(true);
    setCreateError(null);
    Keyboard.dismiss();
    try {
      let target: { id: string; params: { voice: string } | { kept: string } };
      try {
        const note = await api.voiceNote(text);
        upsert(note);
        target = { id: note.id, params: { voice: "1" } };
      } catch (err) {
        if (!(err instanceof ApiError) || !keepDictationRaw(err.status)) throw err;
        const note = await api.createNote({ text });
        upsert(note);
        target = { id: note.id, params: { kept: String(err.status) } };
      }
      setDraft(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.push({ pathname: "/note/[id]", params: { id: target.id, ...target.params } });
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : "Impossible d'enregistrer la note. Ta dictée est gardée, réessaie.");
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
          <IconButton icon="graph" label="Ouvrir le graphe" color={p.accent} onPress={() => router.push("/graph")} />
        }
      />
      {error ? <ErrorBanner message={error} onRetry={() => refresh(true)} /> : null}
      {createError ? <ErrorBanner message={createError} onRetry={draft?.trim() ? saveDictation : createBlank} /> : null}

      {draft === null ? (
        <Pressable
          onPress={startDictation}
          style={({ pressed }) => [styles.dictate, glass(p), pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityLabel="Dicter une note"
          accessibilityHint="Ouvre le clavier : touche son micro pour dicter, Elio range la note"
        >
          <Text style={[type.callout, { color: p.ink2, flex: 1 }]}>Dicte une note, Elio la range…</Text>
          <ElioMascot size={42} mood="ecoute" ring={false} />
        </Pressable>
      ) : (
        <View style={styles.dictation}>
          <View style={[styles.dictateBox, glass(p)]}>
            <TextInput
              ref={draftRef}
              value={draft}
              onChangeText={setDraft}
              placeholder="Touche le micro du clavier et parle…"
              placeholderTextColor={p.ink3}
              style={[styles.dictateInput, { color: p.ink }]}
              multiline
              maxLength={DICTATION_MAX}
              editable={!creating}
              selectionColor={p.accent}
              keyboardAppearance="dark"
              accessibilityLabel="Note à dicter"
            />
            <Pressable
              onPress={saveDictation}
              disabled={!draft.trim() || creating}
              style={({ pressed }) => [{ opacity: draft.trim() ? 1 : 0.45 }, pressed && { transform: [{ scale: 0.94 }] }]}
              accessibilityRole="button"
              accessibilityLabel="Ranger la note"
              accessibilityState={{ disabled: !draft.trim() || creating, busy: creating }}
            >
              <ElioMascot size={42} mood={creating ? "reflechit" : "ecoute"} ring={false} />
            </Pressable>
          </View>
          <View style={styles.dictateActions}>
            <Pressable onPress={createBlank} disabled={creating} hitSlop={8} accessibilityRole="button">
              <Text style={[type.footnote, { color: p.ink2 }]}>Écrire moi-même</Text>
            </Pressable>
            <Pressable onPress={() => setDraft(null)} disabled={creating} hitSlop={8} accessibilityRole="button">
              <Text style={[type.footnote, { color: p.ink3 }]}>Annuler</Text>
            </Pressable>
          </View>
          {creating ? (
            <Text style={[type.footnote, { color: p.ink3, marginTop: 6 }]} accessibilityLiveRegion="polite">
              Elio range ta note…
            </Text>
          ) : null}
        </View>
      )}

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

      {tags.length || hasPeople ? (
        <View style={styles.filters}>
          <FilterChips options={noteFilterOptions(hasPeople, tags)} value={filter} onChange={setFilter} />
        </View>
      ) : null}

      {!notes && !error ? (
        <Skeleton variant="person" rows={4} />
      ) : notes && count === 0 ? (
        <EmptyState
          icon="note"
          title="Aucune note pour l'instant"
          body={"Dicte une note : Elio trouve le titre et la relie à tes proches. Tu peux aussi dire à Elio «\u00a0note que…\u00a0»."}
        />
      ) : filtered.length ? (
        filtered.map((item, index) => (
          <Rise key={item.id} index={index}>
            <NoteCard note={item} now={now} onPress={() => router.push(`/note/${item.id}`)} />
          </Rise>
        ))
      ) : notes ? (
        <EmptyState icon="search" title="Aucun résultat" body={query.trim() ? `Aucune note ne contient «\u00a0${query.trim()}\u00a0».` : "Aucune note dans ce filtre."} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20 },
  dictate: { flexDirection: "row", alignItems: "center", gap: 12, height: 56, borderRadius: 28, paddingLeft: 18, paddingRight: 7, marginBottom: 14 },
  dictation: { marginBottom: 14 },
  dictateBox: { flexDirection: "row", alignItems: "flex-end", gap: 12, minHeight: 56, borderRadius: 28, paddingLeft: 18, paddingRight: 7, paddingVertical: 7 },
  dictateInput: { flex: 1, fontFamily: font.regular, fontSize: 15, lineHeight: 21, maxHeight: 220, paddingTop: 10, paddingBottom: 10 },
  dictateActions: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 18, marginTop: 10 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 46, borderRadius: 23, paddingHorizontal: 16, marginBottom: 14 },
  searchInput: { flex: 1, fontFamily: font.regular, fontSize: 15, paddingVertical: 10 },
  filters: { marginBottom: 16 },
});
