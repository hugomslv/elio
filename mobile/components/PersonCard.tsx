import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { birthdayBadge, frenchDayMonth } from "../lib/format";
import type { Person } from "../lib/types";
import { type, useTheme } from "../theme";
import { Avatar } from "./Avatar";
import { Badge, Card, Chip } from "./ui";

/** Une personne dans la liste : avatar, anniversaire proche, goûts et idées cadeaux. */
export function PersonCard({ person, today, onPress }: { person: Person; today: string; onPress: () => void }) {
  const p = useTheme();
  const badge = birthdayBadge(person.birthday, today);
  const meta = [person.grp, person.birthday ? `anniv. le ${frenchDayMonth(person.birthday)}` : null].filter(Boolean);
  const chips = person.interests.slice(0, 4);
  const gifts = person.gift_ideas.slice(0, 2);

  return (
    <Card onPress={onPress} style={styles.card}>
      <View style={styles.head}>
        <Avatar name={person.name} />
        <View style={{ flex: 1 }}>
          <Text style={[type.headline, { color: p.ink }]} numberOfLines={1}>
            {person.name}
          </Text>
          {meta.length ? (
            <Text style={[type.footnote, { color: p.ink2 }]} numberOfLines={1}>
              {meta.join(" · ")}
            </Text>
          ) : null}
        </View>
        {badge ? <Badge label={badge} /> : <Ionicons name="chevron-forward" size={18} color={p.ink3} />}
      </View>
      {chips.length || gifts.length ? (
        <View style={styles.chips}>
          {chips.map((c) => (
            <Chip key={`i-${c}`} label={c} />
          ))}
          {gifts.map((g) => (
            <Chip key={`g-${g}`} label={g} tone="gift" icon="gift-outline" />
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
});
