// « Partagé avec Elio » : aperçu de ce qui arrive du bouton Partager d'iOS, un mot facultatif,
// puis ce qu'Elio a rangé et, si une réponse est attendue, un brouillon à copier (Elio n'envoie rien).

import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioMark } from "../components/ElioMark";
import { Icon, type IconName } from "../components/Icon";
import { Rise } from "../components/Rise";
import { Button, Eyebrow, IconButton } from "../components/ui";
import { ApiError } from "../lib/api";
import { SITE_URL } from "../lib/env";
import { chatNotice, type Notice } from "../lib/errors";
import { usePeople } from "../lib/people";
import { SHARE_AVAILABLE, usePendingShare, useSendShare } from "../lib/share";
import { displayUrl, resultTitle, SHARE_LIMITS, shareTitle, type SavedItem, type SharedContent, type ShareResult } from "../lib/shareLogic";
import { useToday } from "../lib/today";
import { font, glass, radius, space, type, useTheme, type Palette } from "../theme";

const KIND: Record<SavedItem["kind"], { icon: IconName; label: string; tone: (p: Palette) => [string, string] }> = {
  event: { icon: "cal", label: "Agenda", tone: (p) => [p.school, p.schoolSoft] },
  task: { icon: "check", label: "À faire", tone: (p) => [p.accent, p.accentSoft] },
  person: { icon: "user", label: "Personne", tone: (p) => [p.neutral, p.neutralSoft] },
  note: { icon: "note", label: "Note", tone: (p) => [p.ink2, p.surface] },
};

