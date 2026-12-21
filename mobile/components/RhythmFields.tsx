// Réglage du rythme (réveil, coucher, to-do du matin) et du mode de déplacement des tâches.
// Partagé entre l'introduction et l'écran Réglages.

import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { dayPreview, stepSlot, timeSlots } from "../lib/onboarding";
import type { MoveMode, Rhythm } from "../lib/types";
import { brandGradient, type, useTheme } from "../theme";
import { ChoiceCard } from "./Onboarding";

const SLOTS = timeSlots();

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Sélecteur d'heure par pas de 30 minutes : « − 07:30 + ». */
export function TimeStepper({ value, onChange, label }: { value: string; onChange: (t: string) => void; label: string }) {
  const p = useTheme();
  const move = (delta: 1 | -1) => {
    const next = stepSlot(value, SLOTS, delta);
    if (next !== value) {
      Haptics.selectionAsync();
      onChange(next);
    }
  };
  const button = (delta: 1 | -1) => (
    <Pressable
      onPress={() => move(delta)}
      hitSlop={6}
      style={({ pressed }) => [styles.stepButton, { backgroundColor: p.surface2 }, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={`${label} : ${delta > 0 ? "30 minutes plus tard" : "30 minutes plus tôt"}`}
    >
      <Ionicons name={delta > 0 ? "add" : "remove"} size={20} color={p.ink} />
    </Pressable>
  );
  return (
    <View
      style={styles.stepper}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: value }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => move(e.nativeEvent.actionName === "increment" ? 1 : -1)}
    >
      {button(-1)}
      <Text style={[styles.time, { color: p.ink }]}>{value}</Text>
      {button(1)}
    </View>
  );
}

function TimeRow({
  icon,
  tint,
  label,
  hint,
  value,
  onChange,
  last,
}: {
  icon: IconName;
  tint: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (t: string) => void;
  last?: boolean;
}) {
  const p = useTheme();
  return (
    <View style={[styles.row, !last && { borderBottomColor: p.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <View style={[styles.rowIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={16} color="white" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { color: p.ink }]}>{label}</Text>
        {hint ? <Text style={[type.footnote, { color: p.ink3 }]}>{hint}</Text> : null}
      </View>
      <TimeStepper value={value} onChange={onChange} label={label} />
    </View>
  );
}

const MARKS = ["0 h", "6 h", "12 h", "18 h", "24 h"];

/** Frise de 24 h : la plage éveillée en corail, la to-do du matin en point vert, et une phrase. */
function DayPreview({ value }: { value: Rhythm }) {
  const p = useTheme();
  const preview = dayPreview(value);
  if (!preview) return null;
  const pct = (x: number) => `${(x * 100).toFixed(2)}%` as const;
  return (
    <View style={[styles.preview, { borderBottomColor: p.line }]} accessible accessibilityLabel={preview.summary}>
      <View style={[styles.track, { backgroundColor: p.surface2 }]}>
        <LinearGradient
          colors={brandGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.span, { left: pct(preview.start), width: pct(preview.end - preview.start) }]}
        />
        <View style={[styles.dot, { left: pct(preview.morning), backgroundColor: p.task, borderColor: p.surface }]} />
      </View>
      <View style={styles.marks}>
        {MARKS.map((m) => (
          <Text key={m} style={[styles.mark, { color: p.ink3 }]}>
            {m}
          </Text>
        ))}
      </View>
      <Text style={[type.footnote, styles.summary, { color: p.ink2 }]}>{preview.summary}</Text>
    </View>
  );
}

/** Les trois heures du rythme, en lignes (à poser dans une carte), sous la frise de la journée. */
export function RhythmFields({ value, onChange }: { value: Rhythm; onChange: (r: Rhythm) => void }) {
  const p = useTheme();
  return (
    <View>
      <DayPreview value={value} />
      <TimeRow icon="sunny" tint="#e9a23b" label="Réveil" value={value.dayStart} onChange={(dayStart) => onChange({ ...value, dayStart })} />
      <TimeRow icon="moon" tint={p.school} label="Coucher" value={value.dayEnd} onChange={(dayEnd) => onChange({ ...value, dayEnd })} />
      <TimeRow
        icon="list"
        tint={p.task}
        label="To-do du matin"
        hint="Elio t'envoie ta journée"
        value={value.morningTime}
        onChange={(morningTime) => onChange({ ...value, morningTime })}
        last
      />
    </View>
  );
}

/** « Elio déplace mes tâches tout seul et me prévient » / « me demande avant ». */
export function MoveModePicker({ value, onChange }: { value: MoveMode; onChange: (m: MoveMode) => void }) {
  return (
    <View style={styles.choices} accessibilityRole="radiogroup">
      <ChoiceCard
        title="Elio déplace tout seul"
        body="Si un imprévu tombe, il recase tes tâches et te prévient."
        selected={value === "auto"}
        onPress={() => onChange("auto")}
      />
      <ChoiceCard
        title="Elio me demande avant"
        body="Il te propose un nouveau créneau et attend ton « oui »."
        selected={value === "ask"}
        onPress={() => onChange("ask")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, minHeight: 60 },
  rowIcon: { width: 30, height: 30, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 6 },
  stepButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  time: { fontSize: 17, fontWeight: "600", fontVariant: ["tabular-nums"], minWidth: 52, textAlign: "center" },
  choices: { gap: 10 },
  preview: { paddingTop: 14, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  track: { height: 12, borderRadius: 6, justifyContent: "center" },
  span: { position: "absolute", top: 0, bottom: 0, borderRadius: 6 },
  dot: { position: "absolute", width: 14, height: 14, borderRadius: 7, borderWidth: 2.5, marginLeft: -7 },
  marks: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  mark: { fontSize: 11, fontWeight: "500", fontVariant: ["tabular-nums"] },
  summary: { marginTop: 8 },
});
