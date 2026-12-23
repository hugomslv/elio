// Fêtes, jours fériés et vacances d'une période, en petites lignes calmes (agenda et accueil).

import { StyleSheet, Text, View } from "react-native";
import { marksBetween, type DateMark } from "../lib/dates";
import { useDates } from "../lib/importantDates";
import { type, useTheme } from "../theme";
import { Icon, type IconName } from "./Icon";

const ICONS: Record<DateMark["kind"], IconName> = { fete: "gift", ferie: "sun", vacances: "school" };

export function DateMarks({ from, to, max = 6 }: { from: string; to: string; max?: number }) {
  const p = useTheme();
  const marks = marksBetween(useDates() ?? [], from, to).slice(0, max);
  if (!marks.length) return null;
  return (
    <View style={styles.list}>
      {marks.map((m) => (
        <View key={m.id} style={styles.row} accessible accessibilityLabel={`${m.title}, ${m.when}`}>
          <Icon name={ICONS[m.kind]} size={16} color={p.ink3} />
          <Text style={[type.footnote, { color: p.ink2, flex: 1 }]} numberOfLines={1}>
            {m.title}
          </Text>
          <Text style={[type.footnote, { color: p.ink3 }]}>{m.when}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8, paddingHorizontal: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
});
