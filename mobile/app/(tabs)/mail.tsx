// Courrier (ELIO-18) : colis à venir, mails importants résumés par Elio, réponses à valider d'un tap.
// Rien ne part sans confirmation : « Envoyer » ouvre toujours une alerte de validation.

import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect } from "expo-router";
import { useCallback, useState, type ComponentProps } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "../../components/Avatar";
import { Rise } from "../../components/Rise";
import { Skeleton } from "../../components/Skeleton";
import { Card, ErrorBanner, Header, SectionLabel } from "../../components/ui";
import { api, ApiError } from "../../lib/api";
import { localIsoDate } from "../../lib/format";
import { useGoogleConnect } from "../../lib/google";
import { deliveryLabel, draftPreview, formatTracking, isDueToday, parcelDetail, parcelStep, sendConfirm } from "../../lib/mailFormat";
import { useProfile } from "../../lib/profile";
import { relativeDate } from "../../lib/relativeTime";
import type { MailDraft, MailItem, MailOverview, Parcel } from "../../lib/types";
import { radius, type, useTheme } from "../../theme";

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/** Invitation à connecter Gmail, avec ce qu'Elio en fera. */
function ConnectGmail({ onDone }: { onDone: () => void }) {
  const p = useTheme();
  const { connect, busy } = useGoogleConnect(onDone, { gmail: true });
  const points: [ComponentProps<typeof Ionicons>["name"], string][] = [
    ["cube-outline", "Tes colis repérés, avec un rappel le jour de la livraison"],
    ["calendar-outline", "Rendez-vous et infos utiles rangés dans ton agenda et tes notes"],
    ["create-outline", "Des réponses préparées, envoyées seulement quand tu valides"],
  ];
  return (
    <Card style={styles.connect}>
      <View style={[styles.connectIcon, { backgroundColor: p.accentSoft }]}>
        <Ionicons name="mail-unread" size={28} color={p.accent} />
      </View>
      <Text style={[type.title, { color: p.ink, textAlign: "center" }]}>Elio s'occupe de tes mails</Text>
      <Text style={[type.callout, { color: p.ink2, textAlign: "center", marginTop: 6 }]}>
        Connecte Gmail : chaque quart d'heure, Elio lit les nouveaux mails et ne garde que l'essentiel.
      </Text>
      <View style={styles.points}>
        {points.map(([icon, text]) => (
          <View key={text} style={styles.point}>
            <Ionicons name={icon} size={18} color={p.accent} />
            <Text style={[type.footnote, { color: p.ink, flex: 1 }]}>{text}</Text>
          </View>
        ))}
      </View>
      <Pressable
        onPress={connect}
        disabled={busy}
        style={({ pressed }) => [styles.primary, { backgroundColor: p.accent }, (pressed || busy) && { opacity: 0.85 }]}
        accessibilityRole="button"
      >
        {busy ? <ActivityIndicator color="white" /> : <Text style={styles.primaryText}>Connecter Gmail</Text>}
      </Pressable>
      <Text style={[type.footnote, { color: p.ink3, textAlign: "center", marginTop: 12 }]}>
        Elio ne modifie rien dans ta boîte et n'envoie jamais un mail sans ton accord.
      </Text>
    </Card>
  );
}

