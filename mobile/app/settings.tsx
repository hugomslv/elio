// Réglages (planche Settings v2) : la carte du compte, ta journée, les agendas connectés,
// les notifications, puis le courrier, Telegram, le compte, l'IA et la confidentialité, la déconnexion et la suppression du compte.

import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, LayoutAnimation, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "../components/Avatar";
import { BriefSection } from "../components/BriefSection";
import { CalendarsSection } from "../components/CalendarsSection";
import { DangerZone } from "../components/DangerZone";
import { ElioMark } from "../components/ElioMark";
import { Icon } from "../components/Icon";
import { IphoneSection } from "../components/IphoneSection";
import { NotificationsSection } from "../components/NotificationsSection";
import { RegionFields } from "../components/RegionFields";
import { MoveModePicker, RhythmFields } from "../components/RhythmFields";
import { RowAction, RowValue, SettingRow, SettingRows, StatusChip } from "../components/SettingRow";
import { TelegramSection } from "../components/TelegramSection";
import { Button, Card, Divider, ErrorBanner, Header, IconButton, SectionLabel } from "../components/ui";
import { useAiConsent } from "../lib/aiConsent";
import { openHelp, openPrivacy } from "../lib/sitePages";
import { ApiError } from "../lib/api";
import { guessRegion, regionLabel } from "../lib/dates";
import { useGmailAvailable, useGoogleConnect } from "../lib/google";
import { signOutAndForgetDevice } from "../lib/pushDevice";
import { cleanFirstName, nearestSlot, rhythmIssue, timeSlots, type ProfileChanges } from "../lib/onboarding";
import { useProfile } from "../lib/profile";
import { useSession } from "../lib/session";
import type { MoveMode, Region, Rhythm, Settings } from "../lib/types";
import { font, type, useTheme } from "../theme";

const SLOTS = timeSlots();

/** Carte du haut : prénom et adresse du compte. */
function AccountCard() {
  const p = useTheme();
  const { profile } = useProfile();
  const { session } = useSession();
  const name = profile?.firstName || "Ton compte";
  return (
    <Card style={styles.account}>
      <Avatar name={profile?.firstName || "?"} size={48} highlight />
      <View style={styles.accountText}>
        <Text style={[type.headline, { color: p.ink }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[type.footnote, { color: p.ink3 }]} numberOfLines={1}>
          {profile?.email ?? session?.user.email ?? ""}
        </Text>
      </View>
    </Card>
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
      <Icon name="user" size={19} color={p.ink2} />
      <Text style={[styles.rowLabel, { color: p.ink }]}>Prénom</Text>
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
        keyboardAppearance="dark"
        editable={!!profile && !busy}
        style={[type.callout, styles.nameInput, { color: p.ink2 }]}
        accessibilityLabel="Prénom"
      />
      {busy ? <ActivityIndicator size="small" color={p.ink3} /> : null}
    </View>
  );
}

/**
 * « Ta journée » : une ligne « Réveil et coucher 07:30 → 23:00 » comme sur la planche ; la toucher déplie
 * le rythme (réveil, coucher, to-do du matin) et le mode de déplacement. Chaque changement valide est
 * enregistré après un court délai.
 */
function RhythmSection({ settings }: { settings: Settings }) {
  const p = useTheme();
  const { save } = useProfile();
  const [rhythm, setRhythm] = useState<Rhythm>({
    dayStart: nearestSlot(settings.dayStart, SLOTS),
    dayEnd: nearestSlot(settings.dayEnd, SLOTS),
    morningTime: nearestSlot(settings.morningTime, SLOTS),
  });
  const [moveMode, setMoveMode] = useState<MoveMode>(settings.moveMode);
  const [open, setOpen] = useState(false);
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

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((o) => !o);
  };

  return (
    <>
      <SectionLabel>Ta journée</SectionLabel>
      <Card style={[styles.group, issue ? styles.groupTight : null]}>
        <SettingRow
          icon="clock"
          label="Réveil et coucher"
          right={
            <View style={styles.dayValue}>
              <RowValue value={`${rhythm.dayStart} → ${rhythm.dayEnd}`} />
              <Icon name={open ? "up" : "down"} size={16} color={p.ink3} />
            </View>
          }
          onPress={toggle}
          accessibilityLabel={`Réveil ${rhythm.dayStart}, coucher ${rhythm.dayEnd}. ${open ? "Replier" : "Modifier"}`}
        />
        {open ? (
          <>
            <Divider />
            <RhythmFields value={rhythm} onChange={changeRhythm} />
          </>
        ) : null}
      </Card>
      {issue ? <Text style={[type.footnote, styles.issue, { color: p.danger }]}>{issue}</Text> : null}

      {open ? (
        <>
          <SectionLabel>Quand un imprévu décale une tâche</SectionLabel>
          <View style={styles.moveMode}>
            <MoveModePicker value={moveMode} onChange={changeMoveMode} />
          </View>
        </>
      ) : null}
    </>
  );
}

