// Éditeur de note : titre et texte enregistrés tout seuls, liens [[...]] avec suggestions,
// liens sortants et rétroliens en dessous.

import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinkedList, openLinked } from "../../components/LinkedList";
import { Avatar } from "../../components/Avatar";
import { Icon } from "../../components/Icon";
import { EmptyState, ErrorBanner, IconButton, SectionLabel } from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import { activeLinkQuery, completeLink, editorTitle, isEmptyNote, resolveLink, splitSegments, suggestLinks } from "../../lib/noteText";
import { useNotes } from "../../lib/notes";
import { usePeople } from "../../lib/people";
import { serialize } from "../../lib/serial";
import type { LinkedItem, NoteDetail } from "../../lib/types";
import { useKeyboardHeight } from "../../lib/useKeyboardHeight";
import { font, glass, type, useTheme } from "../../theme";

const SAVE_DELAY = 700;
/** Nouvel essai après un échec réseau ou serveur, tant que l'écran est ouvert. */
const RETRY_DELAY = 4000;

type SaveState = "idle" | "saving" | "saved" | "error";
type Links = Pick<NoteDetail, "outgoing" | "backlinks">;

function SaveStatus({ state }: { state: SaveState }) {
  const p = useTheme();
  if (state === "idle") return null;
  const label = { saving: "Enregistrement…", saved: "Enregistré", error: "Non enregistré" }[state];
  return (
    <Text style={[type.mono, { fontSize: 11.5, color: state === "error" ? p.danger : p.ink3 }]} accessibilityLiveRegion="polite">
      {label}
    </Text>
  );
}

