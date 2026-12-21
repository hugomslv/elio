import { Pressable, StyleSheet, Text, View } from "react-native";
import { birthdayBadge, frenchDayMonth } from "../lib/format";
import { birthdayCountdown } from "../lib/peopleView";
import type { Person } from "../lib/types";
import { type, useTheme } from "../theme";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { Badge, Card } from "./ui";

/** Petite ligne sous le nom : groupe et date d'anniversaire. */
function personMeta(person: Person): string {
  return [person.grp, person.birthday ? `anniv. le ${frenchDayMonth(person.birthday)}` : null].filter(Boolean).join(" · ");
}

/** Une personne dans la liste (ligne d'une carte) : avatar, nom, groupe, et le badge si l'anniversaire approche. */
export function PersonRow({ person, today, onPress, last }: { person: Person; today: string; onPress: () => void; last?: boolean }) {
  const p = useTheme();
  const badge = birthdayCountdown(person.birthday, today);
  const meta = personMeta(person);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && { borderBottomColor: p.line, borderBottomWidth: StyleSheet.hairlineWidth }, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={[person.name, meta, birthdayBadge(person.birthday, today)].filter(Boolean).join(", ")}
    >
      <Avatar name={person.name} size={40} />
      <View style={{ flex: 1 }}>
        <Text style={[type.headline, { color: p.ink, fontSize: 15 }]} numberOfLines={1}>
          {person.name}
        </Text>
        {meta ? (
          <Text style={[type.footnote, { color: p.ink3 }]} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      {badge ? <Badge label={badge} /> : <Icon name="chev" size={18} color={p.ink3} />}
    </Pressable>
  );
}

/** L'anniversaire qui approche, mis en avant en haut de la liste (« Bientôt »). */
export function SoonCard({ person, today, onPress }: { person: Person; today: string; onPress: () => void }) {
  const p = useTheme();
  const badge = birthdayCountdown(person.birthday, today);
  return (
    <Card onPress={onPress} style={styles.soon} accessibilityLabel={`${person.name}, anniversaire le ${person.birthday ? frenchDayMonth(person.birthday) : ""}`}>
      <Avatar name={person.name} size={52} highlight />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[type.headline, { color: p.ink }]} numberOfLines={1}>
          {person.name}
        </Text>
        {person.birthday ? (
          <Text style={[type.footnote, { color: p.ink2 }]}>Anniversaire le {frenchDayMonth(person.birthday)}</Text>
        ) : null}
      </View>
      {badge ? <Badge label={badge} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 8 },
  soon: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 20 },
});
