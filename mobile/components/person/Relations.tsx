// Relations d'une fiche : celles qui ont une fiche s'ouvrent d'un tap (ELIO-27).

import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { findPerson } from "../../lib/personMediaLogic";
import type { Person } from "../../lib/types";
import { type, useTheme } from "../../theme";
import { Card } from "../ui";

type Props = {
  relations: Person["relations"];
  /** Relations résolues par le serveur (GET /api/people/[id]) ; à défaut, on cherche dans la liste des personnes. */
  related: { id: string; name: string }[];
  people: { id: string; name: string }[];
};

export function Relations({ relations, related, people }: Props) {
  const p = useTheme();
  return (
    <Card style={styles.card}>
      {relations.map((r, i) => {
        const target = findPerson(r.name, related) ?? findPerson(r.name, people);
        const open = target ? () => router.push(`/person/${target.id}`) : undefined;
        return (
          <Pressable
            key={`${i}-${r.name}`}
            onPress={open}
            disabled={!open}
            accessibilityRole={open ? "link" : undefined}
            style={({ pressed }) => [
              styles.row,
              i > 0 && { borderTopColor: p.line, borderTopWidth: StyleSheet.hairlineWidth },
              pressed && { opacity: 0.6 },
            ]}
          >
            <Ionicons name="people-outline" size={16} color={p.ink3} />
            <Text style={[type.callout, { color: open ? p.accent : p.ink, flex: 1, fontWeight: open ? "600" : "400" }]}>
              {r.name}
              <Text style={{ color: p.ink2, fontWeight: "400" }}>{`  ${r.type}`}</Text>
            </Text>
            {open ? <Ionicons name="chevron-forward" size={16} color={p.ink3} /> : null}
          </Pressable>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11 },
});