/** Bandeau de suggestions posé au-dessus du clavier pendant la saisie d'un [[lien]]. */
function Suggestions({
  items,
  query,
  bottom,
  onPick,
}: {
  items: LinkedItem[];
  query: string;
  bottom: number;
  onPick: (label: string) => void;
}) {
  const p = useTheme();
  const exact = items.some((i) => i.label.toLowerCase() === query.trim().toLowerCase());
  const create = query.trim() && !exact ? query.trim() : null;
  if (!items.length && !create) return null;
  return (
    <View style={[styles.suggest, { bottom, backgroundColor: "#0E1014", borderTopColor: p.edge }]}>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestRow}>
        {items.map((item) => (
          <Pressable
            key={`${item.type}:${item.id}`}
            onPress={() => onPick(item.label)}
            style={({ pressed }) => [styles.suggestChip, glass(p), pressed && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityLabel={`Lier ${item.label}`}
          >
            {item.type === "person" ? (
              <Avatar name={item.label} size={20} />
            ) : (
              <Icon name="note" size={15} color={p.school} />
            )}
            <Text style={[type.footnote, { color: p.ink, fontFamily: font.semibold }]} numberOfLines={1}>
              {item.label}
            </Text>
          </Pressable>
        ))}
        {create ? (
          <Pressable
            onPress={() => onPick(create)}
            style={({ pressed }) => [styles.suggestChip, { backgroundColor: p.accentSoft, borderColor: p.accentEdge, borderWidth: 1 }, pressed && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityLabel={`Créer la note ${create}`}
          >
            <Icon name="plus" size={15} color={p.accent} />
            <Text style={[type.footnote, { color: p.accent, fontFamily: font.semibold }]} numberOfLines={1}>
              {`Nouvelle note « ${create} »`}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

export default function NoteScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { id, dictate } = useLocalSearchParams<{ id: string; dictate?: string }>();
  const { notes, refresh: refreshNotes, upsert, remove } = useNotes();
  const { people, refresh: refreshPeople } = usePeople();
  const keyboard = useKeyboardHeight();

  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [links, setLinks] = useState<Links>({ outgoing: [], backlinks: [] });
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [editing, setEditing] = useState(false);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  /** Position imposée au curseur juste après l'insertion d'un lien, relâchée au mouvement suivant. */
  const [forcedSelection, setForcedSelection] = useState<{ start: number; end: number } | undefined>();
  const bodyRef = useRef<ComponentRef<typeof TextInput>>(null);

  // Dernières valeurs, lues par l'enregistrement différé et à la sortie de l'écran.
  const latest = useRef({ title, text, tags });
  latest.current = { title, text, tags };
  const dirty = useRef(false);
  const deleted = useRef(false);
  const mounted = useRef(true);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const loadedRef = useRef(false);
  loadedRef.current = loaded;
  const knownNotes = useRef(notes);
  knownNotes.current = notes;

  const load = useCallback(async () => {
    try {
      const note = await api.note(id);
      // Le serveur stocke la première ligne comme titre quand aucun n'est choisi : on ne l'affiche pas deux fois.
      setTitle(editorTitle(note));
      setText(note.text);
      setTags(note.tags);
      setLinks({ outgoing: note.outgoing, backlinks: note.backlinks });
      setEditing(!note.text.trim());
      setLoadError(null);
      setLoaded(true);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Impossible d'ouvrir cette note.");
    }
  }, [id]);

  useEffect(() => {
    load();
    if (!people) refreshPeople();
    if (!notes) refreshNotes();
    // Personnes et notes servent aux suggestions et à l'ouverture des liens : chargées si besoin, une fois.
  }, [load]);

  /** Un enregistrement : lit les dernières valeurs au moment où il part, jamais en même temps qu'un autre (voir save). */
  const saveOnce = async () => {
    if (!dirty.current || deleted.current) return;
    clearTimeout(retryTimer.current);
    dirty.current = false;
    if (mounted.current) setSaveState("saving");
    try {
      const { title: t, text: body } = latest.current;
      const note = await api.updateNote(id, { title: t.trim() || null, text: body });
      if (deleted.current) return;
      upsert(note);
      if (!mounted.current) return;
      // Le serveur recalcule les liens à l'enregistrement : on relit ceux de la note.
      const detail = await api.note(id);
      if (!mounted.current || deleted.current) return;
      setLinks({ outgoing: detail.outgoing, backlinks: detail.backlinks });
      setSaveState(dirty.current ? "saving" : "saved");
      // Un lien vers une note inconnue l'a créée sur le serveur : elle doit apparaître dans la liste.
      const known = new Set((knownNotes.current ?? []).map((n) => n.id));
      if (detail.outgoing.some((l) => l.type === "note" && !known.has(l.id))) refreshNotes();
    } catch (err) {
      dirty.current = true;
      if (!mounted.current) return;
      setSaveState("error");
      // Réseau coupé, serveur indisponible ou limite atteinte : on réessaie tout seul.
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 0 || status === 429 || status >= 500) retryTimer.current = setTimeout(() => void save(), RETRY_DELAY);
    }
  };
  const saveOnceRef = useRef(saveOnce);
  saveOnceRef.current = saveOnce;
  // Les enregistrements passent un par un : deux PATCH ne se croisent jamais, le dernier texte gagne toujours.
  const save = useRef(serialize(() => saveOnceRef.current())).current;

  // Enregistrement automatique, un court instant après la dernière frappe.
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => void save(), SAVE_DELAY);
    return () => clearTimeout(t);
  }, [title, text, save]);

  // En quittant l'écran : on enregistre sans attendre le délai, ou on jette une note restée vide
  // (ni titre, ni texte, ni tags). Une note qui a du contenu n'est jamais supprimée ici.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(retryTimer.current);
      if (loadedRef.current && !deleted.current && isEmptyNote(latest.current)) {
        deleted.current = true;
        remove(id);
        api.deleteNote(id).catch(() => {});
      } else {
        void save();
      }
    };
  }, [save, remove, id]);

  const edit = (setter: (v: string) => void) => (v: string) => {
    dirty.current = true;
    setter(v);
  };

  const active = editing ? activeLinkQuery(text, selection.start) : null;
  const suggestions = useMemo(
    () => (active ? suggestLinks(active.query, people ?? [], notes ?? [], { exclude: id }) : []),
    [active?.query, people, notes, id],
  );

  const pick = (label: string) => {
    if (!active) return;
    const next = completeLink(text, active.start, selection.start, label);
    dirty.current = true;
    setText(next.text);
    const sel = { start: next.cursor, end: next.cursor };
    setSelection(sel);
    setForcedSelection(sel);
    Haptics.selectionAsync();
  };

  const openTarget = async (target: string) => {
    // Le texte est enregistré d'abord : le serveur crée alors lui-même les notes manquantes, sans doublon.
    await save().catch(() => {});
    const found = resolveLink(target, people ?? [], notes ?? []);
    if (found) return openLinked(found);
    try {
      // Lien vers une note qui n'existe pas encore : on la crée, comme Obsidian.
      const note = await api.createNote({ title: target, text: "" });
      upsert(note);
      openLinked({ type: "note", id: note.id });
    } catch (err) {
      Alert.alert("Lien introuvable", err instanceof ApiError ? err.message : "Impossible d'ouvrir ce lien.");
    }
  };

  const confirmDelete = () =>
    Alert.alert("Supprimer cette note ?", "Les liens vers elle disparaîtront aussi. C'est définitif.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer",
        style: "destructive",
        onPress: async () => {
          try {
            deleted.current = true;
            await api.deleteNote(id);
            remove(id);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            router.back();
          } catch (err) {
            deleted.current = false;
            Alert.alert("Suppression impossible", err instanceof ApiError ? err.message : "Réessaie dans un instant.");
          }
        },
      },
    ]);

  const startEditing = () => {
    setEditing(true);
    requestAnimationFrame(() => bodyRef.current?.focus());
  };

  // Ouverte depuis « Dicte une note » : le clavier (et son micro) s'ouvre tout de suite.
  useEffect(() => {
    if (loaded && dictate) requestAnimationFrame(() => bodyRef.current?.focus());
  }, [loaded, dictate]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/notes"));
  const top = (
    <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
      <IconButton icon="back" label="Retour" onPress={back} />
      <View style={styles.status}>
        <SaveStatus state={saveState} />
      </View>
      <IconButton icon="graph" label="Voir dans le graphe" onPress={() => router.push("/graph")} />
      {loaded ? <IconButton icon="trash" label="Supprimer la note" color={p.danger} onPress={confirmDelete} /> : null}
    </View>
  );

  if (loadError) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg }}>
        {top}
        <View style={styles.content}>
          <ErrorBanner message={loadError} onRetry={load} />
          <EmptyState icon="note" title="Note introuvable" body="Elle a peut-être été supprimée." />
        </View>
      </View>
    );
  }

  const segments = splitSegments(text);

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      {top}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        <TextInput
          value={title}
          onChangeText={edit(setTitle)}
          placeholder="Titre"
          placeholderTextColor={p.ink3}
          style={[styles.title, { color: p.ink }]}
          keyboardAppearance="dark"
          selectionColor={p.accent}
          multiline
          submitBehavior="blurAndSubmit"
          returnKeyType="next"
          onSubmitEditing={startEditing}
          editable={loaded}
          accessibilityLabel="Titre de la note"
        />
        {tags.length ? (
          <View style={styles.tags}>
            {tags.map((t) => (
              <Text key={t} style={[type.mono, { color: p.accent, fontSize: 12.5 }]}>
                #{t}
              </Text>
            ))}
          </View>
        ) : null}

        {editing || !text.trim() ? (
          <TextInput
            ref={bodyRef}
            value={text}
            onChangeText={edit(setText)}
            onSelectionChange={(e) => {
              setSelection(e.nativeEvent.selection);
              setForcedSelection(undefined);
            }}
            selection={forcedSelection}
            onFocus={() => setEditing(true)}
            onBlur={() => setEditing(false)}
            placeholder={
              dictate ? "Touche le micro du clavier et parle. La première phrase servira de titre." : "Écris ici. Tape [[ pour relier une personne ou une note."
            }
            keyboardAppearance="dark"
            placeholderTextColor={p.ink3}
            style={[styles.body, { color: p.ink }]}
            selectionColor={p.accent}
            multiline
            scrollEnabled={false}
            textAlignVertical="top"
            editable={loaded}
            accessibilityLabel="Texte de la note"
          />
        ) : (
          <Pressable onPress={startEditing} accessibilityRole="button" accessibilityHint="Touche pour modifier">
            <Text style={[styles.body, { color: p.ink }]}>
              {segments.map((s, i) =>
                s.kind === "text" ? (
                  s.text
                ) : (
                  <Text
                    key={i}
                    onPress={() => openTarget(s.target)}
                    style={[styles.link, { color: p.accent }]}
                    accessibilityRole="link"
                  >
                    {s.label}
                  </Text>
                ),
              )}
            </Text>
          </Pressable>
        )}

        {loaded ? (
          <View style={[styles.links, { borderTopColor: p.line }]}>
            <View style={styles.section}>
              <SectionLabel>Liens sortants</SectionLabel>
              <LinkedList items={links.outgoing} empty="Aucun lien. Écris [[ pour en créer un." />
            </View>
            <View style={styles.section}>
              <SectionLabel>Rétroliens</SectionLabel>
              <LinkedList items={links.backlinks} empty="Rien ne pointe encore vers cette note." />
            </View>
          </View>
        ) : null}
      </ScrollView>
      {active ? <Suggestions items={suggestions} query={active.query} bottom={keyboard} onPick={pick} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 120 },
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20 },
  status: { flex: 1, alignItems: "center" },
  title: { fontFamily: font.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.5, paddingVertical: 4 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
  body: { fontFamily: font.regular, fontSize: 17, lineHeight: 26, minHeight: 160, marginTop: 14, paddingTop: 0 },
  link: { fontFamily: font.semibold },
  links: { marginTop: 28, paddingTop: 24, borderTopWidth: StyleSheet.hairlineWidth },
  section: { marginBottom: 24 },
  suggest: { position: "absolute", left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  suggestRow: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  suggestChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, maxWidth: 240 },
});
