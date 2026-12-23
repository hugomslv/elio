// « Où tu habites » : le pays, le canton ou la zone scolaire, et si la personne étudie. Partagé entre l'introduction
// et les Réglages.

import * as Haptics from "expo-haptics";
import { StyleSheet, Switch, Text, View } from "react-native";
import { AREAS, COUNTRIES } from "../lib/dates";
import type { Region } from "../lib/types";
import { type, useTheme } from "../theme";
import { SettingRow } from "./SettingRow";
import { FilterChips } from "./ui";

export function RegionFields({ value, onChange }: { value: Region; onChange: (r: Region) => void }) {
  const p = useTheme();
  const areas = AREAS[value.country];
  const change = (patch: Partial<Region>) => {
    Haptics.selectionAsync().catch(() => undefined);
    onChange({ ...value, ...patch });
  };
  return (
    <View style={styles.fields}>
      <FilterChips options={COUNTRIES} value={value.country} onChange={(country) => country !== value.country && change({ country, area: null })} />
      {areas ? (
        <View style={styles.group}>
          <Text style={[type.subhead, { color: p.ink }]}>{areas.label}</Text>
          <FilterChips options={areas.options} value={value.area ?? ""} onChange={(area) => change({ area: area === value.area ? null : area })} />
        </View>
      ) : null}
      {areas ? (
        <View>
          <SettingRow
            icon="school"
            label="Je suis en cours"
            sub="École, apprentissage ou études"
            right={
              <Switch value={value.student} onValueChange={(student) => change({ student })} trackColor={{ true: p.accent }} accessibilityLabel="Je suis à l'école, en apprentissage ou aux études" />
            }
          />
          {value.student ? (
            <Text style={[type.footnote, { color: p.ink3 }]}>
              {value.area
                ? "Je prends les vacances de l'école obligatoire. Une haute école ou ta commune peut avoir d'autres dates."
                : value.country === "CH"
                  ? "Choisis ton canton pour que je connaisse tes vacances."
                  : "Choisis ta zone pour que je connaisse tes vacances."}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: 22 },
  group: { gap: 12 },
});
