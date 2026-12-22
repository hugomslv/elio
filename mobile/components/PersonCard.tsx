// Lignes de l'onglet Personnes (maquette « People v2 ») : la carte anniversaire calme et une ligne de la liste.

import { Pressable, StyleSheet, Text, View } from "react-native";
import { frenchShortDayMonth } from "../lib/format";
import { birthdayCountdown, personSubtitle, upcomingAge } from "../lib/peopleView";
import type { Person } from "../lib/types";
import { type, useTheme } from "../theme";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { Badge, Card } from "./ui";

/** Une personne dans la liste : avatar, nom, relation et groupe, chevron. */
export function PersonRow({ person, onPress, last }: { person: Person; onPress: () => void; last?: boolean }) {
  const p = useTheme();
  const meta = personSubtitle(person);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && { borderBottomColor: p.line, borderBottomWidth: StyleSheet.hairlineWidth }, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={[person.name, meta].filter(Boolean).join(", ")}
    >
      <Avatar name={person.name} size={40} />
      <View style={styles.text}>
        <Text style={[type.subhead, { color: p.ink }]} numberOfLines={1}>
          {person.name}
        </Text>
        {meta ? (
          <Text style={[type.footnote, styles.meta, { color: p.ink3 }]} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      <Icon name="chev" size={18} color={p.ink3} />
    </Pressable>
  );
}

/** L'anniversaire qui approche (« Bientôt ») : avatar cyan, « Maya · 21 ans », la date et le compte à rebours. */
export function SoonCard({ person, today, onPress }: { person: Person; today: string; onPress: () => void }) {
  const p = useTheme();
  const badge = birthdayCountdown(person.birthday, today);
  const age = upcomingAge(person.birthday, today);
  const firstName = person.name.trim().split(/\s+/)[0];
  const title = age ? `${firstName} · ${age} ans` : person.name;
  const date = person.birthday ? `Anniversaire le ${frenchShortDayMonth(person.birthday)}` : null;
  return (
    <Card onPress={onPress} style={styles.soon} accessibilityLabel={[title, date, badge].filter(Boolean).join(", ")}>
      <Avatar name={person.name} size={52} highlight />
      <View style={styles.soonText}>
        <Text style={[type.headline, { color: p.ink }]} numberOfLines={1}>
          {title}
        </Text>
        {date ? <Text style={[type.footnote, { color: p.ink2 }]}>{date}</Text> : null}
      </View>
      {badge ? <Badge label={badge} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingVertical: 8 },
  text: { flex: 1, gap: 2 },
  meta: { fontSize: 12.5, lineHeight: 17 },
  soon: { flexDirection: "row", alignItems: "center", gap: 14 },
  soonText: { flex: 1, gap: 4 },
});
