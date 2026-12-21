import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { noteExcerpt, noteTitle } from "../lib/noteText";
import { relativeDate } from "../lib/relativeTime";
import type { Note } from "../lib/types";
import { type, useTheme } from "../theme";
import { Card } from "./ui";

/** Une note dans une liste : titre, extrait, date relative et tags. */
export function NoteCard({ note, onPress, now }: { note: Note; onPress: () => void; now?: Date }) {
  const p = useTheme();
  const excerpt = noteExcerpt(note);
  const empty = !note.text.trim();
  return (
    <Card onPress={onPress} style={styles.card}>
      <View style={styles.head}>
        <Text style={[type.headline, { color: p.ink, flex: 1 }]} numberOfLines={1}>
          {noteTitle(note)}
        </Text>
        <Text style={[type.footnote, { color: p.ink3 }]}>{relativeDate(note.updated_at, now)}</Text>
      </View>
      {excerpt || empty ? (
        <Text style={[type.callout, { color: empty ? p.ink3 : p.ink2, marginTop: 4 }]} numberOfLines={2}>
          {empty ? "Note vide" : excerpt}
        </Text>
      ) : null}
      {note.tags.length ? (
        <View style={styles.tags}>
          {note.tags.slice(0, 4).map((t) => (
            <View key={t} style={[styles.tag, { backgroundColor: p.schoolSoft }]}>
              <Ionicons name="pricetag-outline" size={11} color={p.school} />
              <Text style={[type.caption, { color: p.school }]}>{t}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 12 },
  head: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99 },
});
