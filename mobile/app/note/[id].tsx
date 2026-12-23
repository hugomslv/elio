// Note (maquette v2 « Note dictée ») : titre trouvé par Elio, texte avec les personnes en cyan cliquables,
// « Rangé tout seul » (ce que la note relie), rétroliens, et « Continuer à dicter ».
// Titre et texte s'éditent d'un tap et s'enregistrent tout seuls ; [[ propose des liens.

import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinkedList, openLinked } from "../../components/LinkedList";
import { Avatar } from "../../components/Avatar";
import { Icon } from "../../components/Icon";
import { Card, EmptyState, ErrorBanner, Eyebrow, IconButton, SectionLabel } from "../../components/ui";
import { ApiError, api } from "../../lib/api";
import { frenchShortDate, localIsoDate } from "../../lib/format";
import { activeLinkQuery, completeLink, editorTitle, isEmptyNote, resolveLink, splitSegments, suggestLinks } from "../../lib/noteText";
import { draftToRestore } from "../../lib/noteDraftLogic";
import { clearDraft, holdDraft, readDraft, writeDraft } from "../../lib/noteDrafts";
import { useNotes } from "../../lib/notes";
import { filedLines, frenchList, keptRawNotice, type FiledLine } from "../../lib/notesView";
import { usePeople } from "../../lib/people";
import { serialize } from "../../lib/serial";
import type { LinkedItem, NoteDetail } from "../../lib/types";
import { useKeyboardHeight } from "../../lib/useKeyboardHeight";
import { font, glass, type, useTheme } from "../../theme";

const SAVE_DELAY = 700;
/** Brouillon local (ELIO-16) : recopié sur le téléphone peu après chaque frappe, avant l'enregistrement. */
const DRAFT_DELAY = 250;
/** Nouvel essai après un échec réseau ou serveur, tant que l'écran est ouvert. */
const RETRY_DELAY = 4000;

type SaveState = "idle" | "saving" | "saved" | "error";
type Links = Pick<NoteDetail, "outgoing" | "backlinks">;

const SAVE_LABELS: Record<Exclude<SaveState, "idle">, string> = { saving: "Enregistrement…", saved: "Enregistré", error: "Non enregistré" };

/** « dimanche 10 janv. », dans le fuseau de l'appareil. */
function noteDay(iso: string): string {
  const d = frenchShortDate(localIsoDate(new Date(iso)));
  return d[0].toLowerCase() + d.slice(1);
}

