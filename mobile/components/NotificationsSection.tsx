// Réglages > Notifications (planche Settings v2) : l'autorisation du téléphone, puis ce qu'Elio envoie.
// Les notifs de la journée (ELIO-56) sont posées par le téléphone : un interrupteur général, un par type et des
// heures calmes. Le brief et les anniversaires viennent du serveur, qui n'a pas (encore) d'interrupteur par type.

import * as Haptics from "expo-haptics";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Linking, StyleSheet, Switch, Text, View } from "react-native";
import { reminderKinds } from "../lib/dates";
import { useDates } from "../lib/importantDates";
import { useNudges } from "../lib/nudges";
import type { NudgePrefs } from "../lib/nudgeLogic";
import { canNotify, readPermission, requestAndRegister } from "../lib/pushDevice";
import type { PermissionState } from "../lib/pushLogic";
import { type, useTheme } from "../theme";
import { TimeStepper } from "./RhythmFields";
import type { IconName } from "./Icon";
import { RowAction, RowValue, SettingRow, SettingRows, StatusChip } from "./SettingRow";
import { Card, Chip, SectionLabel } from "./ui";

const KINDS: { key: "before" | "after" | "day" | "dates"; icon: IconName; label: string; sub: string }[] = [
  { key: "before", icon: "clock", label: "10 min avant", sub: "«\u00a0Hey boss, dans 10 min : …\u00a0»" },
  { key: "after", icon: "check", label: "C'est fait ?", sub: "À la fin d'une tâche, avec un bouton Fait" },
  { key: "day", icon: "spark", label: "Points dans la journée", sub: "La suite à midi, le reste vers le soir" },
  { key: "dates", icon: "gift", label: "Fêtes et vacances", sub: "À l'avance, selon où tu habites" },
];

/** Les notifs « Hey boss » : l'interrupteur général déplie les autres réglages. */
function NudgeRows() {
  const p = useTheme();
  const { prefs, setPrefs } = useNudges();
  const kinds = reminderKinds(useDates() ?? []);
  const change = (patch: Partial<NudgePrefs>) => {
    Haptics.selectionAsync();
    setPrefs(patch);
  };
  const toggle = (key: "on" | "before" | "after" | "day" | "dates", label: string) => (
    <Switch value={prefs[key]} onValueChange={(v) => change({ [key]: v })} trackColor={{ true: p.accent }} accessibilityLabel={label} />
  );
  return (
    <SettingRows>
      <SettingRow icon="bell" label={"Les notifs «\u00a0Hey boss\u00a0»"} sub="Pendant la journée, sur ce téléphone" right={toggle("on", "Les notifs Hey boss")} />
      {prefs.on
        ? KINDS.map((k) => <SettingRow key={k.key} icon={k.icon} label={k.label} sub={k.sub} right={toggle(k.key, k.label)} />)
        : null}
      {prefs.on && prefs.dates && kinds.length ? (
        <View style={styles.kinds}>
          <Text style={[type.footnote, { color: p.ink3 }]}>Touche celles que tu ne veux pas.</Text>
          <View style={styles.chips}>
            {kinds.map(({ key, label }) => {
              const wanted = !prefs.datesOff.includes(key);
              return (
                <Chip
                  key={key}
                  label={label}
                  color={wanted ? p.accent : undefined}
                  icon={wanted ? "check" : undefined}
                  selected={wanted}
                  onPress={() => change({ datesOff: wanted ? [...prefs.datesOff, key] : prefs.datesOff.filter((k) => k !== key) })}
                />
              );
            })}
          </View>
        </View>
      ) : null}
      {prefs.on ? (
        <SettingRow
          icon="moon"
          label="Silence dès"
          right={<TimeStepper value={prefs.quietFrom} onChange={(quietFrom) => setPrefs({ quietFrom })} label="Début des heures calmes" />}
        />
      ) : null}
      {prefs.on ? (
        <SettingRow
          icon="sun"
          label="Jusqu'à"
          right={<TimeStepper value={prefs.quietTo} onChange={(quietTo) => setPrefs({ quietTo })} label="Fin des heures calmes" />}
        />
      ) : null}
    </SettingRows>
  );
}

export function NotificationsSection({ morningTime }: { morningTime: string | null }) {
  const p = useTheme();
  const [perm, setPerm] = useState<PermissionState | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    readPermission()
      .then(setPerm)
      .catch(() => undefined);
  }, []);
  useFocusEffect(load);

  const on = !!perm && (perm.granted || !!perm.provisional);
  const available = canNotify();

  const enable = async () => {
    if (perm && !perm.canAskAgain) return Linking.openSettings();
    setBusy(true);
    try {
      await requestAndRegister().catch(() => false);
      // On juge sur l'autorisation relue : l'enregistrement du jeton peut échouer (simulateur, Expo Go) alors que
      // l'autorisation est bien donnée.
      const next = await readPermission().catch(() => null);
      if (next) setPerm(next);
      if (!next || !(next.granted || next.provisional)) {
        Alert.alert("Notifications", "Les notifications ne sont pas activées. Tu peux les autoriser dans les réglages du téléphone.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SectionLabel>Notifications</SectionLabel>
      <Card style={styles.card}>
        <SettingRows>
          <SettingRow
            icon="bell"
            label="Sur ce téléphone"
            sub={available ? null : "Les notifications ne sont pas disponibles sur cet appareil."}
            right={perm ? on ? <StatusChip label="Activées" /> : <RowAction label={perm.canAskAgain ? "Activer" : "Autoriser"} /> : null}
            onPress={perm && !on ? enable : undefined}
            busy={busy}
            accessibilityLabel={on ? "Notifications activées" : "Activer les notifications"}
          />
          <SettingRow icon="sun" label="Le brief du matin" right={morningTime ? <RowValue value={morningTime} /> : null} />
          <SettingRow icon="gift" label="Avant un anniversaire" right={<RowValue value="J-14 · jour J" />} />
        </SettingRows>
      </Card>
      {on ? (
        <Card style={styles.card}>
          <NudgeRows />
        </Card>
      ) : null}
      <Text style={[type.footnote, styles.note, { color: p.ink3 }]}>{"L'heure du brief se règle dans «\u00a0Ta journée\u00a0»."}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 0, paddingHorizontal: 16, marginBottom: 10 },
  kinds: { gap: 10, paddingVertical: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  note: { marginHorizontal: 2, marginBottom: 24 },
});
