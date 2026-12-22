// Ma série (ELIO-42) : le compteur, les jokers, le mois en cours, les jours de repos et la forme d'Elio.

import * as Haptics from "expo-haptics";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioMascot } from "../../components/ElioMascot";
import { Icon } from "../../components/Icon";
import { Skeleton } from "../../components/Skeleton";
import { ElioForm } from "../../components/streak/ElioForm";
import { OrbitRing } from "../../components/streak/OrbitRing";
import { Card, ErrorBanner, IconButton, SectionLabel } from "../../components/ui";
import { ApiError } from "../../lib/api";
import { useProfile } from "../../lib/profile";
import { daysLabel, formProgress, jokerHint, monthCells, monthName, orbitFill, toggleRestDay, type MonthCell } from "../../lib/streak";
import { useToday } from "../../lib/today";
import type { DayStatus, Streak } from "../../lib/types";
import { font, type, useTheme } from "../../theme";

const WEEK = ["L", "M", "M", "J", "V", "S", "D"];
const WEEK_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const STATUS: Record<DayStatus, string> = { perfect: "journée parfaite", held: "jour tenu", joker: "joker utilisé", missed: "jour manqué" };

function DayCell({ cell }: { cell: MonthCell }) {
  const p = useTheme();
  if (!cell) return <View style={styles.cell} />;
  const { status } = cell;
  const look =
    status === "perfect"
      ? { backgroundColor: p.accent, borderColor: p.accent }
      : status === "held"
        ? { borderColor: p.accent }
        : status === "joker"
          ? { borderColor: p.ink2, borderStyle: "dashed" as const }
          : { borderColor: "transparent" };
  const color = status === "perfect" ? p.onAccent : status === "held" ? p.accent : status === "joker" || cell.today ? p.ink : p.ink3;
  return (
    <View
      style={styles.cell}
      accessible
      accessibilityLabel={[String(cell.day), cell.today ? "aujourd'hui" : null, status ? STATUS[status] : null].filter(Boolean).join(", ")}
    >
      <View style={[styles.day, look]}>
        <Text allowFontScaling={false} style={[type.mono, { color }, status && { fontFamily: font.monoSemibold }]}>
          {cell.day}
        </Text>
      </View>
    </View>
  );
}

function Legend({ status, label }: { status: "perfect" | "held" | "joker"; label: string }) {
  const p = useTheme();
  const look = status === "perfect" ? { backgroundColor: p.accent, borderColor: p.accent } : status === "held" ? { borderColor: p.accent } : { borderColor: p.ink2, borderStyle: "dashed" as const };
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, look]} />
      <Text style={[type.caption, { color: p.ink2 }]}>{label}</Text>
    </View>
  );
}