/** Un colis : quand il arrive, son avancement, le suivi, et « Reçu » pour le ranger. */
function ParcelCard({ parcel, today, onReceived }: { parcel: Parcel; today: string; onReceived: (id: string) => void }) {
  const p = useTheme();
  const due = isDueToday(parcel, today);
  const step = parcelStep(parcel.status);
  const tint = due ? p.accent : parcel.status === "delivered" ? p.task : p.school;
  return (
    <Card style={[styles.parcel, due && { borderColor: p.accent, borderWidth: 1.5 }]}>
      <View style={styles.parcelTop}>
        <View style={[styles.parcelIcon, { backgroundColor: due ? p.accentSoft : parcel.status === "delivered" ? p.taskSoft : p.schoolSoft }]}>
          <Ionicons name={parcel.status === "delivered" ? "checkmark-done" : "cube"} size={20} color={tint} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[type.headline, { color: p.ink }]} numberOfLines={1}>
            {parcel.merchant ?? parcel.label}
          </Text>
          <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]} numberOfLines={1}>
            {parcelDetail(parcel)}
          </Text>
        </View>
        <View style={[styles.when, { backgroundColor: due ? p.accent : p.surface2 }]}>
          <Text style={[type.caption, { color: due ? "white" : p.ink }]}>{deliveryLabel(parcel, today)}</Text>
        </View>
      </View>

      <View style={styles.steps} accessibilityLabel={`Étape ${step} sur 4`}>
        {[1, 2, 3, 4].map((i) => (
          <View key={i} style={[styles.step, { backgroundColor: i <= step ? tint : p.surface2 }]} />
        ))}
      </View>

      <View style={styles.parcelActions}>
        {parcel.trackingNumber ? (
          <Pressable
            onPress={() => (parcel.trackingUrl ? Linking.openURL(parcel.trackingUrl) : undefined)}
            disabled={!parcel.trackingUrl}
            hitSlop={8}
            style={styles.tracking}
            accessibilityRole={parcel.trackingUrl ? "link" : undefined}
          >
            <Text style={[type.footnote, { color: p.ink3, fontVariant: ["tabular-nums"] }]} numberOfLines={1}>
              {formatTracking(parcel.trackingNumber)}
            </Text>
            {parcel.trackingUrl ? <Text style={[type.footnote, { color: p.accent, fontWeight: "600" }]}>Suivre</Text> : null}
          </Pressable>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <Pressable
          onPress={() => onReceived(parcel.id)}
          hitSlop={8}
          style={({ pressed }) => [styles.received, { backgroundColor: p.taskSoft }, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={`Marquer ${parcel.label} comme reçu`}
        >
          <Ionicons name="checkmark" size={14} color={p.task} />
          <Text style={[type.footnote, { color: p.task, fontWeight: "600" }]}>Reçu</Text>
        </Pressable>
      </View>
    </Card>
  );
}

/** Un mail important, résumé en une phrase. */
function MailRow({ mail, last }: { mail: MailItem; last: boolean }) {
  const p = useTheme();
  return (
    <View style={[styles.mailRow, !last && { borderBottomColor: p.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <Avatar name={mail.from} size={38} />
      <View style={{ flex: 1 }}>
        <View style={styles.mailHead}>
          <Text style={[type.subhead, { color: p.ink, flex: 1 }]} numberOfLines={1}>
            {mail.from}
          </Text>
          {mail.receivedAt ? <Text style={[type.footnote, { color: p.ink3 }]}>{relativeDate(mail.receivedAt)}</Text> : null}
        </View>
        <Text style={[type.callout, { color: p.ink, marginTop: 2 }]} numberOfLines={2}>
          {mail.summary ?? mail.subject}
        </Text>
        {mail.summary ? (
          <Text style={[type.footnote, { color: p.ink3, marginTop: 2 }]} numberOfLines={1}>
            {mail.subject}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Une réponse préparée : on la lit, la modifie, la jette, ou l'envoie après confirmation. */
function DraftCard({ draft, onChanged, onGone }: { draft: MailDraft; onChanged: (d: MailDraft) => void; onGone: (id: string) => void }) {
  const p = useTheme();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(draft.body);
  const [busy, setBusy] = useState<"save" | "send" | "discard" | null>(null);

  const save = async () => {
    if (!text.trim() || text === draft.body) return setEditing(false);
    setBusy("save");
    try {
      onChanged(await api.updateDraft(draft.id, { body: text }));
      setEditing(false);
    } catch (err) {
      Alert.alert("Réponse", errorText(err, "La modification n'a pas pu être enregistrée."));
    } finally {
      setBusy(null);
    }
  };

  const send = () => {
    const { title, message } = sendConfirm(draft);
    Alert.alert(title, message, [
      { text: "Annuler", style: "cancel" },
      {
        text: "Envoyer",
        onPress: async () => {
          setBusy("send");
          try {
            await api.sendDraft(draft.id);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            onGone(draft.id);
          } catch (err) {
            Alert.alert("Pas envoyé", errorText(err, "Gmail n'a pas pu envoyer ce mail. Réessaie dans un instant."));
            setBusy(null);
          }
        },
      },
    ]);
  };

  const discard = () =>
    Alert.alert("Jeter cette réponse ?", "Rien ne sera envoyé.", [
      { text: "Garder", style: "cancel" },
      {
        text: "Jeter",
        style: "destructive",
        onPress: async () => {
          setBusy("discard");
          try {
            await api.discardDraft(draft.id);
            onGone(draft.id);
          } catch (err) {
            Alert.alert("Réponse", errorText(err, "La réponse n'a pas pu être jetée."));
            setBusy(null);
          }
        },
      },
    ]);

  return (
    <Card style={styles.draft}>
      <View style={styles.draftHead}>
        <Avatar name={draft.toName} size={34} />
        <View style={{ flex: 1 }}>
          <Text style={[type.subhead, { color: p.ink }]} numberOfLines={1}>
            À {draft.toName}
          </Text>
          <Text style={[type.footnote, { color: p.ink2 }]} numberOfLines={1}>
            {draft.subject}
          </Text>
        </View>
      </View>
      {draft.original?.summary ? (
        <View style={[styles.context, { backgroundColor: p.surface2 }]}>
          <Ionicons name="return-down-forward" size={14} color={p.ink3} />
          <Text style={[type.footnote, { color: p.ink2, flex: 1 }]} numberOfLines={2}>
            {draft.original.summary}
          </Text>
        </View>
      ) : null}

      {editing ? (
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          autoFocus
          scrollEnabled={false}
          selectionColor={p.accent}
          style={[type.body, styles.editor, { color: p.ink, backgroundColor: p.surface2 }]}
          accessibilityLabel="Texte de la réponse"
        />
      ) : (
        <Pressable onPress={() => setEditing(true)} accessibilityRole="button" accessibilityHint="Modifier la réponse">
          <Text style={[type.callout, { color: p.ink, marginTop: 12 }]}>{draftPreview(draft.body, 280)}</Text>
        </Pressable>
      )}

      <View style={styles.draftActions}>
        {editing ? (
          <>
            <Pressable onPress={() => (setText(draft.body), setEditing(false))} hitSlop={8} style={styles.quiet} accessibilityRole="button">
              <Text style={[type.callout, { color: p.ink2 }]}>Annuler</Text>
            </Pressable>
            <Pressable
              onPress={save}
              disabled={!!busy}
              style={({ pressed }) => [styles.secondary, { backgroundColor: p.surface2 }, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
            >
              {busy === "save" ? <ActivityIndicator size="small" color={p.ink} /> : <Text style={[type.subhead, { color: p.ink }]}>Enregistrer</Text>}
            </Pressable>
          </>
        ) : (
          <>
            <Pressable onPress={discard} disabled={!!busy} hitSlop={8} style={styles.quiet} accessibilityRole="button">
              <Text style={[type.callout, { color: p.ink2 }]}>Jeter</Text>
            </Pressable>
            <Pressable onPress={() => setEditing(true)} disabled={!!busy} hitSlop={8} style={styles.quiet} accessibilityRole="button">
              <Text style={[type.callout, { color: p.ink2 }]}>Modifier</Text>
            </Pressable>
            <Pressable
              onPress={send}
              disabled={!!busy}
              style={({ pressed }) => [styles.send, { backgroundColor: p.accent }, (pressed || busy === "send") && { opacity: 0.85 }]}
              accessibilityRole="button"
              accessibilityLabel={`Envoyer la réponse à ${draft.toName}`}
            >
              {busy === "send" ? (
                <ActivityIndicator size="small" color="white" />
              ) : (
                <>
                  <Ionicons name="paper-plane" size={15} color="white" />
                  <Text style={styles.sendText}>Envoyer</Text>
                </>
              )}
            </Pressable>
          </>
        )}
      </View>
    </Card>
  );
}

export default function MailScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { profile, refresh: refreshProfile } = useProfile();
  const [data, setData] = useState<MailOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const today = localIsoDate();

  const load = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    try {
      setData(await api.mail());
      setError(null);
    } catch (err) {
      setError(errorText(err, "Impossible de charger ton courrier."));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onConnected = useCallback(() => {
    refreshProfile();
    load();
  }, [refreshProfile, load]);

  const received = async (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setData((d) => (d ? { ...d, parcels: d.parcels.filter((x) => x.id !== id) } : d));
    try {
      await api.parcelReceived(id);
    } catch (err) {
      Alert.alert("Colis", errorText(err, "Le colis n'a pas pu être rangé."));
      load();
    }
  };

  const draftChanged = (next: MailDraft) => setData((d) => (d ? { ...d, drafts: d.drafts.map((x) => (x.id === next.id ? next : x)) } : d));
  const draftGone = (id: string) => setData((d) => (d ? { ...d, drafts: d.drafts.filter((x) => x.id !== id) } : d));

  const connected = data?.connected ?? profile?.gmailConnected;
  const nothing = data?.connected && !data.parcels.length && !data.important.length && !data.drafts.length;

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={p.ink3} />}
    >
      <Header eyebrow={data?.email ?? undefined} title="Courrier" subtitle={data?.connected ? (data.summary ?? undefined) : undefined} />

      {error ? <ErrorBanner message={error} onRetry={() => load(true)} /> : null}

      {!data && !error ? <Skeleton variant="person" rows={3} /> : null}

      {data && !connected ? <ConnectGmail onDone={onConnected} /> : null}

      {data?.parcels.length ? (
        <>
          <SectionLabel>Colis à venir</SectionLabel>
          {data.parcels.map((parcel, i) => (
            <Rise key={parcel.id} index={i}>
              <ParcelCard parcel={parcel} today={today} onReceived={received} />
            </Rise>
          ))}
        </>
      ) : null}

      {data?.important.length ? (
        <>
          <SectionLabel>À voir</SectionLabel>
          <Card style={styles.mails}>
            {data.important.map((mail, i) => (
              <MailRow key={mail.id} mail={mail} last={i === data.important.length - 1} />
            ))}
          </Card>
        </>
      ) : null}

      {data?.drafts.length ? (
        <>
          <SectionLabel>Réponses à valider</SectionLabel>
          {data.drafts.map((draft, i) => (
            <Rise key={draft.id} index={i}>
              <DraftCard draft={draft} onChanged={draftChanged} onGone={draftGone} />
            </Rise>
          ))}
        </>
      ) : null}

      {nothing ? (
        <Card style={styles.calm}>
          <Ionicons name="leaf-outline" size={26} color={p.task} />
          <Text style={[type.headline, { color: p.ink, marginTop: 10 }]}>Tout est calme</Text>
          <Text style={[type.callout, { color: p.ink2, textAlign: "center", marginTop: 4 }]}>
            {data?.lastSyncAt
              ? `Dernier passage ${relativeDate(data.lastSyncAt)}. Elio te prévient dès qu'un colis ou un mail compte.`
              : "Elio lit ta boîte pour la première fois : reviens dans quelques minutes."}
          </Text>
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  connect: { alignItems: "stretch", paddingVertical: 28, paddingHorizontal: 22 },
  connectIcon: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 14 },
  points: { gap: 12, marginTop: 20, marginBottom: 22 },
  point: { flexDirection: "row", alignItems: "center", gap: 10 },
  primary: { borderRadius: 16, minHeight: 50, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "white", fontWeight: "600", fontSize: 17 },
  parcel: { marginBottom: 12 },
  parcelTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  parcelIcon: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  when: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
  steps: { flexDirection: "row", gap: 4, marginTop: 14 },
  step: { flex: 1, height: 4, borderRadius: 2 },
  parcelActions: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 },
  tracking: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  received: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99 },
  mails: { paddingVertical: 4, marginBottom: 24 },
  mailRow: { flexDirection: "row", gap: 12, paddingVertical: 12 },
  mailHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  draft: { marginBottom: 12 },
  draftHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  context: { flexDirection: "row", gap: 6, alignItems: "flex-start", borderRadius: 12, padding: 10, marginTop: 12 },
  editor: { marginTop: 12, borderRadius: 14, padding: 12, minHeight: 120, textAlignVertical: "top" },
  draftActions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6, marginTop: 14 },
  quiet: { paddingHorizontal: 10, paddingVertical: 8 },
  secondary: { borderRadius: 14, paddingHorizontal: 16, minHeight: 40, alignItems: "center", justifyContent: "center" },
  send: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 14, paddingHorizontal: 18, minHeight: 40, justifyContent: "center" },
  sendText: { color: "white", fontWeight: "600", fontSize: 15 },
  calm: { alignItems: "center", paddingVertical: 30, paddingHorizontal: 24, borderRadius: radius },
});
