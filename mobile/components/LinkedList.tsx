import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { LinkedItem } from "../lib/types";
import { type, useTheme } from "../theme";
import { Avatar } from "./Avatar";
import { Card } from "./ui";

/** Ouvre une note ou une fiche personne. */
export function openLinked(item: Pick<LinkedItem, "type" | "id">) {
  if (item.type === "person") router.push(`/person/${item.id}`);
  else router.push(`/note/${item.id}`);
}

/** Liste de liens (sortants ou rétroliens) : avatar pour les personnes, pastille pour les notes. */
export function LinkedList({ items, empty }: { items: LinkedItem[]; empty: string }) {
  const p = useTheme();
  if (!items.length) return <Text style={[type.footnote, styles.empty, { color: p.ink3 }]}>{empty}</Text>;
  return (
    <Card style={styles.card}>
      {items.map((item, i) => (
        <Pressable
          key={`${item.type}:${item.id}`}
          onPress={() => openLinked(item)}
          style={({ pressed }) => [
            styles.row,
            i > 0 && { borderTopColor: p.line, borderTopWidth: StyleSheet.hairlineWidth },
            pressed && { opacity: 0.6 },
          ]}
          accessibilityRole="link"
          accessibilityLabel={`${item.type === "person" ? "Personne" : "Note"} : ${item.label}`}
        >
          {item.type === "person" ? (
            <Avatar name={item.label} size={26} />
          ) : (
            <View style={[styles.noteDot, { backgroundColor: p.schoolSoft }]}>
              <Ionicons name="document-text-outline" size={14} color={p.school} />
            </View>
          )}
          <Text style={[type.callout, { color: p.ink, flex: 1 }]} numberOfLines={1}>
            {item.label}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={p.ink3} />
        </Pressable>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  noteDot: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  empty: { marginLeft: 4 },
});
