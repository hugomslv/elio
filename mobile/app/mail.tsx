// Courrier (ELIO-18, maquette v2) : réponses à valider, colis à venir, mails importants résumés par Elio.
// Ouvert depuis Aujourd'hui ; colis et réponses apparaissent aussi dans la to-do.
// Rien ne part sans confirmation : « Envoyer » ouvre toujours une alerte de validation.

import * as Haptics from "expo-haptics";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "../components/Avatar";
import { Rise } from "../components/Rise";
import { Skeleton } from "../components/Skeleton";
import { Icon, type IconName } from "../components/Icon";
import { Button, Card, Chip, ErrorBanner, Header, IconButton, SectionLabel } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { localIsoDate } from "../lib/format";
import { useGoogleConnect } from "../lib/google";
import { deliveryLabel, draftPreview, formatTracking, isDueToday, parcelDetail, parcelStep, sendConfirm } from "../lib/mailFormat";
import { useProfile } from "../lib/profile";
import { relativeDate } from "../lib/relativeTime";
import type { MailDraft, MailItem, MailOverview, Parcel } from "../lib/types";
import { font, type, useTheme } from "../theme";

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

/** Invitation à connecter Gmail, avec ce qu'Elio en fera. */
function ConnectGmail({ onDone }: { onDone: () => void }) {
  const p = useTheme();
  const { connect, busy } = useGoogleConnect(onDone, { gmail: true });
  const points: [IconName, string][] = [
    ["box", "Tes colis repérés, avec un rappel le jour de la livraison"],
    ["cal", "Rendez-vous et infos utiles rangés dans ton agenda et tes notes"],
    ["send", "Des réponses préparées, envoyées seulement quand tu valides"],
  ];
  return (
    <Card style={styles.connect}>
      <View style={[styles.connectIcon, { borderColor: p.edge }]}>
        <Icon name="mail" size={26} color={p.accent} />
      </View>
      <Text style={[type.title, { color: p.ink, textAlign: "center" }]}>Elio s'occupe de tes mails</Text>
      <Text style={[type.callout, { color: p.ink2, textAlign: "center", marginTop: 6 }]}>
        Connecte Gmail : chaque quart d'heure, Elio lit les nouveaux mails et ne garde que l'essentiel.
      </Text>
      <View style={styles.points}>
        {points.map(([icon, text]) => (
          <View key={text} style={styles.point}>
            <Icon name={icon} size={18} color={p.accent} />
            <Text style={[type.footnote, { color: p.ink, flex: 1 }]}>{text}</Text>
          </View>
        ))}
      </View>
      <Button label="Connecter Gmail" onPress={connect} busy={busy} />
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
  const tint = due || parcel.status === "delivered" ? p.accent : p.neutral;
  return (
    <Card style={[styles.parcel, due && { borderColor: p.accentEdge }]}>
      <View style={styles.parcelTop}>
        <Icon name={parcel.status === "delivered" ? "check" : "box"} size={20} color={tint} />
        <View style={{ flex: 1 }}>
          <Text style={[type.headline, { color: p.ink }]} numberOfLines={1}>
            {parcel.merchant ?? parcel.label}
          </Text>
          <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]} numberOfLines={1}>
            {parcelDetail(parcel)}
          </Text>
        </View>
        <Chip label={deliveryLabel(parcel, today)} filled={due} color={due ? p.accent : undefined} />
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
            <Text style={[type.mono, { color: p.ink3, fontSize: 12 }]} numberOfLines={1}>
              {formatTracking(parcel.trackingNumber)}
            </Text>
            {parcel.trackingUrl ? <Text style={[type.footnote, { color: p.accent, fontFamily: font.semibold }]}>Suivre</Text> : null}
          </Pressable>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <Pressable
          onPress={() => onReceived(parcel.id)}
          hitSlop={8}
          style={({ pressed }) => [styles.received, { backgroundColor: p.accentSoft, borderColor: p.accentEdge }, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={`Marquer ${parcel.label} comme reçu`}
        >
          <Icon name="check" size={14} color={p.accent} strokeWidth={2.4} />
          <Text style={[type.footnote, { color: p.accent, fontFamily: font.semibold }]}>Reçu</Text>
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
          {mail.receivedAt ? <Text style={[type.mono, { color: p.ink3, fontSize: 11.5 }]}>{relativeDate(mail.receivedAt)}</Text> : null}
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
        <View style={styles.context}>
          <Icon name="shift" size={14} color={p.ink3} />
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
          keyboardAppearance="dark"
          style={[type.body, styles.editor, { color: p.ink, backgroundColor: p.accentSoft, borderColor: p.accentEdge }]}
          accessibilityLabel="Texte de la réponse"
        />
      ) : (
        <Pressable
          onPress={() => setEditing(true)}
          style={[styles.prepared, { backgroundColor: p.accentSoft, borderColor: p.accentEdge }]}
          accessibilityRole="button"
          accessibilityHint="Modifier la réponse"
        >
          <Text style={[type.eyebrow, { color: p.accent, fontSize: 10.5, marginBottom: 8 }]}>Réponse préparée</Text>
          <Text style={[type.callout, { color: p.ink }]}>{draftPreview(draft.body, 280)}</Text>
        </Pressable>
      )}

      <View style={styles.draftActions}>
        {editing ? (
          <>
            <Button label="Enregistrer" onPress={save} busy={busy === "save"} disabled={!!busy && busy !== "save"} small />
            <Button label="Annuler" kind="ghost" small onPress={() => (setText(draft.body), setEditing(false))} />
          </>
        ) : (
          <>
            <Button
              label="Envoyer"
              icon="send"
              onPress={send}
              busy={busy === "send"}
              disabled={!!busy && busy !== "send"}
              small
              accessibilityLabel={`Envoyer la réponse à ${draft.toName}`}
            />
            <Button label="Modifier" kind="glass" small onPress={() => setEditing(true)} disabled={!!busy} />
            <View style={{ flex: 1 }} />
            <Button label="Jeter" kind="ghost" small onPress={discard} disabled={!!busy} />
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
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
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
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={p.ink3} />}
    >
      <Header
        left={<IconButton icon="back" label="Retour" onPress={back} />}
        eyebrow={data?.email ?? undefined}
        title="Courrier"
        size={26}
        subtitle={data?.connected ? (data.summary ?? undefined) : undefined}
      />

      {error ? <ErrorBanner message={error} onRetry={() => load(true)} /> : null}

      {!data && !error ? <Skeleton variant="person" rows={3} /> : null}

      {data && !connected ? <ConnectGmail onDone={onConnected} /> : null}

      {data?.drafts.length ? (
        <>
          <SectionLabel>À valider</SectionLabel>
          {data.drafts.map((draft, i) => (
            <Rise key={draft.id} index={i}>
              <DraftCard draft={draft} onChanged={draftChanged} onGone={draftGone} />
            </Rise>
          ))}
        </>
      ) : null}

      {data?.parcels.length ? (
        <>
          <SectionLabel>Colis</SectionLabel>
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

      {nothing ? (
        <Card style={styles.calm}>
          <Icon name="check" size={26} color={p.accent} />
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
  connectIcon: { width: 56, height: 56, borderRadius: 28, borderWidth: 1, alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 14 },
  points: { gap: 12, marginTop: 20, marginBottom: 22 },
  point: { flexDirection: "row", alignItems: "center", gap: 10 },
  parcel: { marginBottom: 12 },
  parcelTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  steps: { flexDirection: "row", gap: 4, marginTop: 14 },
  step: { flex: 1, height: 4, borderRadius: 2 },
  parcelActions: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 },
  tracking: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  received: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, minHeight: 32, borderRadius: 16, borderWidth: 1 },
  mails: { paddingVertical: 4, marginBottom: 24 },
  mailRow: { flexDirection: "row", gap: 12, paddingVertical: 12 },
  mailHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  draft: { marginBottom: 12 },
  draftHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  context: { flexDirection: "row", gap: 6, alignItems: "flex-start", marginTop: 12 },
  prepared: { borderRadius: 14, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 14, marginTop: 12 },
  editor: { marginTop: 12, borderRadius: 14, borderWidth: 1, padding: 12, minHeight: 120, textAlignVertical: "top" },
  draftActions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 },
  calm: { alignItems: "center", paddingVertical: 30, paddingHorizontal: 24 },
});
