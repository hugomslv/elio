// Réglages > Notifications (planche Settings v2) : l'autorisation du téléphone, puis ce qu'Elio envoie.
// Le serveur n'a pas (encore) d'interrupteur par type de notification : les deux lignes du bas disent
// quand elles arrivent, et l'heure du brief se règle dans « Ta journée ».

import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Linking, StyleSheet, Text } from "react-native";
import { canReceivePush, readPermission, requestAndRegister } from "../lib/pushDevice";
import type { PermissionState } from "../lib/pushLogic";
import { type, useTheme } from "../theme";
import { RowAction, RowValue, SettingRow, SettingRows, StatusChip } from "./SettingRow";
import { Card, SectionLabel } from "./ui";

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
  const available = canReceivePush();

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
            sub={available ? null : "Indisponible ici (simulateur ou Expo Go)"}
            right={perm ? on ? <StatusChip label="Activées" /> : <RowAction label={perm.canAskAgain ? "Activer" : "Autoriser"} /> : null}
            onPress={perm && !on ? enable : undefined}
            busy={busy}
            accessibilityLabel={on ? "Notifications activées" : "Activer les notifications"}
          />
          <SettingRow icon="sun" label="Le brief du matin" right={morningTime ? <RowValue value={morningTime} /> : null} />
          <SettingRow icon="gift" label="Avant un anniversaire" right={<RowValue value="J-14 · jour J" />} />
        </SettingRows>
      </Card>
      <Text style={[type.footnote, styles.note, { color: p.ink3 }]}>L'heure du brief se règle dans « Ta journée ».</Text>
    </>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 0, paddingHorizontal: 16, marginBottom: 10 },
  note: { marginHorizontal: 2, marginBottom: 24 },
});
