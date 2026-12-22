// Réglages > Apps de l'iPhone (ELIO-51) : Calendrier, Rappels et anniversaires des Contacts, sans compte à créer.
// Toucher une ligne non reliée affiche la demande d'iOS. Une fois reliée, elle s'ouvre sur ce qu'Elio peut voir.

import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, StyleSheet, Switch, Text, View } from "react-native";
import { api, ApiError } from "../lib/api";
import { useIphone, type IphoneApp } from "../lib/iphone";
import { askAccess, calendarSources, IPHONE, readBirthdays, reminderSources, type Source } from "../lib/iphoneDevice";
import { importedLabel } from "../lib/iphoneLogic";
import { usePeople } from "../lib/people";
import { useToday } from "../lib/today";
import { type, useTheme } from "../theme";
import { RowAction, RowValue, SettingRow, SettingRows, StatusChip } from "./SettingRow";
import { Button, Card, SectionLabel } from "./ui";

const errorText = (err: unknown) => (err instanceof ApiError ? err.message : "Ça n'a pas marché. Réessaie.");

const NAMES = { calendar: "Calendrier", reminders: "Rappels", contacts: "Contacts" } as const;

/** iOS ne montre sa demande qu'une fois : après un refus, seul l'écran Réglages peut rendre l'accès. */
function askInSettings(app: keyof typeof NAMES) {
  Alert.alert(`Accès à ${NAMES[app]} refusé`, `Pour relier ${NAMES[app]}, autorise l'accès complet dans les Réglages de l'iPhone.`, [
    { text: "Plus tard", style: "cancel" },
    { text: "Ouvrir les Réglages", onPress: () => Linking.openSettings() },
  ]);
}

