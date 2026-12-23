// Une ligne de la chronologie (maquette v2) : l'heure en Geist Mono, un trait de couleur
// (violet pour un cours, cyan pour une tâche, gris pour le reste), le titre et le détail.
// Une tâche se coche d'un tap. Ce qui est déjà passé s'estompe.

import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatDuration } from "../lib/format";
import { minutesBetween, type TimelineItem } from "../lib/timeline";
import type { EventKind } from "../lib/types";
import { font, glass, type, useTheme, type Palette } from "../theme";
import { CheckCircle } from "./CheckCircle";

const KIND_LABEL: Record<EventKind, string> = { fixed: "Rendez-vous", school: "Cours", flexible: "Créneau" };

/** Couleur d'un élément d'agenda : violet pour les cours, cyan pour les tâches, gris pour le reste. */
export function kindColor(kind: EventKind | "task", p: Palette): string {
  if (kind === "school") return p.school;
  if (kind === "task" || kind === "flexible") return p.task;
  return p.neutral;
}

type Props = { item: TimelineItem; past: boolean; onToggle: (id: string, done: boolean) => void };

export function TimelineRow({ item, past, onToggle }: Props) {
  const p = useTheme();
  const isEvent = item.type === "event";
  const color = kindColor(isEvent ? item.kind : "task", p);
  const duration = isEvent ? minutesBetween(item.time, item.end) : item.durationMin;
  const done = !isEvent && item.done;
  const moved = !isEvent && !!item.movedByElio;
  const meta = `${isEvent ? KIND_LABEL[item.kind] : "Tâche"} · ${formatDuration(duration)}`;

  const content = (
    <>
      <Text style={[type.mono, styles.time, { color: p.ink2 }]}>{item.time}</Text>
      <View style={[styles.bar, { backgroundColor: color }]} />
      <View style={styles.body}>
        <Text
          style={[type.headline, { color: done ? p.ink3 : p.ink }, done && styles.struck]}
          numberOfLines={2}
        >
          {item.title}
        </Text>
        <Text style={[type.footnote, { color: p.ink3, marginTop: 2 }]} numberOfLines={1}>
          {meta}
          {/* Report du soir (ELIO-59) : la marque de la maquette, en cyan. */}
          {moved ? <Text style={{ color: p.accent }}> · déplacée par Elio</Text> : null}
        </Text>
      </View>
    </>
  );

  if (isEvent) {
    return (
      <View
        style={[styles.card, glass(p), past && styles.past]}
        accessible
        accessibilityLabel={`${item.time} à ${item.end}, ${KIND_LABEL[item.kind]} : ${item.title}`}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => onToggle(item.id, !item.done)}
      style={({ pressed }) => [styles.card, glass(p), (past || done) && styles.past, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: item.done }}
      accessibilityLabel={`${item.time}, tâche : ${item.title}${moved ? ", déplacée par Elio" : ""}`}
    >
      {content}
      <CheckCircle checked={item.done} />
    </Pressable>
  );
}

/** Repère « maintenant » : l'heure en cyan et un trait fin. */
export function NowMarker({ time }: { time: string }) {
  const p = useTheme();
  return (
    <View style={styles.now} accessible accessibilityLabel={`Il est ${time}`}>
      <Text style={[type.mono, styles.nowTime, { color: p.accent }]}>{time}</Text>
      <View style={[styles.nowLine, { backgroundColor: p.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14 },
  time: { width: 44 },
  bar: { width: 3, alignSelf: "stretch", minHeight: 34, borderRadius: 2 },
  body: { flex: 1, minWidth: 0 },
  struck: { textDecorationLine: "line-through" },
  past: { opacity: 0.72 },
  pressed: { transform: [{ scale: 0.985 }] },
  now: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 2 },
  nowTime: { fontSize: 11, letterSpacing: 0.9, fontFamily: font.monoSemibold },
  nowLine: { flex: 1, height: 1 },
});
