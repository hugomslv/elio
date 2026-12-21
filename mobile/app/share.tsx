// « Partagé avec Elio » : aperçu de ce qui arrive du bouton Partager d'iOS, un mot facultatif,
// puis ce qu'Elio a rangé et, si une réponse est attendue, un brouillon à copier (Elio n'envoie rien).

import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState, type ComponentProps } from "react";
import {
  ActivityIndicator,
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
import { Rise } from "../components/Rise";
import { ApiError } from "../lib/api";
import { SITE_URL } from "../lib/env";
import { chatNotice, type Notice } from "../lib/errors";
import { usePeople } from "../lib/people";
import { SHARE_AVAILABLE, usePendingShare, useSendShare } from "../lib/share";
import { displayUrl, resultTitle, SHARE_LIMITS, shareTitle, type SavedItem, type SharedContent, type ShareResult } from "../lib/shareLogic";
import { useToday } from "../lib/today";
import { raised, radius, space, type, useTheme, type Palette } from "../theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

const KIND: Record<SavedItem["kind"], { icon: IconName; label: string; tone: (p: Palette) => [string, string] }> = {
  event: { icon: "calendar-outline", label: "Agenda", tone: (p) => [p.accent, p.accentSoft] },
  task: { icon: "checkmark-circle-outline", label: "À faire", tone: (p) => [p.task, p.taskSoft] },
  person: { icon: "person-outline", label: "Personne", tone: (p) => [p.school, p.schoolSoft] },
  note: { icon: "document-text-outline", label: "Note", tone: (p) => [p.ink2, p.surface2] },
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
            <ElioMark size={30} flat />
            <Text style={[type.eyebrow, { color: p.accent }]}>Partagé avec Elio</Text>
          </View>
          <Pressable
            onPress={close}
            hitSlop={12}
            style={[styles.close, { backgroundColor: p.surface2 }]}
            accessibilityRole="button"
            accessibilityLabel="Fermer"
          >
            <Ionicons name="close" size={18} color={p.ink2} />
          </Pressable>
        </View>

        {!content ? (
          <Nothing />
        ) : result ? (
          <Result result={result} onDone={close} />
        ) : (
          <>
            <Rise index={0}>
              <Text style={[type.largeTitle, { color: p.ink }]} accessibilityRole="header">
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
              <View style={[styles.noteBox, { backgroundColor: p.surface, borderColor: p.line }]}>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Ajoute un mot (facultatif) : « c'est Neil, mon coloc »"
                  placeholderTextColor={p.ink3}
                  style={[type.body, styles.noteInput, { color: p.ink }]}
                  multiline
                  maxLength={SHARE_LIMITS.maxNoteChars}
                  selectionColor={p.accent}
                  editable={!busy}
                  accessibilityLabel="Ajoute un mot"
                />
              </View>
            </Rise>

            {error ? <ErrorNotice notice={error} /> : null}

            <Rise index={3}>
              <Pressable
                onPress={ranger}
                disabled={busy}
                style={({ pressed }) => [
                  styles.button,
                  { backgroundColor: p.accent, opacity: busy ? 0.85 : 1 },
                  pressed && { transform: [{ scale: 0.98 }] },
                ]}
                accessibilityRole="button"
                accessibilityState={{ busy }}
              >
                {busy ? (
                  <View style={styles.busy}>
                    <ActivityIndicator color="white" />
                    <Text style={styles.buttonText}>Elio range…</Text>
                  </View>
                ) : (
                  <View style={styles.busy}>
                    <Ionicons name="sparkles" size={18} color="white" />
                    <Text style={styles.buttonText}>Ranger</Text>
                  </View>
                )}
              </Pressable>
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
    <View style={[styles.card, { backgroundColor: p.surface }, raised(p)]}>
      {content.images.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shots}>
          {content.images.map((img) => (
            <Image
              key={img.uri}
              source={{ uri: img.uri }}
              style={[
                styles.shot,
                { backgroundColor: p.surface2, aspectRatio: img.width && img.height ? img.width / img.height : 0.5 },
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
            <Text style={[type.footnote, { color: p.accent, fontWeight: "600", marginTop: 6 }]}>
              {expanded ? "Réduire" : "Voir tout"}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
      {content.url ? (
        <View style={[styles.link, { backgroundColor: p.surface2 }]}>
          <Ionicons name="link" size={16} color={p.ink2} />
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
        <Text style={[type.largeTitle, { color: p.ink }]} accessibilityRole="header">
          {resultTitle(result)}
        </Text>
        {result.source ? (
          <Text style={[type.callout, { color: p.ink2, marginTop: 6 }]}>Depuis {result.source}</Text>
        ) : null}
      </Rise>

      {result.saved.length ? (
        <Rise index={1}>
          <View style={[styles.card, { backgroundColor: p.surface, gap: 12 }, raised(p)]}>
            {result.saved.map((item, i) => {
              const k = KIND[item.kind];
              const [fg, bg] = k.tone(p);
              return (
                <View key={`${item.kind}-${i}`} style={styles.saved}>
                  <View style={[styles.savedIcon, { backgroundColor: bg }]}>
                    <Ionicons name={k.icon} size={17} color={fg} />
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
          <ElioMark size={28} flat />
          <View style={[styles.bubble, { backgroundColor: p.surface }, raised(p)]}>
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
        <Pressable
          onPress={onDone}
          style={({ pressed }) => [styles.button, { backgroundColor: p.ink }, pressed && { transform: [{ scale: 0.98 }] }]}
          accessibilityRole="button"
        >
          <Text style={[styles.buttonText, { color: p.bg }]}>Terminé</Text>
        </Pressable>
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
    <View style={[styles.card, { backgroundColor: p.surface }, raised(p)]}>
      <View style={styles.draftHead}>
        <Text style={[type.subhead, { color: p.ink }]}>Tu pourrais répondre</Text>
        <Pressable
          onPress={copy}
          style={({ pressed }) => [styles.copy, { backgroundColor: copied ? p.taskSoft : p.accentSoft }, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel="Copier le brouillon"
        >
          <Ionicons name={copied ? "checkmark" : "copy-outline"} size={15} color={copied ? p.task : p.accent} />
          <Text style={[type.footnote, { color: copied ? p.task : p.accent, fontWeight: "700" }]}>{copied ? "Copié" : "Copier"}</Text>
        </Pressable>
      </View>
      <View style={[styles.draft, { backgroundColor: p.surface2 }]}>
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
    <View style={[styles.notice, { backgroundColor: p.accentSoft }]} accessibilityLiveRegion="polite">
      <View style={styles.noticeRow}>
        <Ionicons name="alert-circle-outline" size={18} color={p.accent} />
        <Text style={[type.footnote, { color: p.ink, flex: 1 }]}>{notice.text}</Text>
      </View>
      {notice.action ? (
        <Pressable onPress={() => WebBrowser.openBrowserAsync(notice.action!.url)} hitSlop={8} style={{ marginTop: 8 }}>
          <Text style={[type.footnote, { color: p.accent, fontWeight: "700" }]}>{notice.action.label}</Text>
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
      <Text style={[type.largeTitle, { color: p.ink }]} accessibilityRole="header">
        Partage-moi tes messages
      </Text>
      <Text style={[type.callout, { color: p.ink2, marginTop: 6 }]}>
        Un message, une capture d'écran ou un lien : je range les rendez-vous, les tâches et ce que j'apprends sur les gens.
      </Text>
      <View style={[styles.card, { backgroundColor: p.surface, gap: 12, marginTop: space.xl }, raised(p)]}>
        {steps.map((s, i) => (
          <View key={s} style={styles.saved}>
            <View style={[styles.savedIcon, { backgroundColor: p.accentSoft }]}>
              <Text style={{ color: p.accent, fontWeight: "700" }}>{i + 1}</Text>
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
  close: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  card: { borderRadius: radius, padding: space.lg, gap: space.md },
  shots: { gap: 10 },
  shot: { height: 220, borderRadius: 16 },
  quote: { borderLeftWidth: 3, paddingLeft: 12, paddingVertical: 2 },
  link: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  noteBox: { borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 4 },
  noteInput: { minHeight: 52, maxHeight: 140, paddingTop: 12, paddingBottom: 12 },
  button: { borderRadius: radius, minHeight: 54, alignItems: "center", justifyContent: "center" },
  busy: { flexDirection: "row", alignItems: "center", gap: 10 },
  buttonText: { color: "white", fontWeight: "600", fontSize: 17 },
  saved: { flexDirection: "row", alignItems: "center", gap: 12 },
  savedIcon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  reply: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  bubble: { flex: 1, borderRadius: radius, borderTopLeftRadius: 6, padding: 14 },
  draftHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  copy: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 },
  draft: { borderRadius: 14, padding: 12 },
  notice: { borderRadius: radius, padding: 14 },
  noticeRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
});