/** Une ligne du bloc « Rangé tout seul » : icône, phrase, et les noms en cyan qui s'ouvrent d'un tap. */
function FiledRow({ line, first }: { line: FiledLine; first: boolean }) {
  const p = useTheme();
  const name = (item: LinkedItem) => (
    <Text key={item.id} onPress={() => openLinked(item)} style={[styles.inlineLink, { color: p.accent }]} accessibilityRole="link">
      {item.label}
    </Text>
  );
  const icon = line.kind === "people" ? "people" : line.kind === "note" ? "link" : "note";
  let content;
  let label: string;
  if (line.kind === "people") {
    const n = line.people.length;
    const intro = n > 1 ? "Ajoutée aux fiches de " : "Ajoutée à la fiche de ";
    label = intro + frenchList(line.people.map((x) => x.label));
    content = (
      <>
        {intro}
        {line.people.map((item, i) => (
          <Text key={item.id}>
            {i === 0 ? "" : i === n - 1 ? " et " : ", "}
            {name(item)}
          </Text>
        ))}
      </>
    );
  } else if (line.kind === "note") {
    label = `Reliée à la note ${line.note.label}`;
    content = <>Reliée à la note {name(line.note)}</>;
  } else {
    label = `Rangée dans ${line.tags.map((t) => `#${t}`).join(" · ")}`;
    content = label;
  }
  return (
    <View style={[styles.filedRow, !first && { borderTopColor: p.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
      <Icon name={icon} size={18} color={p.ink2} />
      <Text style={[type.callout, { color: p.ink2, flex: 1, fontSize: 14 }]} accessibilityLabel={label}>
        {content}
      </Text>
    </View>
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
              {`Nouvelle note «\u00a0${create}\u00a0»`}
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
  // voice=1 : la note vient d'être dictée et rangée par Elio (titre trouvé par lui).
  // kept=<statut> : dictée gardée telle quelle, Elio n'a pas pu la ranger (abonnement, limite, panne).
  const { id, voice, kept } = useLocalSearchParams<{ id: string; voice?: string; kept?: string }>();
  const { notes, refresh: refreshNotes, upsert, remove } = useNotes();
  const { people, refresh: refreshPeople } = usePeople();
  const keyboard = useKeyboardHeight();

  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [createdAt, setCreatedAt] = useState<string | null>(null);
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

  // L'éditeur garde la main sur le brouillon de cette note tant qu'il est ouvert.
  useEffect(() => holdDraft(id), [id]);

  const load = useCallback(async () => {
    try {
      const [note, draft] = await Promise.all([api.note(id), readDraft(id)]);
      // Le serveur stocke la première ligne comme titre quand aucun n'est choisi : on ne l'affiche pas deux fois.
      const server = { title: editorTitle(note), text: note.text };
      // Frappes jamais reçues par le serveur (app fermée avant l'enregistrement) : on les reprend et on les envoie.
      const restored = draftToRestore(server, draft);
      if (restored) dirty.current = true;
      else if (draft) void clearDraft(id);
      setTitle((restored ?? server).title);
      setText((restored ?? server).text);
      setTags(note.tags);
      setCreatedAt(note.created_at);
      setLinks({ outgoing: note.outgoing, backlinks: note.backlinks });
      setEditing(!(restored ?? server).text.trim());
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
      // Tout est reçu par le serveur : le brouillon local ne sert plus.
      if (!dirty.current) void clearDraft(id);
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

  // Brouillon local : survit à une fermeture de l'app avant l'enregistrement (ELIO-16).
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => void writeDraft(id, { title: latest.current.title, text: latest.current.text }), DRAFT_DELAY);
    return () => clearTimeout(t);
  }, [title, text, id]);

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
        void clearDraft(id);
        api.deleteNote(id).catch(() => {});
      } else {
        // Le brouillon d'abord : si l'enregistrement échoue (hors ligne), les dernières frappes restent sur le téléphone.
        if (dirty.current) void writeDraft(id, { title: latest.current.title, text: latest.current.text });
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
            void clearDraft(id);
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

  /** « Continuer à dicter » : le clavier s'ouvre avec le curseur à la fin du texte, prêt pour son micro. */
  const continueDictation = () => {
    const end = { start: text.length, end: text.length };
    setSelection(end);
    setForcedSelection(end);
    startEditing();
  };

  // Note vide (« Écrire moi-même ») : le clavier s'ouvre tout de suite.
  useEffect(() => {
    if (loaded && !latest.current.text.trim() && !latest.current.title.trim()) requestAnimationFrame(() => bodyRef.current?.focus());
  }, [loaded]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/notes"));
  const top = (
    <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
      <IconButton icon="back" label="Retour" onPress={back} />
      <View style={{ flex: 1 }} />
      <IconButton icon="graph" label="Voir dans le graphe" onPress={() => router.push("/graph")} />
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
  const filed = filedLines(links.outgoing, tags);
  const meta = [voice || kept ? "Note dictée" : "Note", createdAt ? noteDay(createdAt) : null, saveState === "idle" ? null : SAVE_LABELS[saveState]]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      {top}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        {voice ? (
          <View style={styles.found}>
            <Icon name="spark" size={14} color={p.accent} />
            <Eyebrow>Titre trouvé par Elio</Eyebrow>
          </View>
        ) : null}
        {kept ? (
          <Card style={styles.kept}>
            <Text style={[type.footnote, { color: p.ink2 }]} accessibilityLiveRegion="polite">
              {keptRawNotice(Number(kept))}
            </Text>
          </Card>
        ) : null}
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
        {loaded ? (
          <Text
            style={[type.mono, { color: saveState === "error" ? p.danger : p.ink3, fontSize: 12.5, marginTop: 6 }]}
            accessibilityLiveRegion="polite"
          >
            {meta}
          </Text>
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
            placeholder="Écris ou dicte avec le micro du clavier. Tape [[ pour relier une personne ou une note."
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
            <Text style={[styles.body, { color: p.ink2 }]}>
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
          <View style={styles.links}>
            <View style={styles.section}>
              <SectionLabel>{voice ? "Rangé tout seul" : "Liens trouvés"}</SectionLabel>
              {filed.length ? (
                <Card style={styles.filed}>
                  {filed.map((line, i) => (
                    <FiledRow key={line.kind === "note" ? line.note.id : line.kind} line={line} first={i === 0} />
                  ))}
                </Card>
              ) : (
                <Text style={[type.footnote, { color: p.ink3 }]}>Aucun lien. Écris [[ pour relier une personne ou une note.</Text>
              )}
            </View>
            {links.backlinks.length ? (
              <View style={styles.section}>
                <SectionLabel>Cité dans</SectionLabel>
                <LinkedList items={links.backlinks} empty="" />
              </View>
            ) : null}
            <Pressable onPress={confirmDelete} hitSlop={8} style={styles.delete} accessibilityRole="button">
              <Icon name="trash" size={16} color={p.danger} />
              <Text style={[type.footnote, { color: p.danger }]}>Supprimer la note</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
      {loaded && !editing ? (
        <View style={[styles.dictateBar, { paddingBottom: insets.bottom + 12 }]} pointerEvents="box-none">
          <Pressable
            onPress={continueDictation}
            style={({ pressed }) => [styles.dictate, glass(p), pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityHint="Ouvre le clavier à la fin de la note : touche son micro pour dicter"
          >
            <Icon name="mic" size={18} color={p.accent} />
            <Text style={[type.button, { color: p.ink }]}>Continuer à dicter</Text>
          </Pressable>
        </View>
      ) : null}
      {active ? <Suggestions items={suggestions} query={active.query} bottom={keyboard} onPick={pick} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 140 },
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20 },
  kept: { marginBottom: 14, paddingVertical: 12 },
  found: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  title: { fontFamily: font.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.6, paddingVertical: 2 },
  body: { fontFamily: font.regular, fontSize: 17, lineHeight: 27, minHeight: 120, marginTop: 14, paddingTop: 0 },
  link: { fontFamily: font.semibold },
  inlineLink: { fontFamily: font.semibold },
  links: { marginTop: 18 },
  section: { marginBottom: 22 },
  filed: { paddingVertical: 2 },
  filedRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingVertical: 10 },
  delete: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", paddingVertical: 8 },
  dictateBar: { position: "absolute", left: 20, right: 20, bottom: 0 },
  dictate: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, height: 52, borderRadius: 26 },
  suggest: { position: "absolute", left: 0, right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  suggestRow: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  suggestChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, maxWidth: 240 },
});
