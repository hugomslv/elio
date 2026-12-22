// Aujourd'hui (maquette v2) : la salutation, le dernier mot d'Elio, la to-do (cœur de l'app, avec
// les colis et les réponses de mail), puis les rendez-vous du jour et l'accès au Courrier.

import * as Haptics from "expo-haptics";
import { router, useFocusEffect } from "expo-router";
import { Fragment, useCallback, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "../../components/Avatar";
import { CheckCircle } from "../../components/CheckCircle";
import { useDockSpace } from "../../components/Dock";
import { GoogleCard } from "../../components/GoogleCard";
import { Icon } from "../../components/Icon";
import { ElioMascot } from "../../components/ElioMascot";
import { ProgressBar } from "../../components/ProgressBar";
import { Rise } from "../../components/Rise";
import { StreakCard } from "../../components/streak/StreakCard";
import { Skeleton } from "../../components/Skeleton";
import { NowMarker, TimelineRow } from "../../components/TimelineRow";
import { ToPlaceSection } from "../../components/ToPlaceSection";
import { Card, ErrorBanner, Eyebrow, SectionLabel, Title } from "../../components/ui";
import { api, ApiError } from "../../lib/api";
import { useChat } from "../../lib/chat";
import { countLabel } from "../../lib/mailFormat";
import { frenchShortDate, greeting, localIsoDate, localTime } from "../../lib/format";
import { useProfile } from "../../lib/profile";
import { buildTimeline, isPast, nowIndex } from "../../lib/timeline";
import { buildTodo, todoCount, type TodoItem } from "../../lib/todo";
import { useToday } from "../../lib/today";
import type { MailOverview } from "../../lib/types";
import { useNow } from "../../lib/useNow";
import { type, useTheme } from "../../theme";

/** Exemples de phrases pour lancer Elio quand la journée est vide. */
const SUGGESTIONS = ["Réviser les maths 2 h cette semaine", "Appeler maman demain soir", "Sport mardi et jeudi à 18 h"];

function summary(tasks: number, events: number): string {
  if (!tasks && !events) return "Rien de prévu pour l'instant. Dis-moi ce que tu as à faire.";
  const parts = [];
  if (events) parts.push(`${events} rendez-vous`);
  if (tasks) parts.push(`${tasks} tâche${tasks > 1 ? "s" : ""}`);
  return `Aujourd'hui : ${parts.join(" et ")}.`;
}

/** Une ligne de la to-do : grande, lisible, cochable d'un tap. */
function TodoRow({ item, last, onPress }: { item: TodoItem; last: boolean; onPress: (item: TodoItem) => void }) {
  const p = useTheme();
  const label =
    item.kind === "task"
      ? `${item.title}, ${item.right}`
      : item.kind === "parcel"
        ? `${item.title}, ${item.right}. Touche pour le marquer comme reçu`
        : `${item.title}. Ouvre le courrier`;
  return (
    <Pressable
      onPress={() => onPress(item)}
      style={({ pressed }) => [styles.todoRow, !last && { borderBottomColor: p.line, borderBottomWidth: StyleSheet.hairlineWidth }, pressed && { opacity: 0.7 }]}
      accessibilityRole={item.kind === "draft" ? "button" : "checkbox"}
      accessibilityState={item.kind === "draft" ? undefined : { checked: item.done }}
      accessibilityLabel={label}
    >
      {item.kind === "draft" ? (
        <View style={[styles.mailDot, { borderColor: p.ink3 }]}>
          <Icon name="mail" size={14} color={p.ink2} />
        </View>
      ) : (
        <CheckCircle checked={item.done} />
      )}
      <Text style={[type.todo, styles.todoText, { color: item.done ? p.ink3 : p.ink }, item.done && styles.struck]}>{item.title}</Text>
      {item.kind === "parcel" ? <Icon name="box" size={18} color={p.ink2} /> : null}
      {item.right && item.kind !== "draft" ? <Text style={[type.mono, { color: p.ink3 }]}>{item.right}</Text> : null}
      {item.kind === "draft" ? <Icon name="chev" size={18} color={p.ink3} /> : null}
    </Pressable>
  );
}

/** Journée vide : des phrases à dire à Elio. */
function EmptyDay() {
  const p = useTheme();
  const { setDraft } = useChat();
  return (
    <Card style={styles.empty}>
      <Text style={[type.headline, { color: p.ink }]}>Ta to-do est vide</Text>
      <Text style={[type.callout, { color: p.ink2, marginTop: 4 }]}>
        Dis à Elio ce que tu as à faire : il trouve le bon moment entre tes cours et tes rendez-vous.
      </Text>
      <View style={styles.suggestions}>
        {SUGGESTIONS.map((s) => (
          <Pressable
            key={s}
            onPress={() => {
              setDraft(s);
              router.push("/talk");
            }}
            style={({ pressed }) => [styles.suggestion, { borderColor: p.edge }, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityHint="Ouvre Parler avec cette phrase"
          >
            <Text style={[type.footnote, { color: p.ink }]}>« {s} »</Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

export default function TodayScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const dockSpace = useDockSpace();
  const now = useNow();
  const { plan, error, refreshing, refresh, toggle, streak } = useToday();
  const { messages, thinking } = useChat();
  const { profile } = useProfile();
  const [mail, setMail] = useState<MailOverview | null>(null);
  const gmail = !!profile?.gmailConnected;

  // Colis et réponses à valider rejoignent la to-do quand Gmail est connecté.
  const loadMail = useCallback(() => {
    if (!gmail) return setMail(null);
    api
      .mail()
      .then(setMail)
      .catch(() => undefined); // le courrier est un plus : la to-do reste utilisable sans lui
  }, [gmail]);
  useFocusEffect(loadMail);

  const today = localIsoDate(now);
  const todo = plan ? buildTodo(plan.tasks, mail?.parcels ?? [], mail?.drafts ?? [], today) : [];
  const count = todoCount(todo);

  const events = plan ? buildTimeline({ events: plan.events, tasks: [] }) : [];
  const clock = localTime(now);
  const isToday = plan?.date === today;
  const marker = nowIndex(events, clock, isToday);
  const showMarker = marker !== null && marker > 0 && marker < events.length;

  const lastElio = [...messages].reverse().find((m) => m.from === "elio");

  const press = (item: TodoItem) => {
    if (item.kind === "task") return toggle(item.id, !item.done);
    if (item.kind === "draft") return router.push("/mail");
    // Colis : « reçu » le retire de la to-do (et du Courrier).
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setMail((m) => (m ? { ...m, parcels: m.parcels.filter((x) => x.id !== item.id) } : m));
    api.parcelReceived(item.id).catch((err) => {
      Alert.alert("Colis", err instanceof ApiError ? err.message : "Le colis n'a pas pu être rangé.");
      loadMail();
    });
  };

  const mailLine = !gmail
    ? "Connecte Gmail : colis et mails dans ta to-do"
    : mail
      ? [mail.drafts.length ? countLabel(mail.drafts.length, "réponse à valider", "réponses à valider") : null,
          mail.parcels.length ? countLabel(mail.parcels.length, "colis", "colis") : null]
          .filter(Boolean)
          .join(" · ") || "Rien d'important"
      : "Mails et colis";

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: dockSpace }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            refresh(true);
            loadMail();
          }}
          tintColor={p.ink3}
        />
      }
    >
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Eyebrow>{profile?.firstName ? `${greeting(now.getHours())} ${profile.firstName}` : greeting(now.getHours())}</Eyebrow>
          <Title>{frenchShortDate(plan?.date ?? today)}</Title>
        </View>
        <Pressable
          onPress={() => router.push("/settings")}
          hitSlop={6}
          style={({ pressed }) => pressed && { opacity: 0.7 }}
          accessibilityRole="button"
          accessibilityLabel="Réglages"
        >
          <Avatar name={profile?.firstName || "?"} size={44} highlight />
        </Pressable>
      </View>

      {error ? <ErrorBanner message={error} onRetry={() => refresh(true)} /> : null}

      {/* Le dernier mot d'Elio ; un tap rouvre la conversation. */}
      <Card onPress={() => router.push("/talk")} style={styles.elio} accessibilityLabel="Parler à Elio">
        <ElioMascot size={30} mood={thinking ? "reflechit" : "repos"} />
        <Text style={[type.callout, { color: p.ink2, flex: 1 }]} numberOfLines={4}>
          {thinking ? "Elio réfléchit…" : lastElio ? lastElio.text : plan ? summary(plan.tasks.length, plan.events.length) : " "}
        </Text>
      </Card>

      {plan && !plan.googleConnected ? <GoogleCard onDone={() => refresh()} /> : null}

      {streak ? <StreakCard streak={streak} openTasks={plan?.tasks.filter((t) => !t.done).length ?? 0} /> : null}

      <SectionLabel
        right={count.total ? <Text style={[type.mono, { color: p.accent, fontSize: 15 }]}>{`${count.done} / ${count.total}`}</Text> : undefined}
      >
        Ta to-do
      </SectionLabel>
      {!plan && !error ? (
        <Skeleton variant="timeline" />
      ) : plan && !todo.length ? (
        <Rise>
          <EmptyDay />
        </Rise>
      ) : todo.length ? (
        <>
          <ProgressBar {...count} />
          <Card style={styles.todo}>
            {todo.map((item, i) => (
              <TodoRow key={item.key} item={item} last={i === todo.length - 1} onPress={press} />
            ))}
          </Card>
          <View style={styles.rollover}>
            <Icon name="moon" size={16} color={p.ink3} />
            <Text style={[type.footnote, { color: p.ink3, flex: 1 }]}>Ce qui n'est pas coché passe à demain, tout seul.</Text>
          </View>
        </>
      ) : null}

      {/* Tâches sans créneau (ELIO-41) : visibles seulement s'il y en a. */}
      <ToPlaceSection today={today} />

      {events.length ? (
        <View style={styles.section}>
          <SectionLabel>Ta journée</SectionLabel>
          <View style={styles.timeline}>
            {events.map((item, i) => (
              <Fragment key={item.key}>
                {showMarker && i === marker ? <NowMarker time={clock} /> : null}
                <Rise index={i}>
                  <TimelineRow item={item} past={isToday && isPast(item, clock)} onToggle={toggle} />
                </Rise>
              </Fragment>
            ))}
          </View>
        </View>
      ) : null}

      <Card onPress={() => router.push("/mail")} style={styles.mail} accessibilityLabel={`Courrier : ${mailLine}`}>
        <Icon name="mail" size={20} color={p.ink2} />
        <View style={{ flex: 1 }}>
          <Text style={[type.subhead, { color: p.ink }]}>Courrier</Text>
          <Text style={[type.footnote, { color: p.ink3 }]}>{mailLine}</Text>
        </View>
        <Icon name="chev" size={18} color={p.ink3} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20 },
  header: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 20 },
  headerText: { flex: 1, gap: 9 },
  elio: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 22 },
  todo: { paddingVertical: 2, paddingHorizontal: 18, marginTop: 12 },
  todoRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingVertical: 10 },
  todoText: { flex: 1 },
  struck: { textDecorationLine: "line-through" },
  mailDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  rollover: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, marginLeft: 2 },
  section: { marginTop: 28 },
  timeline: { gap: 8 },
  mail: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 24, paddingVertical: 13 },
  empty: { paddingVertical: 20 },
  suggestions: { marginTop: 16, gap: 8 },
  suggestion: { borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 14 },
});
