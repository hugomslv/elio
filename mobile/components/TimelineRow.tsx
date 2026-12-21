// Une ligne de la chronologie : rendez-vous (pastille colorée) ou tâche (rond à cocher).

import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatDuration } from "../lib/format";
import type { TimelineItem } from "../lib/timeline";
import type { EventKind } from "../lib/types";
import { radius, shadow, useTheme, type Palette } from "../theme";
import { CheckCircle } from "./CheckCircle";

const KIND_LABEL: Record<EventKind, string> = { fixed: "Rendez-vous", school: "Cours", flexible: "Créneau" };

function kindColor(kind: EventKind, p: Palette): string {
  if (kind === "school") return p.school;
  if (kind === "flexible") return p.task;
  return p.accent;
}

export function TimelineRow({ item, onToggle }: { item: TimelineItem; onToggle: (id: string, done: boolean) => void }) {
  const p = useTheme();
  const card = [styles.item, { backgroundColor: p.surface }, shadow(p)];
  const time = <Text style={[styles.time, { color: p.ink2 }]}>{item.time}</Text>;

  if (item.type === "event") {
    const color = kindColor(item.kind, p);
    return (
      <View style={card} accessibilityLabel={`${item.time}, ${KIND_LABEL[item.kind]} : ${item.title}`}>
        {time}
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <View style={[styles.dot, { backgroundColor: color }]} />
            <Text style={[styles.title, { color: p.ink }]} numberOfLines={2}>
              {item.title}
            </Text>
          </View>
          <Text style={[styles.kind, { color }]}>
            {KIND_LABEL[item.kind]} · jusqu'à {item.end}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => onToggle(item.id, !item.done)}
      style={({ pressed }) => [card, item.done && styles.done, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: item.done }}
      accessibilityLabel={`${item.time}, tâche : ${item.title}`}
    >
      {time}
      <View style={styles.body}>
        <Text
          style={[
            styles.title,
            { color: p.ink },
            item.done && { textDecorationLine: "line-through", textDecorationColor: p.ink3 },
          ]}
          numberOfLines={2}
        >
          {item.title}
        </Text>
        <Text style={[styles.kind, { color: p.task }]}>Tâche · {formatDuration(item.durationMin)}</Text>
      </View>
      <CheckCircle checked={item.done} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius, paddingVertical: 14, paddingHorizontal: 16 },
  time: { width: 46, fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  body: { flex: 1 },
  titleRow: { flexDirection: "row", alignItems: "center" },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 9 },
  title: { fontSize: 16, fontWeight: "500", flexShrink: 1 },
  kind: { fontSize: 12, fontWeight: "600", marginTop: 3 },
  done: { opacity: 0.55 },
  pressed: { transform: [{ scale: 0.985 }] },
});
