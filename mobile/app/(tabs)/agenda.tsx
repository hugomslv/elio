// Agenda (maquette v2) : la semaine en grille (violet = cours, cyan = tâches, gris = le reste)
// ou un jour en liste. Données : GET /api/agenda (Google Agenda, HyperPlanning et tâches d'Elio).

import { router, useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDockSpace } from "../../components/Dock";
import { Icon } from "../../components/Icon";
import { Skeleton } from "../../components/Skeleton";
import { kindColor, TimelineRow } from "../../components/TimelineRow";
import { Card, EmptyState, ErrorBanner, Eyebrow, IconButton, Title } from "../../components/ui";
import {
  addDaysIso,
  assignLanes,
  blockFrame,
  dayHeader,
  endHours,
  hourWindow,
  isoWeek,
  mondayOf,
  shortDay,
  toHours,
  weekLabel,
  type Agenda,
  type AgendaDay,
} from "../../lib/agenda";
import { api, ApiError } from "../../lib/api";
import { localIsoDate, localTime } from "../../lib/format";
import { useProfile } from "../../lib/profile";
import { buildTimeline, isPast } from "../../lib/timeline";
import { useToday } from "../../lib/today";
import { font, glass, type, useTheme } from "../../theme";

const HOUR = 24;

/** Sélecteur Jour / Semaine. */
function Segmented({ value, onChange }: { value: "day" | "week"; onChange: (v: "day" | "week") => void }) {
  const p = useTheme();
  return (
    <View style={[styles.segmented, glass(p)]} accessibilityRole="tablist">
      {(["day", "week"] as const).map((v) => {
        const on = v === value;
        return (
          <Pressable
            key={v}
            onPress={() => onChange(v)}
            style={[styles.segment, on && { backgroundColor: p.surface2 }]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Text style={[type.footnote, { color: on ? p.ink : p.ink2, fontFamily: on ? font.semibold : font.medium }]}>
              {v === "day" ? "Jour" : "Semaine"}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** La semaine en grille : une colonne par jour ; toucher un jour l'ouvre en liste. */
function WeekGrid({ days, today, onPickDay }: { days: AgendaDay[]; today: string; onPickDay: (date: string) => void }) {
  const p = useTheme();
  const win = hourWindow(days);
  const height = (win.to - win.from) * HOUR;
  const hours: number[] = [];
  for (let h = win.from; h < win.to; h += 2) hours.push(h);

  return (
    <View style={styles.grid}>
      <View style={[styles.hours, { height }]}>
        {hours.map((h) => (
          <Text key={h} style={[styles.hour, { top: (h - win.from) * HOUR - 5, color: p.ink3 }]}>
            {h}h
          </Text>
        ))}
      </View>
      {days.map((d) => {
        const head = dayHeader(d.date);
        const isToday = d.date === today;
        // Ce qui se chevauche se partage la largeur de la colonne.
        const blocks = assignLanes([
          ...d.events.map((e, i) => ({ key: `e${i}`, title: e.title, time: e.time, start: toHours(e.time), end: endHours(e), color: kindColor(e.kind, p) })),
          ...d.tasks.map((t) => ({ key: `t${t.id}`, title: t.title, time: t.time, start: toHours(t.time), end: endHours(t), color: p.task })),
        ]);
        const count = d.events.length + d.tasks.length;
        return (
          <Pressable
            key={d.date}
            onPress={() => onPickDay(d.date)}
            style={styles.col}
            accessibilityRole="button"
            accessibilityLabel={`${shortDay(d.date)} : ${count ? `${count} élément${count > 1 ? "s" : ""}` : "rien de prévu"}`}
          >
            <View style={styles.colHead}>
              <Text style={[styles.colLetter, { color: p.ink3 }]}>{head.letter}</Text>
              <View style={[styles.colDay, isToday && { backgroundColor: p.accent }]}>
                <Text style={[styles.colDayText, { color: isToday ? p.onAccent : p.ink }]}>{head.day}</Text>
              </View>
            </View>
            <View style={[styles.colBody, { height, borderLeftColor: p.line }]}>
              {blocks.map((b) => {
                const f = blockFrame(b.time, b.end, win, HOUR);
                return (
                  <View
                    key={b.key}
                    style={[
                      styles.block,
                      {
                        top: f.top,
                        height: f.height - 3,
                        left: `${(b.lane / b.lanes) * 100}%`,
                        width: `${100 / b.lanes}%`,
                        backgroundColor: `${b.color}22`,
                        borderColor: `${b.color}55`,
                      },
                    ]}
                  >
                    <Text style={[styles.blockText, { color: b.color === p.neutral ? p.ink2 : b.color }]} numberOfLines={b.lanes > 1 ? 1 : Math.max(1, Math.floor(f.height / 12))}>
                      {b.title}
                    </Text>
                  </View>
                );
              })}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function AgendaScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const dockSpace = useDockSpace();
  const { profile } = useProfile();
  const { refresh: refreshToday } = useToday();
  const today = localIsoDate();
  const [view, setView] = useState<"day" | "week">("week");
  const [monday, setMonday] = useState(() => mondayOf(today));
  const [selected, setSelected] = useState(today);
  const [data, setData] = useState<Agenda | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const requested = useRef(monday);

  const load = useCallback(
    async (pull = false) => {
      requested.current = monday;
      if (pull) setRefreshing(true);
      try {
        const next = await api.agenda(monday, 7);
        // Une réponse d'une semaine qu'on a déjà quittée ne remplace pas la semaine affichée.
        if (requested.current === monday) setData(next);
        setError(null);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "Impossible de charger ton agenda.");
      } finally {
        setRefreshing(false);
      }
    },
    [monday],
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  // Changement de semaine : on efface l'ancienne pour ne pas la montrer sous le nouveau titre.
  useEffect(() => setData(null), [monday]);

  const shiftWeek = (n: number) => {
    Haptics.selectionAsync();
    setMonday((m) => addDaysIso(m, 7 * n));
    setSelected((s) => addDaysIso(s, 7 * n));
  };
  const shiftDay = (n: number) => {
    const next = addDaysIso(selected, n);
    setSelected(next);
    if (mondayOf(next) !== monday) setMonday(mondayOf(next));
  };

  const toggle = (id: string, done: boolean) => {
    const patch = (d: Agenda | null, value: boolean): Agenda | null =>
      d && { ...d, days: d.days.map((x) => ({ ...x, tasks: x.tasks.map((t) => (t.id === id ? { ...t, done: value } : t)) })) };
    setData((d) => patch(d, done));
    if (done) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    api
      .setTaskDone(id, done)
      .then(() => refreshToday())
      .catch(() => {
        // Échec : on remet la case dans son état d'origine.
        setData((d) => patch(d, !done));
        setError("La tâche n'a pas pu être mise à jour. Réessaie.");
      });
  };

  const day = data?.days.find((d) => d.date === selected);
  const items = day ? buildTimeline(day) : [];
  const clock = localTime();
  const sources = [profile?.googleConnected ? "Google" : null, profile?.hyperplanningConnected ? "HyperPlanning" : null].filter(Boolean);

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: dockSpace }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={p.ink3} />}
    >
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Eyebrow>{view === "week" ? `Semaine ${isoWeek(monday)}` : selected === today ? "Aujourd'hui" : "Jour"}</Eyebrow>
          <Title size={24}>{view === "week" ? weekLabel(monday) : shortDay(selected)}</Title>
        </View>
        <Segmented value={view} onChange={setView} />
      </View>

      <View style={styles.nav}>
        <IconButton icon="back" label={view === "week" ? "Semaine précédente" : "Jour précédent"} size={36} onPress={() => (view === "week" ? shiftWeek(-1) : shiftDay(-1))} />
        {sources.length ? (
          <View style={styles.sync}>
            <Icon name="check" size={14} color={p.accent} strokeWidth={2.4} />
            <Text style={[type.footnote, { color: p.ink2 }]} numberOfLines={1}>
              Synchro {sources.join(" · ")}
            </Text>
          </View>
        ) : (
          <Pressable onPress={() => router.push("/settings")} style={styles.sync} accessibilityRole="link">
            <Icon name="link" size={14} color={p.accent} />
            <Text style={[type.footnote, { color: p.accent }]}>Connecter un agenda</Text>
          </Pressable>
        )}
        <IconButton icon="chev" label={view === "week" ? "Semaine suivante" : "Jour suivant"} size={36} onPress={() => (view === "week" ? shiftWeek(1) : shiftDay(1))} />
      </View>

      {error ? <ErrorBanner message={error} onRetry={() => load(true)} /> : null}

      {!data && !error ? (
        <Skeleton variant="timeline" rows={4} />
      ) : data && view === "week" ? (
        <>
          <WeekGrid
            days={data.days}
            today={today}
            onPickDay={(date) => {
              setSelected(date);
              setView("day");
            }}
          />
          <View style={styles.legend}>
            {[
              [p.school, "Cours"],
              [p.task, "Tâches"],
              [p.neutral, "Le reste"],
            ].map(([c, l]) => (
              <View key={l} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: c }]} />
                <Text style={[type.caption, { color: p.ink2 }]}>{l}</Text>
              </View>
            ))}
          </View>
        </>
      ) : data && items.length ? (
        <View style={styles.list}>
          {items.map((item) => (
            <TimelineRow key={item.key} item={item} past={selected === today && isPast(item, clock)} onToggle={toggle} />
          ))}
        </View>
      ) : data ? (
        <EmptyState icon="cal" title="Journée libre" body="Rien de prévu ce jour-là. Dis à Elio ce que tu veux y caser." />
      ) : null}

      {data && view === "day" && selected !== today ? (
        <Card
          onPress={() => {
            setSelected(today);
            setMonday(mondayOf(today));
          }}
          style={styles.back}
          accessibilityLabel="Revenir à aujourd'hui">
          <Icon name="sun" size={18} color={p.accent} />
          <Text style={[type.subhead, { color: p.ink, flex: 1 }]}>Revenir à aujourd'hui</Text>
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4 },
  headerText: { flex: 1, gap: 9 },
  segmented: { flexDirection: "row", height: 36, padding: 3, borderRadius: 18 },
  segment: { paddingHorizontal: 12, borderRadius: 15, justifyContent: "center" },
  nav: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16, marginBottom: 16 },
  sync: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  grid: { flexDirection: "row", gap: 3 },
  hours: { width: 26, marginTop: 52 },
  hour: { position: "absolute", fontFamily: font.mono, fontSize: 9.5 },
  col: { flex: 1, minWidth: 0 },
  colHead: { height: 52, alignItems: "center", gap: 5 },
  colLetter: { fontFamily: font.mono, fontSize: 11 },
  colDay: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  colDayText: { fontFamily: font.monoSemibold, fontSize: 13 },
  colBody: { position: "relative", borderLeftWidth: StyleSheet.hairlineWidth },
  block: { position: "absolute", marginHorizontal: 1, borderRadius: 8, borderWidth: 1, paddingHorizontal: 3, paddingVertical: 4, overflow: "hidden" },
  blockText: { fontFamily: font.semibold, fontSize: 9.5, lineHeight: 11 },
  legend: { flexDirection: "row", gap: 16, marginTop: 14, paddingHorizontal: 4 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  list: { gap: 8 },
  back: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16 },
});
