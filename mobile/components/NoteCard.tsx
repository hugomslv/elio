import { StyleSheet, Text, View } from "react-native";
import { noteExcerpt, noteTitle } from "../lib/noteText";
import { relativeDate } from "../lib/relativeTime";
import type { Note } from "../lib/types";
import { type, useTheme } from "../theme";
import { Card } from "./ui";

/** Une note dans une liste (maquette v2) : titre, date en mono, extrait sur deux lignes, tags en cyan. */
export function NoteCard({ note, onPress, now }: { note: Note; onPress: () => void; now?: Date }) {
  const p = useTheme();
  const excerpt = noteExcerpt(note);
  const empty = !note.text.trim();
  const title = noteTitle(note);
  return (
    <Card onPress={onPress} style={styles.card} accessibilityLabel={`Note : ${title}`}>
      <View style={styles.head}>
        <Text style={[type.headline, { color: p.ink, flex: 1, fontSize: 15.5 }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[type.mono, { color: p.ink3, fontSize: 11.5 }]}>{relativeDate(note.updated_at, now)}</Text>
      </View>
      {excerpt || empty ? (
        <Text style={[type.footnote, { color: empty ? p.ink3 : p.ink2, marginTop: 8, fontSize: 13.5, lineHeight: 19 }]} numberOfLines={2}>
          {empty ? "Note vide" : excerpt}
        </Text>
      ) : null}
      {note.tags.length ? (
        <View style={styles.tags}>
          {note.tags.slice(0, 4).map((t) => (
            <Text key={t} style={[type.mono, { color: p.accent, fontSize: 12.5 }]}>
              #{t}
            </Text>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 10 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 },
});