/** « Où tu habites » : déplie le pays, le canton et les études ; chaque choix est enregistré tout de suite. */
function RegionSection({ saved, timezone }: { saved: Region | undefined; timezone: string }) {
  const p = useTheme();
  const { save } = useProfile();
  const [open, setOpen] = useState(false);
  const [region, setRegion] = useState(saved);

  const change = async (next: Region) => {
    const before = region;
    setRegion(next);
    try {
      await save({ region: next });
    } catch (err) {
      setRegion(before);
      Alert.alert("Où tu habites", err instanceof ApiError ? err.message : "Ta réponse n'a pas pu être enregistrée. Réessaie.");
    }
  };

  const label = regionLabel(region);
  return (
    <>
      <SectionLabel>Fêtes et vacances</SectionLabel>
      <Card style={[styles.group, styles.groupTight]}>
        <SettingRow
          icon="cal"
          label="Où tu habites"
          right={label ? <RowValue value={label} /> : <RowAction label="Choisir" />}
          onPress={() => setOpen((o) => !o)}
        />
        {open ? (
          <View style={styles.region}>
            <RegionFields value={region ?? guessRegion(timezone)} onChange={change} />
          </View>
        ) : null}
      </Card>
      <Text style={[type.footnote, styles.note, { color: p.ink3 }]}>Elio connaît les fêtes, les jours fériés et les vacances de ta région.</Text>
    </>
  );
}

/** Gmail (ELIO-18) : connecter, ou couper la lecture des mails sans toucher à l'agenda. */
function GmailSection() {
  const p = useTheme();
  const { profile, refresh, disconnectGmail } = useProfile();
  const gmail = useGoogleConnect(refresh, { gmail: true });
  const [cutting, setCutting] = useState(false);
  const connected = profile?.gmailConnected;
  const gmailOk = useGmailAvailable();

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

  // Gmail pas en service, ou serveur sans les clés Google : on n'en parle pas.
  if (!connected && !gmailOk) return null;

  return (
    <>
      <SectionLabel>Courrier</SectionLabel>
      <Card style={[styles.group, styles.groupTight]}>
        {connected ? (
          <SettingRow
            icon="mail"
            label="Gmail"
            right={<StatusChip />}
            onPress={cut}
            busy={cutting}
            accessibilityLabel="Gmail connecté. Toucher pour couper Gmail"
          />
        ) : (
          <SettingRow
            icon="mail"
            label="Gmail"
            right={profile ? <RowAction label="Connecter" /> : null}
            onPress={profile ? gmail.connect : undefined}
            busy={gmail.busy}
          />
        )}
      </Card>
      <Text style={[type.footnote, styles.note, { color: p.ink3 }]}>
        {connected
          ? "Touche Gmail pour couper la lecture des mails. Pour retirer aussi l'accord chez Google : myaccount.google.com, Sécurité, Applications tierces."
          : "Elio lit tes mails pour repérer colis, rendez-vous et réponses à faire. Rien n'est envoyé sans ton accord."}
      </Text>
    </>
  );
}