export default function ShareScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { pending, setPending } = usePendingShare();
  const send = useSendShare();
  const { refresh } = useToday();
  const { refresh: refreshPeople } = usePeople();
  // Copie locale : un nouveau partage pendant l'envoi ne change pas ce qui est affiché.
  const [content, setContent] = useState<SharedContent | null>(pending);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ShareResult | null>(null);
  const [error, setError] = useState<Notice | null>(null);

  // Nouveau partage reçu alors que l'écran est ouvert : on repart de zéro.
  useEffect(() => {
    if (pending && pending !== content && !busy) {
      setContent(pending);
      setNote("");
      setResult(null);
      setError(null);
    }
  }, [pending, content, busy]);

  const close = () => {
    setPending(null);
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  const ranger = async () => {
    if (!content || busy) return;
    setBusy(true);
    setError(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    try {
      const res = await send(content, note);
      setResult(res);
      setPending(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      refresh();
      refreshPeople();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? chatNotice(err.status, err.body, SITE_URL)
          : { text: "Je n'ai pas réussi à préparer ce partage. Réessaie dans un instant." },
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: p.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <View style={styles.top}>
          <View style={styles.brand}>
            <ElioMark size={28} />
            <Eyebrow>Partagé avec Elio</Eyebrow>
          </View>
          <IconButton icon="x" label="Fermer" onPress={close} />
        </View>

        {!content ? (
          <Nothing />
        ) : result ? (
          <Result result={result} onDone={close} />
        ) : (
          <>
            <Rise index={0}>
              <Text style={[type.largeTitle, { color: p.ink, fontSize: 26, lineHeight: 32 }]} accessibilityRole="header">
                {shareTitle(content)}
              </Text>
              <Text style={[type.callout, { color: p.ink2, marginTop: 6 }]}>
                Elio va ranger les rendez-vous, les choses à faire et ce qu'il apprend sur les gens.
              </Text>
            </Rise>

            <Rise index={1}>
              <Preview content={content} />
            </Rise>

            <Rise index={2}>
              <View style={[styles.noteBox, glass(p)]}>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Ajoute un mot (facultatif) : « c'est Neil, mon coloc »"
                  placeholderTextColor={p.ink3}
                  style={[type.body, styles.noteInput, { color: p.ink }]}
                  multiline
                  maxLength={SHARE_LIMITS.maxNoteChars}
                  selectionColor={p.accent}
                  keyboardAppearance="dark"
                  editable={!busy}
                  accessibilityLabel="Ajoute un mot"
                />
              </View>
            </Rise>

            {error ? <ErrorNotice notice={error} /> : null}

            <Rise index={3}>
              <Button label={busy ? "Elio range…" : "Ranger"} icon="spark" onPress={ranger} busy={busy} />
            </Rise>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Aperçu : captures, texte (façon citation) et lien. */
function Preview({ content }: { content: SharedContent }) {
  const p = useTheme();
  const [expanded, setExpanded] = useState(false);
  const long = (content.text?.length ?? 0) > 280;
  return (
    <View style={[styles.card, glass(p)]}>
      {content.images.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shots}>
          {content.images.map((img) => (
            <Image
              key={img.uri}
              source={{ uri: img.uri }}
              style={[
                styles.shot,
                { backgroundColor: p.surface, aspectRatio: img.width && img.height ? img.width / img.height : 0.5 },
              ]}
              resizeMode="cover"
              accessibilityLabel="Capture partagée"
            />
          ))}
        </ScrollView>
      ) : null}
      {content.text ? (
        <Pressable onPress={() => long && setExpanded((e) => !e)} disabled={!long}>
          <View style={[styles.quote, { borderLeftColor: p.accent }]}>
            <Text style={[type.callout, { color: p.ink }]} numberOfLines={expanded ? undefined : 8}>
              {content.text}
            </Text>
          </View>
          {long ? (
            <Text style={[type.footnote, { color: p.accent, fontFamily: font.semibold, marginTop: 6 }]}>
              {expanded ? "Réduire" : "Voir tout"}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
      {content.url ? (
        <View style={[styles.link, { backgroundColor: p.surface }]}>
          <Icon name="link" size={16} color={p.ink2} />
          <Text style={[type.footnote, { color: p.ink2, flex: 1 }]} numberOfLines={1}>
            {displayUrl(content.url)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Ce qu'Elio a rangé, sa réponse et le brouillon éventuel. */
function Result({ result, onDone }: { result: ShareResult; onDone: () => void }) {
  const p = useTheme();
  return (
    <>
      <Rise index={0}>
        <Text style={[type.largeTitle, { color: p.ink, fontSize: 26, lineHeight: 32 }]} accessibilityRole="header">
          {resultTitle(result)}
        </Text>
        {result.source ? (
          <Text style={[type.callout, { color: p.ink2, marginTop: 6 }]}>Depuis {result.source}</Text>
        ) : null}
      </Rise>

      {result.saved.length ? (
        <Rise index={1}>
          <View style={[styles.card, glass(p), { gap: 12 }]}>
            {result.saved.map((item, i) => {
              const k = KIND[item.kind];
              const [fg, bg] = k.tone(p);
              return (
                <View key={`${item.kind}-${i}`} style={styles.saved}>
                  <View style={[styles.savedIcon, { backgroundColor: bg }]}>
                    <Icon name={k.icon} size={17} color={fg} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[type.caption, { color: p.ink3 }]}>{k.label}</Text>
                    <Text style={[type.callout, { color: p.ink }]}>{item.label}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </Rise>
      ) : null}

      <Rise index={2}>
        <View style={styles.reply}>
          <ElioMark size={26} />
          <View style={[styles.bubble, glass(p)]}>
            <Text style={[type.callout, { color: p.ink }]}>{result.reply}</Text>
          </View>
        </View>
      </Rise>

      {result.draft ? (
        <Rise index={3}>
          <Draft text={result.draft} />
        </Rise>
      ) : null}

      <Rise index={4}>
        <Button label="Terminé" kind="glass" onPress={onDone} />
      </Rise>
    </>
  );
}

/** Brouillon de réponse : à copier puis coller dans WhatsApp ou Messages. Elio n'envoie jamais rien lui-même. */
function Draft({ text }: { text: string }) {
  const p = useTheme();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    await Clipboard.setStringAsync(text);
    setCopied(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  };

  return (
    <View style={[styles.card, glass(p)]}>
      <View style={styles.draftHead}>
        <Text style={[type.subhead, { color: p.ink }]}>Tu pourrais répondre</Text>
        <Pressable
          onPress={copy}
          style={({ pressed }) => [styles.copy, { backgroundColor: p.accentSoft, borderColor: p.accentEdge }, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel="Copier le brouillon"
        >
          <Icon name={copied ? "check" : "copy"} size={15} color={p.accent} />
          <Text style={[type.footnote, { color: p.accent, fontFamily: font.semibold }]}>{copied ? "Copié" : "Copier"}</Text>
        </Pressable>
      </View>
      <View style={[styles.draft, { backgroundColor: p.surface }]}>
        <Text style={[type.callout, { color: p.ink }]} selectable>
          {text}
        </Text>
      </View>
      <Text style={[type.footnote, { color: p.ink3, marginTop: 8 }]}>Colle-le dans ta conversation : Elio n'envoie rien à ta place.</Text>
    </View>
  );
}

function ErrorNotice({ notice }: { notice: Notice }) {
  const p = useTheme();
  return (
    <View style={[styles.notice, { backgroundColor: p.dangerSoft }]} accessibilityLiveRegion="polite">
      <View style={styles.noticeRow}>
        <Icon name="alert" size={18} color={p.danger} />
        <Text style={[type.footnote, { color: p.ink, flex: 1 }]}>{notice.text}</Text>
      </View>
      {notice.action ? (
        <Pressable onPress={() => WebBrowser.openBrowserAsync(notice.action!.url)} hitSlop={8} style={{ marginTop: 8 }}>
          <Text style={[type.footnote, { color: p.accent, fontFamily: font.semibold }]}>{notice.action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Écran ouvert sans rien à ranger : on explique comment partager. */
function Nothing() {
  const p = useTheme();
  const steps = ["Dans WhatsApp, Messages ou Photos, touche Partager", "Choisis « Ranger avec Elio »", "Ajoute un mot si tu veux, puis Ranger"];
  return (
    <Rise>
      <Text style={[type.largeTitle, { color: p.ink, fontSize: 26, lineHeight: 32 }]} accessibilityRole="header">
        Partage-moi tes messages
      </Text>
      <Text style={[type.callout, { color: p.ink2, marginTop: 6 }]}>
        Un message, une capture d'écran ou un lien : je range les rendez-vous, les tâches et ce que j'apprends sur les gens.
      </Text>
      <View style={[styles.card, glass(p), { gap: 12, marginTop: space.xl }]}>
        {steps.map((s, i) => (
          <View key={s} style={styles.saved}>
            <View style={[styles.savedIcon, { backgroundColor: p.accentSoft }]}>
              <Text style={{ color: p.accent, fontFamily: font.monoSemibold }}>{i + 1}</Text>
            </View>
            <Text style={[type.callout, { color: p.ink, flex: 1 }]}>{s}</Text>
          </View>
        ))}
      </View>
      {!SHARE_AVAILABLE ? (
        <Text style={[type.footnote, { color: p.ink3, marginTop: 12 }]}>
          Le bouton Partager marche dans l'app installée, pas dans Expo Go.
        </Text>
      ) : null}
    </Rise>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingTop: 18, gap: space.xl },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  card: { borderRadius: radius, padding: space.lg, gap: space.md },
  shots: { gap: 10 },
  shot: { height: 220, borderRadius: 16 },
  quote: { borderLeftWidth: 3, paddingLeft: 12, paddingVertical: 2 },
  link: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  noteBox: { borderRadius: radius, paddingHorizontal: 16, paddingVertical: 4 },
  noteInput: { minHeight: 52, maxHeight: 140, paddingTop: 12, paddingBottom: 12 },
  saved: { flexDirection: "row", alignItems: "center", gap: 12 },
  savedIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  reply: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  bubble: { flex: 1, borderRadius: radius, borderTopLeftRadius: 6, padding: 14 },
  draftHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  copy: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, minHeight: 32, borderRadius: 16, borderWidth: 1 },
  draft: { borderRadius: 14, padding: 12 },
  notice: { borderRadius: radius, padding: 14 },
  noticeRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
});
