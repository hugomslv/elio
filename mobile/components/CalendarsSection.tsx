// Réglages > Agendas connectés (planche Settings v2) : une seule carte avec Google, Apple (iCloud), Outlook
// et les liens iCal en lecture seule (école, Moodle, sport…, ELIO-52). Chaque ligne affiche « Connecté » ou « Connecter » ;
// toucher une ligne reliée propose de la délier. Le formulaire iCloud et celui d'un lien iCal s'ouvrent sous leur ligne.
// Sous les lignes : le choix de l'agenda principal (celui qui reçoit ce qu'Elio crée) dès que deux sont reliés.

import { useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { api, ApiError } from "../lib/api";
import {
  accountOf,
  APP_PASSWORD_STEPS,
  CALENDAR_LABELS,
  CALENDAR_RETURN_URL,
  calendarOutcome,
  calendarOutcomeMessage,
  connectedCalendars,
  icloudIssue,
  isOutlookStartLink,
  normalizeAppPassword,
  googleAvailable,
  icalIssue,
  ICAL_LABEL_MAX,
  isSchoolLabel,
} from "../lib/calendars";
import { API_URL } from "../lib/env";
import { useGoogleConnect } from "../lib/google";
import { useIphone } from "../lib/iphone";
import { cleanIcalUrl } from "../lib/onboarding";
import { useProfile } from "../lib/profile";
import { useToday } from "../lib/today";
import type { CalendarProvider, CalendarsStatus, IcalFeed, IcalFeeds } from "../lib/types";
import { type, useTheme } from "../theme";
import { IcalField } from "./IcalField";
import { RowAction, SettingRow, SettingRows, StatusChip } from "./SettingRow";
import { Button, Card, Divider, SectionLabel } from "./ui";

type Busy = "google" | "icloud" | "outlook" | "primary" | "ical" | null;

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

export function CalendarsSection() {
  const p = useTheme();
  const { profile, refresh: refreshProfile, disconnectGoogle } = useProfile();
  const { refresh: refreshToday } = useToday();
  const [status, setStatus] = useState<CalendarsStatus | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [form, setForm] = useState<{ appleId: string; appPassword: string } | null>(null);
  const [hpOpen, setHpOpen] = useState(false);
  // Liens iCal (ELIO-52) ; null : serveur sans ELIO-52, on garde la ligne HyperPlanning d'avant.
  const [feeds, setFeeds] = useState<IcalFeeds | null>(null);
  const [icalForm, setIcalForm] = useState<{ label: string; url: string } | null>(null);

  const load = useCallback(() => {
    api
      .calendars()
      .then(setStatus)
      .catch(() => undefined); // serveur sans ELIO-26 : seules Google et HyperPlanning s'affichent
    api
      .icalFeeds()
      .then(setFeeds)
      .catch(() => undefined);
  }, []);
  useFocusEffect(load);
  // L'agenda de l'iPhone se relie juste au-dessus (IphoneSection) : le choix de l'agenda principal suit.
  const iphoneLinked = useIphone().prefs.calendar;
  useEffect(load, [load, iphoneLinked]);

  const onGoogleDone = useCallback(() => {
    refreshProfile();
    refreshToday();
    load();
  }, [refreshProfile, refreshToday, load]);
  const google = useGoogleConnect(onGoogleDone);

  const run = async (what: Exclude<Busy, null>, title: string, job: () => Promise<CalendarsStatus | void>) => {
    setBusy(what);
    try {
      const next = await job();
      if (next) setStatus(next);
    } catch (err) {
      Alert.alert(title, errorText(err, "Ça n'a pas marché. Réessaie."));
    } finally {
      setBusy(null);
    }
  };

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
          onPress: () =>
            run("google", "Google Agenda", async () => {
              await disconnectGoogle();
              refreshToday();
              load();
            }),
        },
      ],
    );

  const linkIcloud = () => {
    if (!form) return;
    const issue = icloudIssue(form.appleId, form.appPassword);
    if (issue) return Alert.alert("iCloud", issue);
    return run("icloud", "iCloud", async () => {
      const next = await api.linkIcloud(form.appleId.trim(), normalizeAppPassword(form.appPassword));
      setForm(null);
      return next;
    });
  };

  const linkOutlook = () =>
    run("outlook", "Outlook", async () => {
      const { url } = await api.outlookLink();
      if (!isOutlookStartLink(url, API_URL)) throw new Error("lien inattendu");
      const message = calendarOutcomeMessage(calendarOutcome(await WebBrowser.openAuthSessionAsync(url, CALENDAR_RETURN_URL)));
      if (message) Alert.alert("Outlook", message);
      return api.calendars();
    });

  const unlink = (provider: "icloud" | "outlook") =>
    Alert.alert(`Délier ${CALENDAR_LABELS[provider]} ?`, "Elio ne lira plus cet agenda et n'y ajoutera plus rien.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Délier",
        style: "destructive",
        onPress: () => run(provider, CALENDAR_LABELS[provider], () => (provider === "icloud" ? api.unlinkIcloud() : api.unlinkOutlook())),
      },
    ]);

  /** Après un changement de lien iCal : l'écran Aujourd'hui, et le profil si c'est le lien de l'école. */
  const feedsChanged = (next: IcalFeeds, school: boolean) => {
    setFeeds(next);
    refreshToday();
    if (school) refreshProfile();
  };

  const addIcal = () => {
    if (!icalForm) return;
    const issue = icalIssue(icalForm.label, icalForm.url);
    if (issue) return Alert.alert("Lien iCal", issue);
    return run("ical", "Lien iCal", async () => {
      const next = await api.addIcalFeed(icalForm.label.trim(), cleanIcalUrl(icalForm.url) ?? "");
      setIcalForm(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      feedsChanged(next, next.feeds.some((f) => f.school));
    });
  };

  const removeIcal = (feed: IcalFeed) =>
    Alert.alert(`Retirer « ${feed.label} » ?`, "Elio ne lira plus cet agenda.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Retirer",
        style: "destructive",
        onPress: () => run("ical", feed.label, async () => feedsChanged(await api.removeIcalFeed(feed.id), feed.school)),
      },
    ]);

  const icalRows = (list: IcalFeeds) => [
    ...list.feeds.map((f) => (
      <SettingRow
        key={f.id}
        icon={f.school ? "school" : "link"}
        tint={f.school ? p.school : undefined}
        label={f.label}
        sub={f.host}
        right={<StatusChip />}
        onPress={() => removeIcal(f)}
        accessibilityLabel={`Agenda ${f.label}, lu depuis ${f.host}. Toucher pour retirer`}
      />
    )),
    list.feeds.length < list.max ? (
      <View key="add">
        <SettingRow
          icon="plus"
          label="Ajouter un lien iCal"
          sub={list.feeds.length ? null : "École, Moodle, sport… en lecture seule"}
          right={icalForm ? null : <RowAction label="Ajouter" />}
          onPress={() => setIcalForm((f) => (f ? null : { label: list.feeds.some((x) => x.school) ? "" : "École", url: "" }))}
          busy={busy === "ical"}
        />
        {icalForm ? (
          <View style={styles.form}>
            <TextInput
              value={icalForm.label}
              onChangeText={(label) => setIcalForm({ ...icalForm, label })}
              placeholder="Nom (École, Moodle, Sport…)"
              placeholderTextColor={p.ink3}
              maxLength={ICAL_LABEL_MAX}
              keyboardAppearance="dark"
              accessibilityLabel="Nom de cet agenda"
              style={[type.callout, styles.input, { borderColor: p.edge, color: p.ink, backgroundColor: p.surface }]}
            />
            <IcalField
              value={icalForm.url}
              onChangeText={(url) => setIcalForm({ ...icalForm, url })}
              onSubmit={addIcal}
              kind={isSchoolLabel(icalForm.label) ? "school" : "ical"}
              placeholder="Lien iCal (https:// ou webcal://)"
            />
            <View style={styles.actions}>
              <Button label="Annuler" kind="ghost" small onPress={() => setIcalForm(null)} />
              <Button label="Ajouter" small onPress={addIcal} busy={busy === "ical"} />
            </View>
          </View>
        ) : null}
      </View>
    ) : null,
  ];

  const choosePrimary = (provider: CalendarProvider) => run("primary", "Agenda principal", () => api.setPrimaryCalendar(provider));

  const googleRow = () => {
    if (!profile) return <SettingRow icon="cal" label="Google Agenda" />;
    if (profile.googleConnected)
      return (
        <SettingRow
          icon="cal"
          label="Google Agenda"
          right={<StatusChip />}
          onPress={unlinkGoogle}
          busy={busy === "google"}
          accessibilityLabel="Google Agenda connecté. Toucher pour déconnecter"
        />
      );
    if (profile.googleStatus === "reconnect" && googleAvailable(status) !== false)
      return (
        <SettingRow
          icon="alert"
          tint={p.danger}
          label="Reconnecte Google"
          sub="Accès perdu"
          subColor={p.danger}
          right={<RowAction label="Reconnecter" />}
          onPress={google.connect}
          busy={google.busy}
        />
      );
    // Pas de clés Google sur le serveur : on ne propose pas une connexion qui échouerait.
    if (googleAvailable(status) !== true) return null;
    return <SettingRow icon="cal" label="Google Agenda" right={<RowAction label="Connecter" />} onPress={google.connect} busy={google.busy} />;
  };

  const otherRow = (provider: "icloud" | "outlook", onLink: () => void) => {
    if (!status) return null;
    const account = accountOf(status, provider);
    const linked = account !== undefined;
    if (!linked && !status.available[provider]) return null;
    return (
      <View>
        <SettingRow
          icon="cal"
          label={CALENDAR_LABELS[provider]}
          sub={linked ? account : null}
          right={linked ? <StatusChip /> : <RowAction label="Connecter" />}
          onPress={linked ? () => unlink(provider) : onLink}
          busy={busy === provider}
          accessibilityLabel={linked ? `${CALENDAR_LABELS[provider]} connecté. Toucher pour délier` : `Connecter ${CALENDAR_LABELS[provider]}`}
        />
        {provider === "icloud" && form ? (
          <View style={styles.form}>
            <TextInput
              value={form.appleId}
              onChangeText={(appleId) => setForm({ ...form, appleId })}
              placeholder="Identifiant Apple (e-mail)"
              placeholderTextColor={p.ink3}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              keyboardAppearance="dark"
              style={[type.callout, styles.input, { borderColor: p.edge, color: p.ink, backgroundColor: p.surface }]}
            />
            <TextInput
              value={form.appPassword}
              onChangeText={(appPassword) => setForm({ ...form, appPassword })}
              placeholder="Mot de passe pour app (xxxx-xxxx-xxxx-xxxx)"
              placeholderTextColor={p.ink3}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              textContentType="password"
              keyboardAppearance="dark"
              style={[type.callout, styles.input, { borderColor: p.edge, color: p.ink, backgroundColor: p.surface }]}
            />
            {APP_PASSWORD_STEPS.map((step, i) => (
              <Text key={step} style={[type.footnote, { color: p.ink2 }]}>
                {i + 1}. {step}
              </Text>
            ))}
            <View style={styles.actions}>
              <Button label="Annuler" kind="ghost" small onPress={() => setForm(null)} />
              <Button label="Relier" small onPress={linkIcloud} busy={busy === "icloud"} />
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  const hpConnected = !!profile?.hyperplanningConnected;
  const connected = connectedCalendars(status);

  return (
    <>
      <SectionLabel>Autres agendas</SectionLabel>
      <Card style={styles.card}>
        <SettingRows>
          {googleRow()}
          {otherRow("icloud", () => setForm({ appleId: "", appPassword: "" }))}
          {otherRow("outlook", linkOutlook)}
          {feeds ? icalRows(feeds) : null}
          {!feeds && profile ? (
            <View>
              <SettingRow
                icon="link"
                tint={p.school}
                label="HyperPlanning"
                right={hpConnected ? <StatusChip /> : <RowAction label="Connecter" />}
                onPress={() => setHpOpen((o) => !o)}
                accessibilityLabel={hpConnected ? "HyperPlanning connecté. Toucher pour changer le lien" : "Connecter HyperPlanning"}
              />
              {hpOpen ? <HyperPlanningEditor connected={hpConnected} onDone={() => setHpOpen(false)} /> : null}
            </View>
          ) : null}
        </SettingRows>

        {connected.length > 1 ? (
          <>
            <Divider />
            <View style={styles.primary}>
              <Text style={[type.footnote, { color: p.ink2 }]}>Elio ajoute ses rendez-vous et tâches dans :</Text>
              <View style={styles.choices}>
                {connected.map((c) => {
                  const on = status?.primary === c;
                  return (
                    <Pressable
                      key={c}
                      onPress={() => !on && choosePrimary(c)}
                      disabled={busy !== null}
                      style={[styles.choice, { borderColor: on ? p.accentEdge : p.edge, backgroundColor: on ? p.accentSoft : p.surface }]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[type.caption, { color: on ? p.accent : p.ink2 }]}>{CALENDAR_LABELS[c]}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[type.footnote, { color: p.ink3 }]}>Les autres agendas sont lus pour éviter les conflits.</Text>
            </View>
          </>
        ) : null}
      </Card>
      {connected.length ? (
        <Text style={[type.footnote, styles.note, { color: p.ink3 }]}>Ce qu'Elio ajoute apparaît aussi dans ton app Calendrier.</Text>
      ) : (
        <View style={styles.gap} />
      )}
    </>
  );
}

/** Lien iCal de l'école : coller un nouveau lien, ou retirer l'actuel. Le serveur vérifie le lien avant de l'enregistrer. */
function HyperPlanningEditor({ connected, onDone }: { connected: boolean; onDone: () => void }) {
  const p = useTheme();
  const { save } = useProfile();
  const { refresh } = useToday();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!url.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await save({ hyperplanningUrl: url });
      setUrl("");
      refresh();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onDone();
    } catch (err) {
      setError(errorText(err, "Le lien n'a pas pu être enregistré. Réessaie."));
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
            .then(() => {
              refresh();
              onDone();
            })
            .catch((err) => Alert.alert("HyperPlanning", errorText(err, "Le lien n'a pas pu être retiré."))),
      },
    ]);

  return (
    <View style={styles.form}>
      <IcalField
        value={url}
        onChangeText={(v) => {
          setUrl(v);
          setError(null);
        }}
        onSubmit={submit}
        placeholder={connected ? "Coller un nouveau lien" : "Lien iCal de ton école"}
      />
      {error ? <Text style={[type.footnote, { color: p.danger }]}>{error}</Text> : null}
      <View style={styles.actions}>
        {connected && !url.trim() ? <Button label="Retirer le lien" kind="ghost" small onPress={remove} /> : null}
        {url.trim() ? <Button label="Enregistrer le lien" onPress={submit} busy={busy} small /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 0, paddingHorizontal: 16, marginBottom: 10 },
  form: { gap: 8, paddingBottom: 14 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, minHeight: 46 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  primary: { gap: 10, paddingVertical: 14 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 13, minHeight: 32, justifyContent: "center" },
  note: { marginHorizontal: 2, marginBottom: 24 },
  gap: { height: 14 },
});