/** Relie Calendrier ou Rappels, puis recharge la journée. Partagé avec la carte de l'accueil. */
export function useIphoneConnect(app: IphoneApp) {
  const { connect: link } = useIphone();
  const { refresh } = useToday();
  const [busy, setBusy] = useState(false);
  const connect = async () => {
    setBusy(true);
    try {
      if (!(await link(app))) return askInSettings(app);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await refresh();
    } catch (err) {
      Alert.alert(NAMES[app], errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return { connect, busy };
}

export function IphoneSection() {
  const p = useTheme();
  if (!IPHONE) return null;
  return (
    <>
      <SectionLabel>Apps de l'iPhone</SectionLabel>
      <Card style={styles.card}>
        <SettingRows>
          <AppRow app="calendar" />
          <AppRow app="reminders" />
          <BirthdaysRow />
        </SettingRows>
      </Card>
      <Text style={[type.footnote, styles.note, { color: p.ink3 }]}>Se met à jour chaque fois que tu ouvres Elio.</Text>
    </>
  );
}

const DISCONNECT = {
  calendar: "Elio ne lira plus ton calendrier. Ce qu'il y a déjà ajouté y reste.",
  reminders: "Elio retire de ta to-do les rappels qu'il avait copiés. Rien ne change dans l'app Rappels.",
};

function AppRow({ app }: { app: IphoneApp }) {
  const p = useTheme();
  const { prefs, denied, disconnect } = useIphone();
  const { refresh } = useToday();
  const { connect, busy } = useIphoneConnect(app);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const linked = prefs[app];
  const icon = app === "calendar" ? "cal" : "check";

  if (!linked) {
    return <SettingRow icon={icon} label={NAMES[app]} right={<RowAction label="Connecter" />} onPress={connect} busy={busy} accessibilityLabel={`Connecter ${NAMES[app]}`} />;
  }

  const leave = () =>
    Alert.alert(`Déconnecter ${NAMES[app]} ?`, DISCONNECT[app], [
      { text: "Annuler", style: "cancel" },
      {
        text: "Déconnecter",
        style: "destructive",
        onPress: async () => {
          setLeaving(true);
          try {
            await disconnect(app);
            setOpen(false);
            refresh();
          } catch (err) {
            Alert.alert(NAMES[app], errorText(err));
          } finally {
            setLeaving(false);
          }
        },
      },
    ]);

  return (
    <View>
      <SettingRow
        icon={denied[app] ? "alert" : icon}
        tint={denied[app] ? p.danger : undefined}
        label={NAMES[app]}
        sub={denied[app] ? "Accès retiré dans les Réglages de l'iPhone" : null}
        subColor={p.danger}
        right={denied[app] ? <RowAction label="Autoriser" /> : <StatusChip />}
        onPress={denied[app] ? () => askInSettings(app) : () => setOpen((o) => !o)}
        accessibilityLabel={denied[app] ? `${NAMES[app]} : accès retiré. Toucher pour autoriser` : `${NAMES[app]} connecté. Toucher pour choisir ce qu'Elio voit`}
      />
      {open || denied[app] ? (
        <View style={styles.panel}>
          {denied[app] ? null : <SourceList app={app} />}
          <View style={styles.actions}>
            <Button label="Déconnecter" kind="ghost" small onPress={leave} busy={leaving} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Agendas ou listes du téléphone, avec un interrupteur chacun. */
function SourceList({ app }: { app: IphoneApp }) {
  const p = useTheme();
  const { prefs, setSkipped } = useIphone();
  const { refresh } = useToday();
  const [sources, setSources] = useState<Source[] | null>(null);
  const [error, setError] = useState(false);
  const skipped = app === "calendar" ? prefs.skipCalendars : prefs.skipLists;

  useEffect(() => {
    let current = true;
    (app === "calendar" ? calendarSources(prefs.calendarId) : reminderSources()).then(
      (s) => current && setSources(s),
      () => current && setError(true),
    );
    return () => {
      current = false;
    };
  }, [app, prefs.calendarId]);

  if (error) return <Text style={[type.footnote, { color: p.danger }]}>La liste n'a pas pu être lue. Ferme puis rouvre cette ligne.</Text>;
  if (!sources) return <ActivityIndicator size="small" color={p.ink3} />;
  if (!sources.length) return <Text style={[type.footnote, { color: p.ink3 }]}>Aucune liste sur cet iPhone pour l'instant.</Text>;
  return (
    <>
      {sources.map((s) => (
        <View key={s.id} style={styles.source}>
          <View style={[styles.dot, { backgroundColor: s.color ?? p.ink3 }]} />
          <View style={{ flex: 1 }}>
            <Text style={[type.callout, { color: p.ink }]} numberOfLines={1}>
              {s.title}
            </Text>
            {s.account ? (
              <Text style={[type.footnote, { color: p.ink3 }]} numberOfLines={1}>
                {s.account}
              </Text>
            ) : null}
          </View>
          <Switch
            value={!skipped.includes(s.id)}
            onValueChange={(on) => {
              Haptics.selectionAsync();
              setSkipped(app, s.id, !on).then(() => refresh());
            }}
            trackColor={{ true: p.accent }}
            accessibilityLabel={`Montrer ${s.title} à Elio`}
          />
        </View>
      ))}
    </>
  );
}

/** Anniversaires des Contacts : importés quand l'utilisateur le demande, jamais en arrière-plan. */
function BirthdaysRow() {
  const { prefs, saveBirthdays } = useIphone();
  const { refresh: refreshPeople } = usePeople();
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (job: () => Promise<void>) => {
    setBusy(true);
    try {
      await job();
    } catch (err) {
      Alert.alert("Anniversaires", errorText(err));
    } finally {
      setBusy(false);
    }
  }, []);

  const start = () =>
    run(async () => {
      if (!(await askAccess("contacts"))) return askInSettings("contacts");
      const { people, limited } = await readBirthdays();
      if (!people.length) {
        return Alert.alert(
          "Aucun anniversaire trouvé",
          limited
            ? "Elio ne voit que les contacts que tu as choisis, et aucun n'a d'anniversaire. Tu peux élargir l'accès dans les Réglages de l'iPhone."
            : "Tes contacts n'ont pas encore d'anniversaire. Dis-les simplement à Elio : «\u00a0Léa est née le 12 mars\u00a0».",
        );
      }
      const many = people.length > 1;
      Alert.alert(
        many ? `${people.length} anniversaires trouvés` : "1 anniversaire trouvé",
        "Elio crée une fiche par personne avec son nom et sa date. Les numéros, adresses et photos ne sont pas lus.",
        [
          { text: "Annuler", style: "cancel" },
          {
            text: "Ajouter",
            onPress: () =>
              run(async () => {
                const done = await api.importBirthdays(people);
                await saveBirthdays(people.length);
                refreshPeople();
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                Alert.alert("Anniversaires", importedLabel(done));
              }),
          },
        ],
      );
    });

  return (
    <SettingRow
      icon="gift"
      label="Anniversaires (Contacts)"
      right={prefs.birthdays === null ? <RowAction label="Importer" /> : <RowValue value={String(prefs.birthdays)} />}
      onPress={start}
      busy={busy}
      accessibilityLabel={prefs.birthdays === null ? "Importer les anniversaires des Contacts" : "Anniversaires importés. Toucher pour mettre à jour"}
    />
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 0, paddingHorizontal: 16, marginBottom: 10 },
  panel: { gap: 10, paddingBottom: 14 },
  source: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 40 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  actions: { flexDirection: "row", justifyContent: "flex-end" },
  note: { marginHorizontal: 2, marginBottom: 24 },
});
