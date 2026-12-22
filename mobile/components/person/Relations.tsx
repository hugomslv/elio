// « Liens » d'une fiche (maquette « Person v2 ») : avatar, « en couple avec Neil », chevron.
// Une relation qui a sa fiche s'ouvre d'un tap (ELIO-27) ; sinon, la ligne est seulement lue.

import { router } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";
import { findPerson } from "../../lib/personMediaLogic";
import { relationLabel, relationParts } from "../../lib/relationLabel";
import type { Person } from "../../lib/types";
import { font, useTheme } from "../../theme";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";

type Props = {
  relations: Person["relations"];
  /** Relations résolues par le serveur (GET /api/people/[id]) ; à défaut, on cherche dans la liste des personnes. */
  related: { id: string; name: string }[];
  people: { id: string; name: string }[];
};

export function Relations({ relations, related, people }: Props) {
  const p = useTheme();
  return (
    <>
      {relations.map((r, i) => {
        const target = findPerson(r.name, related) ?? findPerson(r.name, people);
        const open = target ? () => router.push(`/person/${target.id}`) : undefined;
        const parts = relationParts(r.type, r.name);
        return (
          <Pressable
            key={`${i}-${r.name}`}
            onPress={open}
            disabled={!open}
            accessibilityRole={open ? "link" : "text"}
            accessibilityLabel={`${relationLabel(r.type, r.name)}${open ? ". Ouvrir la fiche" : ""}`}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
          >
            <Avatar name={r.name} size={34} />
            <Text style={[styles.text, { color: p.ink }]} numberOfLines={1}>
              {parts.before ? <Text style={{ color: p.ink3 }}>{parts.before}</Text> : null}
              {parts.name}
              {parts.after ? <Text style={{ color: p.ink3 }}>{parts.after}</Text> : null}
            </Text>
            {open ? <Icon name="chev" size={18} color={p.ink3} /> : null}
          </Pressable>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 },
  text: { flex: 1, fontFamily: font.medium, fontSize: 14.5, lineHeight: 19 },
});