/** Jours où ne rien cocher ne coûte rien. Chaque changement est enregistré tout de suite. */
function RestDays({ saved, onSaved }: { saved: number[]; onSaved: () => void }) {
  const p = useTheme();
  const { save } = useProfile();
  const [rest, setRest] = useState(saved);
  /** Dernier réglage enregistré, et numéro du dernier appui : un échec ne défait que ce qui a échoué. */
  const confirmed = useRef(saved);
  const presses = useRef(0);
  const press = async (day: number) => {
    const next = toggleRestDay(rest, day);
    if (!next) return Alert.alert("Jours de repos", "Garde au moins un jour actif par semaine.");
    Haptics.selectionAsync();
    setRest(next);
    const n = ++presses.current;
    try {
      await save({ restDays: next });
      confirmed.current = next;
      onSaved();
    } catch (err) {
      if (n === presses.current) setRest(confirmed.current);
      Alert.alert("Jours de repos", err instanceof ApiError ? err.message : "Le réglage n'a pas pu être enregistré.");
    }
  };
  return (
    <Card style={styles.rest}>
      <View style={{ gap: 4 }}>
        <Text style={[type.subhead, { color: p.ink }]}>Jours de repos</Text>
        <Text style={[type.footnote, { color: p.ink2 }]}>Ne rien cocher ces jours-là ne casse pas ta série.</Text>
      </View>
      <View style={styles.restRow}>
        {WEEK.map((letter, i) => {
          const on = rest.includes(i + 1);
          return (
            <Pressable
              key={WEEK_NAMES[i]}
              onPress={() => press(i + 1)}
              style={styles.restHit}
              accessibilityRole="switch"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${WEEK_NAMES[i]}, jour de repos`}
            >
              <View style={[styles.day, on ? { backgroundColor: p.surface2, borderColor: p.ink2 } : { borderColor: p.edge }]}>
                <Text allowFontScaling={false} style={[type.mono, { color: on ? p.ink : p.ink3 }]}>{letter}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

function Content({ streak, onRestSaved }: { streak: Streak; onRestSaved: () => void }) {
  const p = useTheme();
  const { profile } = useProfile();
  const { form } = formProgress(streak.total);
  return (
    <>
      <View style={styles.hero} accessible accessibilityLabel={`${daysLabel(streak.current)} d'affilée. Record : ${daysLabel(streak.best)}.`}>
        <OrbitRing size={132} fill={orbitFill(streak.current)}>
          <ElioMascot size={74} mood={streak.heldToday ? "content" : "repos"} ring={false} />
        </OrbitRing>
        <View style={styles.heroText}>
          <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1} style={[styles.count, { color: p.ink }]}>
            {streak.current}
          </Text>
          <Text style={[type.body, { color: p.ink2 }]}>{streak.current > 1 ? "jours d'affilée" : "jour d'affilée"}</Text>
          <Text style={[type.mono, { color: p.ink3 }]}>Record : {streak.best}</Text>
        </View>
      </View>

      <Card style={styles.joker}>
        <View style={styles.jokerHead}>
          <Text style={[type.subhead, { color: p.ink, flex: 1 }]}>Jokers</Text>
          {Array.from({ length: streak.maxJokers }, (_, i) => (
            <View key={i} style={[styles.jokerDot, i < streak.jokers ? { backgroundColor: p.accent, borderColor: p.accent } : { borderColor: p.ink3, borderStyle: "dashed" }]} />
          ))}
          <Text style={[type.mono, { color: p.accent }]}>{`${streak.jokers} / ${streak.maxJokers}`}</Text>
        </View>
        <Text style={[type.footnote, { color: p.ink2 }]}>{jokerHint(streak)}</Text>
      </Card>

      <View>
        <SectionLabel>{monthName(streak.today)}</SectionLabel>
        <View style={styles.grid}>
          {WEEK.map((d, i) => (
            <View key={WEEK_NAMES[i]} style={styles.weekday} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Text allowFontScaling={false} style={[type.mono, { color: p.ink3, fontSize: 11 }]}>{d}</Text>
            </View>
          ))}
          {monthCells(streak.today, streak.days).map((cell, i) => <DayCell key={i} cell={cell} />)}
        </View>
        <View style={styles.legend}>
          <Legend status="perfect" label="Parfait" />
          <Legend status="held" label="Tenu" />
          <Legend status="joker" label="Joker" />
        </View>
      </View>

      <Card onPress={() => router.push("/streak/evolution")} style={styles.form} accessibilityLabel={`Ton Elio : ${form.name}. ${daysLabel(streak.total)} en tout. Voir son évolution`}>
        <ElioForm level={form.level} size={26} halo={false} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[type.subhead, { color: p.ink }]}>Ton Elio : {form.name}</Text>
          <Text style={[type.footnote, { color: p.ink2 }]}>{streak.total > 1 ? `${streak.total} jours tenus` : `${streak.total} jour tenu`} en tout</Text>
        </View>
        <Icon name="chev" size={18} color={p.ink3} />
      </Card>

      {profile ? <RestDays saved={profile.settings.restDays ?? []} onSaved={onRestSaved} /> : null}
    </>
  );
}

export default function StreakScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { streak, refreshStreak } = useToday();
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    refreshStreak().then(
      () => setError(null),
      (err) => setError(err instanceof ApiError ? err.message : "Impossible de charger ta série."),
    );
  }, [refreshStreak]);
  useFocusEffect(load);

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 }]}
    >
      <View style={styles.top}>
        <IconButton icon="back" label="Retour" onPress={() => router.back()} />
        {streak?.current ? <IconButton icon="share" label="Partager ma série" onPress={() => router.push("/streak/share")} /> : null}
      </View>
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {streak ? <Content streak={streak} onRestSaved={load} /> : error ? null : <Skeleton variant="timeline" />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 20 },
  top: { flexDirection: "row", justifyContent: "space-between" },
  hero: { flexDirection: "row", alignItems: "center", gap: 24 },
  heroText: { flex: 1, gap: 4 },
  count: { fontFamily: font.display, fontSize: 60, lineHeight: 68, letterSpacing: -2 },
  joker: { gap: 8 },
  jokerHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  jokerDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  weekday: { width: `${100 / 7}%`, height: 24, alignItems: "center" },
  cell: { width: `${100 / 7}%`, height: 42, alignItems: "center", justifyContent: "center" },
  day: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 16, marginTop: 10, marginLeft: 2 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
  form: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingLeft: 10 },
  rest: { gap: 12 },
  restRow: { flexDirection: "row", justifyContent: "space-between", marginHorizontal: -4 },
  restHit: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