/** Page de confidentialité, et retrait de l'accord donné pour l'IA (règles 5.1.1 et 5.1.2 d'Apple). */
function PrivacySection() {
  const p = useTheme();
  const { withdraw } = useAiConsent();
  const gmailOk = useGmailAvailable();
  const [busy, setBusy] = useState(false);

  const ask = () =>
    Alert.alert(
      "Retirer ton accord ?",
      `Elio n'enverra plus rien à l'IA. ${gmailOk ? "Gmail et Telegram seront coupés s'ils sont reliés" : "Telegram sera coupé s'il est relié"}, et l'app te redemandera ton accord avant de s'ouvrir. Tes données restent sur ton compte.`,
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Retirer",
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            try {
              await withdraw();
            } catch (err) {
              setBusy(false);
              Alert.alert("Accord pour l'IA", err instanceof ApiError ? err.message : "Le retrait n'a pas abouti. Réessaie.");
            }
          },
        },
      ],
    );

  return (
    <>
      <SectionLabel>IA et confidentialité</SectionLabel>
      <Card style={styles.group}>
        <SettingRows>
          <SettingRow icon="lock" label="Confidentialité" right={<Icon name="chev" size={18} color={p.ink3} />} onPress={openPrivacy} />
          <SettingRow icon="mail" label="Aide et contact" right={<Icon name="chev" size={18} color={p.ink3} />} onPress={openHelp} />
          <SettingRow icon="spark" label="Retirer mon accord pour l'IA" labelColor={p.danger} onPress={ask} busy={busy} />
        </SettingRows>
      </Card>
    </>
  );
}

export default function SettingsScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const { profile, error, refresh, replayOnboarding } = useProfile();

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

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <Header
        left={<IconButton icon="back" label="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
        title="Réglages"
        size={26}
      />

      {error && !profile ? <ErrorBanner message={error} onRetry={refresh} /> : null}

      <AccountCard />

      {profile ? <RhythmSection settings={profile.settings} /> : null}

      {profile ? <RegionSection saved={profile.settings.region} timezone={profile.timezone} /> : null}

      <IphoneSection />

      <CalendarsSection />

      <NotificationsSection morningTime={profile ? nearestSlot(profile.settings.morningTime, SLOTS) : null} />

      <BriefSection />

      <SectionLabel>WhatsApp</SectionLabel>
      <Card style={styles.group}>
        <SettingRow icon="send" label="Messages à envoyer" right={<Icon name="chev" size={18} color={p.ink3} />} onPress={() => router.push("/messages")} />
      </Card>

      {profile ? <GmailSection /> : null}

      <TelegramSection />

      <SectionLabel>Compte</SectionLabel>
      <Card style={styles.group}>
        <SettingRows>
          {/* Remonté quand le profil arrive, pour partir du prénom enregistré. */}
          <NameRow key={profile ? "loaded" : "loading"} />
          <SettingRow icon="mail" label="E-mail" right={<RowValue value={profile?.email ?? session?.user.email ?? "—"} />} />
          <SettingRow icon="spark" tint={p.accent} label="Revoir l'introduction" right={<Icon name="chev" size={18} color={p.ink3} />} onPress={replayOnboarding} />
        </SettingRows>
      </Card>

      <PrivacySection />

      <Button label="Se déconnecter" kind="danger" icon="logout" onPress={signOut} style={styles.signOut} />

      {profile ? <DangerZone /> : null}

      <View style={styles.footer}>
        <ElioMark size={34} />
        <Text style={[type.footnote, { color: p.ink2, marginTop: 10, fontFamily: font.semibold }]}>
          Elio {Constants.expoConfig?.version ?? ""}
        </Text>
        <Text style={[type.footnote, { color: p.ink3 }]}>Ton assistant de la vie de tous les jours</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  account: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 24 },
  accountText: { flex: 1, gap: 3 },
  group: { paddingVertical: 0, paddingHorizontal: 16, marginBottom: 24 },
  region: { paddingTop: 8, paddingBottom: 16 },
  groupTight: { marginBottom: 10 },
  issue: { marginLeft: 4, marginBottom: 24 },
  note: { marginHorizontal: 2, marginBottom: 24 },
  moveMode: { marginBottom: 24 },
  dayValue: { flexDirection: "row", alignItems: "center", gap: 8 },
  nameInput: { flex: 1, textAlign: "right", paddingVertical: 8 },
  signOut: { marginTop: 4, marginBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 8 },
  rowLabel: { fontFamily: font.medium, fontSize: 15 },
  footer: { alignItems: "center", marginTop: 16 },
});
