import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { noteExcerpt, noteTitle } from "../lib/noteText";
import { useNotes } from "../lib/notes";
import { noteLinks } from "../lib/notesView";
import { usePeople } from "../lib/people";
import { shortRelativeDate } from "../lib/relativeTime";
import type { Note } from "../lib/types";
import { type, useTheme } from "../theme";
import { openLinked } from "./LinkedList";
import { Card } from "./ui";

const MAX_LINKS = 4;

/**
 * Une note dans une liste (maquette v2) : titre, date courte en mono, extrait sur deux lignes,
 * puis ses liens [[...]] en cyan ; une personne ou une note qui existe s'ouvre d'un tap.
 * Sans lien, les tags prennent leur place.
 */
export function NoteCard({ note, onPress, now }: { note: Note; onPress: () => void; now?: Date }) {
  const p = useTheme();
  const { people } = usePeople();
  const { notes } = useNotes();
  const excerpt = noteExcerpt(note);
  const empty = !note.text.trim();
  const title = noteTitle(note);
  const links = useMemo(() => noteLinks(note.text, people ?? [], notes ?? []).slice(0, MAX_LINKS), [note.text, people, notes]);
  return (
    <Card onPress={onPress} style={styles.card} accessibilityLabel={`Note : ${title}`}>
      <View style={styles.head}>
        <Text style={[type.headline, { color: p.ink, flex: 1, fontSize: 15.5 }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[type.mono, { color: p.ink3, fontSize: 11.5 }]}>{shortRelativeDate(note.updated_at, now)}</Text>
      </View>
      {excerpt || empty ? (
        <Text style={[type.footnote, { color: empty ? p.ink3 : p.ink2, marginTop: 8, fontSize: 13.5, lineHeight: 19 }]} numberOfLines={2}>
          {empty ? "Note vide" : excerpt}
        </Text>
      ) : null}
      {links.length ? (
        <View style={styles.links}>
          {links.map((l) => {
            const item = l.item;
            return (
              <Text
                key={l.target}
                onPress={item ? () => openLinked(item) : undefined}
                style={[type.mono, styles.link, { color: p.accent }]}
                accessibilityRole={item ? "link" : "text"}
                accessibilityLabel={item ? `${item.type === "person" ? "Ouvrir la fiche de" : "Ouvrir la note"} ${item.label}` : l.label}
              >
                [[{l.label}]]
              </Text>
            );
          })}
        </View>
      ) : note.tags.length ? (
        <View style={styles.links}>
          {note.tags.slice(0, MAX_LINKS).map((t) => (
            <Text key={t} style={[type.mono, styles.link, { color: p.accent }]}>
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
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 4, marginTop: 8 },
  link: { fontSize: 12.5 },
});
