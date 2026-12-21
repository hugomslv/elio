// Une ligne de la chronologie : l'heure à gauche, puis la carte du rendez-vous (liseré coloré)
// ou de la tâche (rond à cocher). Ce qui est déjà passé s'estompe.

import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatDuration } from "../lib/format";
import { minutesBetween, type TimelineItem } from "../lib/timeline";
import type { EventKind } from "../lib/types";
import { raised, radius, type, useTheme, type Palette } from "../theme";
import { CheckCircle } from "./CheckCircle";

const KIND_LABEL: Record<EventKind, string> = { fixed: "Rendez-vous", school: "Cours", flexible: "Créneau" };

function kindColor(kind: EventKind, p: Palette): string {
  if (kind === "school") return p.school;
  if (kind === "flexible") return p.task;
  return p.accent;
}

type Props = { item: TimelineItem; past: boolean; onToggle: (id: string, done: boolean) => void };

export function TimelineRow({ item, past, onToggle }: Props) {
  const p = useTheme();
  const isEvent = item.type === "event";
  const color = isEvent ? kindColor(item.kind, p) : p.task;
  const duration = isEvent ? minutesBetween(item.time, item.end) : item.durationMin;
  const faded = past || (!isEvent && item.done);

  const time = (
    <View style={styles.timeCol}>
      <Text style={[styles.time, { color: faded ? p.ink3 : p.ink }]}>{item.time}</Text>
      {isEvent ? <Text style={[styles.end, { color: p.ink3 }]}>{item.end}</Text> : null}
    </View>
  );

  const body = (
    <View style={styles.body}>
      <Text
        style={[
          styles.title,
          { color: p.ink },
          !isEvent && item.done && { textDecorationLine: "line-through", textDecorationColor: p.ink3, color: p.ink2 },
        ]}
        numberOfLines={2}
      >
        {item.title}
      </Text>
      <Text style={[type.caption, styles.meta, { color }]}>
        {isEvent ? KIND_LABEL[item.kind] : "Tâche"}
        <Text style={{ color: p.ink3 }}>{`  ·  ${formatDuration(duration)}`}</Text>
      </Text>
    </View>
  );

  if (isEvent) {
    return (
      <View style={[styles.row, past && styles.past]} accessibilityLabel={`${item.time} à ${item.end}, ${KIND_LABEL[item.kind]} : ${item.title}`}>
        {time}
        <View style={[styles.card, { backgroundColor: p.surface }, raised(p)]}>
          <View style={[styles.bar, { backgroundColor: color }]} />
          {body}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.row, faded && styles.past]}>
      {time}
      <Pressable
        onPress={() => onToggle(item.id, !item.done)}
        style={({ pressed }) => [styles.card, { backgroundColor: p.surface }, raised(p), pressed && styles.pressed]}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.done }}
        accessibilityLabel={`${item.time}, tâche : ${item.title}`}
        hitSlop={4}
      >
        <View style={[styles.bar, { backgroundColor: p.taskSoft }]} />
        {body}
        <CheckCircle checked={item.done} />
      </Pressable>
    </View>
  );
}

/** Repère « Maintenant » glissé entre deux lignes de la chronologie. */
export function NowMarker({ time }: { time: string }) {
  const p = useTheme();
  return (
    <View style={styles.now} accessibilityLabel={`Il est ${time}`}>
      <View style={styles.nowCol}>
        <Text style={[styles.nowTime, { color: p.accent }]}>{time}</Text>
      </View>
      <View style={[styles.nowDot, { backgroundColor: p.accent, borderColor: p.bg }]} />
      <View style={[styles.nowLine, { backgroundColor: p.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "stretch", gap: 12 },
  timeCol: { width: 46, paddingTop: 15 },
  time: { fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"], letterSpacing: -0.2 },
  end: { fontSize: 12, fontWeight: "500", fontVariant: ["tabular-nums"], marginTop: 2 },
  card: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: radius,
    paddingVertical: 14,
    paddingLeft: 18,
    paddingRight: 14,
  },
  bar: { position: "absolute", left: 7, top: 12, bottom: 12, width: 4, borderRadius: 2 },
  body: { flex: 1 },
  title: { fontSize: 16, fontWeight: "600", letterSpacing: -0.2, lineHeight: 21 },
  meta: { marginTop: 4 },
  past: { opacity: 0.5 },
  pressed: { transform: [{ scale: 0.985 }] },
  now: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: -2 },
  nowCol: { width: 46 },
  nowTime: { fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  nowDot: { width: 11, height: 11, borderRadius: 6, borderWidth: 2, marginRight: -12, zIndex: 1 },
  nowLine: { flex: 1, height: 2, borderRadius: 1, opacity: 0.6 },
});
