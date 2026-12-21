// Réglages : le compte, le rythme, l'agenda (Google, HyperPlanning), Telegram, l'introduction et la déconnexion.

import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CalendarsSection } from "../../components/CalendarsSection";
import { ElioMark } from "../../components/ElioMark";
import { IcalField } from "../../components/IcalField";
import { MoveModePicker, RhythmFields } from "../../components/RhythmFields";
import { TelegramSection } from "../../components/TelegramSection";
import { Card, ErrorBanner, Header, SectionLabel } from "../../components/ui";
import { ApiError } from "../../lib/api";
import { useGoogleConnect } from "../../lib/google";
import { signOutAndForgetDevice } from "../../lib/pushDevice";
import { cleanFirstName, nearestSlot, rhythmIssue, timeSlots, type ProfileChanges } from "../../lib/onboarding";
import { useProfile } from "../../lib/profile";
import { useSession } from "../../lib/session";
import { useToday } from "../../lib/today";
import type { MoveMode, Rhythm, Settings } from "../../lib/types";
import { type, useTheme } from "../../theme";

const SLOTS = timeSlots();

function Row({
  icon,
  label,
  value,
  tint,
  onPress,
  destructive,
  busy,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  value?: string;
  tint: string;
  onPress?: () => void;
  destructive?: boolean;
  busy?: boolean;
}) {
  const p = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress || busy}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
      accessibilityRole={onPress ? "button" : undefined}
    >
      <View style={[styles.rowIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={16} color="white" />
      </View>
      <Text style={[type.body, { color: destructive ? p.accent : p.ink, flex: 1 }]}>{label}</Text>
      {busy ? <ActivityIndicator size="small" color={p.ink3} /> : null}
      {value ? (
        <Text style={[type.callout, { color: p.ink2, flexShrink: 1 }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {onPress && !destructive ? <Ionicons name="chevron-forward" size={16} color={p.ink3} /> : null}
    </Pressable>
  );
}

/** Prénom modifiable sur place : enregistré à la validation ou quand on quitte le champ. */
function NameRow() {
  const p = useTheme();
  const { profile, save } = useProfile();
  const [name, setName] = useState(profile?.firstName ?? "");
  const [busy, setBusy] = useState(false);

  const commit = async () => {
    const clean = cleanFirstName(name);
    if ("error" in clean) {
      setName(profile?.firstName ?? "");
      if (name.trim()) Alert.alert("Prénom", clean.error);
      return;
    }
    if (clean.value === profile?.firstName) return setName(clean.value);
    setBusy(true);
    try {
      await save({ firstName: clean.value });
      setName(clean.value);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      setName(profile?.firstName ?? "");
      Alert.alert("Prénom", err instanceof ApiError ? err.message : "Ton prénom n'a pas pu être enregistré.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.row}>
      <View style={[styles.rowIcon, { backgroundColor: p.accent }]}>
        <Ionicons name="person" size={16} color="white" />
      </View>
      <Text style={[type.body, { color: p.ink }]}>Prénom</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        onEndEditing={commit}
        placeholder="Ton prénom"
        placeholderTextColor={p.ink3}
        autoCapitalize="words"
        textContentType="givenName"
        returnKeyType="done"
        maxLength={50}
        selectionColor={p.accent}
        editable={!!profile && !busy}
        style={[type.body, styles.nameInput, { color: p.ink2 }]}
        accessibilityLabel="Prénom"
      />
      {busy ? <ActivityIndicator size="small" color={p.ink3} /> : null}
    </View>
  );
}

/** Rythme et mode de déplacement : chaque changement valide est enregistré après un court délai. */
function RhythmSection({ settings }: { settings: Settings }) {
  const p = useTheme();
  const { save } = useProfile();
  const [rhythm, setRhythm] = useState<Rhythm>({
    dayStart: nearestSlot(settings.dayStart, SLOTS),
    dayEnd: nearestSlot(settings.dayEnd, SLOTS),
    morningTime: nearestSlot(settings.morningTime, SLOTS),
  });
  const [moveMode, setMoveMode] = useState<MoveMode>(settings.moveMode);
  // Rythme en attente d'envoi : on attend que l'utilisateur ait fini de taper sur + / −.
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; rhythm: Rhythm } | null>(null);
  const issue = rhythmIssue(rhythm);

  const persist = useCallback(
    async (changes: ProfileChanges) => {
      try {
        await save(changes);
      } catch (err) {
        Alert.alert("Réglages", err instanceof ApiError ? err.message : "Le réglage n'a pas pu être enregistré.");
      }
    },
    [save],
  );

  // Section démontée avant la fin du délai (intro relancée) : on envoie quand même, sans alerte
  // sur un écran qui n'est plus là.
  useEffect(
    () => () => {
      if (!pending.current) return;
      clearTimeout(pending.current.timer);
      save({ rhythm: pending.current.rhythm }).catch(() => undefined);
    },
    [save],
  );

  const changeRhythm = (next: Rhythm) => {
    setRhythm(next);
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    if (rhythmIssue(next)) return;
    const timer = setTimeout(() => {
      pending.current = null;
      persist({ rhythm: next });
    }, 700);
    pending.current = { timer, rhythm: next };
  };

  const changeMoveMode = (next: MoveMode) => {
    setMoveMode(next);
    persist({ moveMode: next });
  };

  return (
    <>
      <SectionLabel>Ton rythme</SectionLabel>
      <Card style={[styles.group, issue ? styles.groupTight : null]}>
        <RhythmFields value={rhythm} onChange={changeRhythm} />
      </Card>
      {issue ? <Text style={[type.footnote, styles.issue, { color: p.accent }]}>{issue}</Text> : null}

      <SectionLabel>Quand un imprévu décale une tâche</SectionLabel>
      <View style={styles.moveMode}>
        <MoveModePicker value={moveMode} onChange={changeMoveMode} />
      </View>
    </>
  );
}

/** Lien iCal de l'école : remplacer ou retirer. Le serveur vérifie le lien avant de l'enregistrer. */
function HyperPlanningSection() {
  const p = useTheme();
  const { profile, save } = useProfile();
  const { refresh } = useToday();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connected = profile?.hyperplanningConnected;

  const submit = async () => {
    if (!url.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await save({ hyperplanningUrl: url });
      setUrl("");
      refresh();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Le lien n'a pas pu être enregistré. Réessaie.");
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert("Retirer le lien HyperPlanning ?", "Elio ne verra plus tes cours.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Retirer",
        style: "destructive",
        onPress: () =>
          save({ hyperplanningUrl: "" })
            .then(() => refresh())
            .catch((err) => Alert.alert("HyperPlanning", err instanceof ApiError ? err.message : "Le lien n'a pas pu être retiré.")),
      },
    ]);

  return (
    <Card style={[styles.group, styles.hp]}>
      <View style={styles.hpHead}>
        <View style={[styles.rowIcon, { backgroundColor: p.school }]}>
          <Ionicons name="school" size={16} color="white" />
        </View>
        <Text style={[type.body, { color: p.ink, flex: 1 }]}>Cours (HyperPlanning)</Text>
        <Text style={[type.callout, { color: connected ? p.task : p.ink3 }]}>{connected ? "Connecté" : "Aucun lien"}</Text>
      </View>
      <IcalField
        value={url}
        onChangeText={(v) => {
          setUrl(v);
          setError(null);
        }}
        onSubmit={submit}
        placeholder={connected ? "Coller un nouveau lien" : "Lien iCal de ton école"}
      />
      {error ? <Text style={[type.footnote, styles.hpError, { color: p.accent }]}>{error}</Text> : null}
      {url.trim() ? (
        <Pressable
          onPress={submit}
          disabled={busy}
          style={({ pressed }) => [styles.hpSave, { backgroundColor: p.school }, (pressed || busy) && { opacity: 0.8 }]}
          accessibilityRole="button"
        >
          {busy ? <ActivityIndicator color="white" size="small" /> : <Text style={styles.hpSaveText}>Enregistrer le lien</Text>}
        </Pressable>
      ) : null}
      {connected && !url.trim() ? (
        <Pressable onPress={remove} hitSlop={8} style={styles.hpRemove} accessibilityRole="button">
          <Text style={[type.callout, { color: p.accent }]}>Retirer le lien</Text>
        </Pressable>
      ) : null}
    </Card>
  );
}

/** Gmail (ELIO-18) : connecter, ou couper la lecture des mails sans toucher à l'agenda. */
function GmailSection() {
  const p = useTheme();
  const { profile, refresh, disconnectGmail } = useProfile();
  const gmail = useGoogleConnect(refresh, { gmail: true });
  const [cutting, setCutting] = useState(false);
  const connected = profile?.gmailConnected;

  const cut = () =>
    Alert.alert(
      "Couper Gmail ?",
      "Elio arrête de lire tes mails et oublie les résumés, colis et réponses préparées. Ton agenda reste connecté.",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Couper",
          style: "destructive",
          onPress: async () => {
            setCutting(true);
            try {
              await disconnectGmail();
            } catch (err) {
              Alert.alert("Gmail", err instanceof ApiError ? err.message : "Gmail n'a pas pu être coupé. Réessaie.");
            } finally {
              setCutting(false);
            }
          },
        },
      ],
    );

  return (
    <>
      <SectionLabel>Courrier</SectionLabel>
      <Card style={[styles.group, styles.groupTight]}>
        {connected ? (
          <>
            <Row icon="mail" label="Gmail" value="Connecté" tint={p.accent} />
            <View style={[styles.separator, { backgroundColor: p.line }]} />
            <Row icon="close-circle-outline" label="Couper Gmail" tint={p.ink3} onPress={cut} destructive busy={cutting} />
          </>
        ) : (
          <Row
            icon="mail"
            label="Gmail"
            value={profile ? "Connecter" : undefined}
            tint={p.accent}
            onPress={profile ? gmail.connect : undefined}
            busy={gmail.busy}
          />
        )}
      </Card>
      <Text style={[type.footnote, styles.note, { color: p.ink3 }]}>
        {connected
          ? "Pour retirer aussi l'accord chez Google, va sur myaccount.google.com, Sécurité, Applications tierces."
          : "Elio lit tes mails pour repérer colis, rendez-vous et réponses à faire. Rien n'est envoyé sans ton accord."}
      </Text>
    </>
  );
}

export default function SettingsScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const { refresh: refreshToday } = useToday();
  const { profile, error, refresh, disconnectGoogle, replayOnboarding } = useProfile();
  const onGoogleDone = useCallback(() => {
    refresh();
    refreshToday();
  }, [refresh, refreshToday]);
  const google = useGoogleConnect(onGoogleDone);
  const [disconnecting, setDisconnecting] = useState(false);

  // Google a pu être connecté depuis Aujourd'hui, ou ailleurs : on relit le profil à chaque visite.
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const signOut = () =>
    Alert.alert("Se déconnecter ?", "Tu pourras te reconnecter avec ton e-mail.", [
      { text: "Annuler", style: "cancel" },
      { text: "Se déconnecter", style: "destructive", onPress: () => void signOutAndForgetDevice() },
    ]);

  const unlinkGoogle = () =>
    Alert.alert(
      "Déconnecter Google ?",
      profile?.gmailConnected
        ? "Elio ne verra plus ton agenda ni tes mails, et oubliera ce qu'il avait tiré de tes mails."
        : "Elio ne verra plus tes rendez-vous et n'y ajoutera plus rien.",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Déconnecter",
          style: "destructive",
          onPress: async () => {
            setDisconnecting(true);
            try {
              await disconnectGoogle();
              refreshToday();
            } catch (err) {
              Alert.alert("Google Agenda", err instanceof ApiError ? err.message : "La déconnexion n'a pas abouti. Réessaie.");
            } finally {
              setDisconnecting(false);
            }
          },
        },
      ],
    );

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <Header title="Réglages" />

      {error && !profile ? <ErrorBanner message={error} onRetry={refresh} /> : null}

      <SectionLabel>Compte</SectionLabel>
      <Card style={styles.group}>
        {/* Remonté quand le profil arrive, pour partir du prénom enregistré. */}
        <NameRow key={profile ? "loaded" : "loading"} />
        <View style={[styles.separator, { backgroundColor: p.line }]} />
        <Row icon="mail" label="E-mail" value={profile?.email ?? session?.user.email ?? "—"} tint={p.ink2} />
      </Card>

      {profile ? <RhythmSection settings={profile.settings} /> : null}

      <SectionLabel>Agenda</SectionLabel>
      <Card style={styles.group}>
        {profile?.googleConnected ? (
          <>
            <Row icon="calendar" label="Google Agenda" value="Connecté" tint={p.school} />
            <View style={[styles.separator, { backgroundColor: p.line }]} />
            <Row icon="unlink" label="Déconnecter Google" tint={p.ink3} onPress={unlinkGoogle} destructive busy={disconnecting} />
          </>
        ) : (
          <Row
            icon="calendar"
            label="Google Agenda"
            value={profile ? "Connecter" : undefined}
            tint={p.school}
            onPress={profile ? google.connect : undefined}
            busy={google.busy}
          />
        )}
      </Card>
      <CalendarsSection />
      {profile ? <HyperPlanningSection /> : null}

      {profile ? <GmailSection /> : null}

      <SectionLabel>Messages</SectionLabel>
      <TelegramSection />

      <SectionLabel>Elio</SectionLabel>
      <Card style={styles.group}>
        <Row icon="sparkles" label="Revoir l'introduction" tint={p.accent} onPress={replayOnboarding} />
      </Card>

      <Card style={[styles.group, styles.signOut]}>
        <Row icon="log-out-outline" label="Se déconnecter" tint={p.accent} onPress={signOut} destructive />
      </Card>

      <View style={styles.footer}>
        <ElioMark size={34} flat />
        <Text style={[type.footnote, { color: p.ink2, marginTop: 10, fontWeight: "600" }]}>
          Elio {Constants.expoConfig?.version ?? ""}
        </Text>
        <Text style={[type.footnote, { color: p.ink3 }]}>Ton assistant de la vie de tous les jours</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  group: { paddingVertical: 4, paddingHorizontal: 14, marginBottom: 24 },
  groupTight: { marginBottom: 8 },
  issue: { marginLeft: 4, marginBottom: 24 },
  note: { marginHorizontal: 4, marginBottom: 24 },
  moveMode: { marginBottom: 24 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 42 },
  nameInput: { flex: 1, textAlign: "right", paddingVertical: 8 },
  hp: { paddingVertical: 14, marginTop: -12 },
  hpHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  hpError: { marginTop: 10 },
  hpSave: { marginTop: 12, borderRadius: 14, minHeight: 46, alignItems: "center", justifyContent: "center" },
  hpSaveText: { color: "white", fontWeight: "600", fontSize: 16 },
  hpRemove: { marginTop: 12, alignSelf: "flex-start" },
  signOut: { marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, minHeight: 48 },
  rowIcon: { width: 30, height: 30, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  footer: { alignItems: "center", marginTop: 16 },
});
