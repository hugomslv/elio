// Aujourd'hui (maquette v2) : la salutation, le dernier mot d'Elio, la carte de la to-do (qui ouvre la
// to-do complète, colis et réponses de mail compris), la journée heure par heure et l'accès au Courrier.

import { router } from "expo-router";
import { Fragment } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "../../components/Avatar";
import { DateMarks } from "../../components/DateMarks";
import { useDockSpace } from "../../components/Dock";
import { ElioSays } from "../../components/ElioSays";
import { EmptyDay } from "../../components/EmptyDay";
import { ConnectCard } from "../../components/ConnectCard";
import { useIphone } from "../../lib/iphone";
import { Icon } from "../../components/Icon";
import { ProgressBar } from "../../components/ProgressBar";
import { Rise } from "../../components/Rise";
import { StreakCard } from "../../components/streak/StreakCard";
import { Skeleton } from "../../components/Skeleton";
import { NowMarker, TimelineRow } from "../../components/TimelineRow";
import { Card, ErrorBanner, Eyebrow, SectionLabel, Title } from "../../components/ui";
import { feedsDownText } from "../../lib/calendars";
import { useChat } from "../../lib/chat";
import { addDaysIso } from "../../lib/agenda";
import { frenchShortDate, greeting, localIsoDate, localTime } from "../../lib/format";
import { useGmailAvailable } from "../../lib/google";
import { useProfile } from "../../lib/profile";
import { buildTimeline, isPast, nowIndex } from "../../lib/timeline";
import { buildTodo, mailSummary, todoCount } from "../../lib/todo";
import { useToday } from "../../lib/today";
import { useMail } from "../../lib/useMail";
import { useNow } from "../../lib/useNow";
import { font, type, useTheme } from "../../theme";

function summary(tasks: number, events: number): string {
  if (!tasks && !events) return "Rien de prévu pour l'instant. Dis-moi ce que tu as à faire.";
  const parts = [];
  if (events) parts.push(`${events} rendez-vous`);
  if (tasks) parts.push(`${tasks} tâche${tasks > 1 ? "s" : ""}`);
  return `Aujourd'hui : ${parts.join(" et ")}.`;
}

export default function TodayScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const dockSpace = useDockSpace();
  const now = useNow();
  const { plan, error, refreshing, refresh, toggle, streak } = useToday();
  const feedsDown = feedsDownText(plan);
  const iphone = useIphone();
  const { messages, thinking } = useChat();
  const { profile } = useProfile();
  const { gmail, mail, reload } = useMail();
  const gmailOk = useGmailAvailable();

  const today = localIsoDate(now);
  // Le compteur de la carte suit la to-do complète : tâches, colis et réponses à valider.
  const count = todoCount(plan ? buildTodo(plan.tasks, mail?.parcels ?? [], mail?.drafts ?? [], today) : []);
  // « À placer » vit dans la to-do : la carte reste là tant qu'il y en a, même si la journée est vide.
  const toPlace = plan?.toPlace?.length ?? 0;

  // La journée mêle rendez-vous et tâches ; une tâche se coche ici aussi (via useToday, pour la série).
  const items = plan ? buildTimeline(plan) : [];
  const clock = localTime(now);
  const isToday = plan?.date === today;
  const marker = nowIndex(items, clock, isToday);
  const showMarker = marker !== null && marker > 0 && marker < items.length;

  const lastElio = [...messages].reverse().find((m) => m.from === "elio");
  const mailLine = mailSummary(gmail, mail, today);

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: dockSpace }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            refresh(true);
            reload();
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
      <ElioSays
        text={thinking ? "Elio réfléchit…" : lastElio ? lastElio.text : plan ? summary(plan.tasks.length, plan.events.length) : " "}
        mood={thinking ? "reflechit" : "repos"}
        lines={4}
        onPress={() => router.push("/talk")}
        accessibilityLabel="Parler à Elio"
      />

      {/* Ce qui arrive dans la semaine : fête, jour férié, vacances. */}
      <DateMarks from={today} to={addDaysIso(today, 7)} max={3} />

      {/* Un lien iCal n'a pas répondu (ELIO-38, ELIO-52) : une ligne sobre, la journée reste utilisable. */}
      {feedsDown ? (
        <View style={styles.notice} accessible accessibilityRole="alert">
          <Icon name="school" size={16} color={p.ink3} />
          <Text style={[type.footnote, { color: p.ink3, flex: 1 }]}>{feedsDown}</Text>
        </View>
      ) : null}

      {plan && (iphone.lost || iphone.denied.calendar || !(plan.calendarConnected ?? plan.googleConnected)) ? <ConnectCard onDone={() => refresh()} /> : null}

      {!plan && !error ? (
        <Skeleton variant="timeline" />
      ) : plan && !count.total && !items.length && !toPlace ? (
        <Rise>
          <EmptyDay />
        </Rise>
      ) : plan ? (
        <Card
          onPress={() => router.push("/todo")}
          style={styles.todo}
          accessibilityLabel={count.total ? `Ta to-do : ${count.done} faites sur ${count.total}` : "Ta to-do"}
        >
          <View style={styles.todoHead}>
            <Text style={[type.subhead, { color: p.ink, flex: 1 }]}>To-do du jour</Text>
            {count.total ? <Text style={[type.mono, styles.count, { color: p.accent }]}>{`${count.done} / ${count.total}`}</Text> : null}
            <Icon name="chev" size={18} color={p.ink3} />
          </View>
          {count.total ? <ProgressBar {...count} /> : <Text style={[type.footnote, { color: p.ink3 }]}>Rien à cocher pour l'instant.</Text>}
          {toPlace ? (
            <Text style={[type.footnote, { color: p.ink3 }]}>{`${toPlace} tâche${toPlace > 1 ? "s" : ""} à placer`}</Text>
          ) : null}
        </Card>
      ) : null}

      {streak ? <StreakCard streak={streak} openTasks={plan?.tasks.filter((t) => !t.done).length ?? 0} /> : null}

      {items.length ? (
        <View style={styles.section}>
          <SectionLabel>Ta journée</SectionLabel>
          <View style={styles.timeline}>
            {items.map((item, i) => (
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

      {/* Courrier : seulement si Gmail est en service. */}
      {gmail || gmailOk ? (
        <Card onPress={() => router.push("/mail")} style={styles.mail} accessibilityLabel={`Courrier : ${mailLine}`}>
          <Icon name="mail" size={20} color={p.ink2} />
          <Text style={[type.subhead, styles.mailText, { color: p.ink }]} numberOfLines={1}>
            {mailLine}
          </Text>
          <Icon name="chev" size={18} color={p.ink3} />
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 2 },
  headerText: { flex: 1, gap: 9 },
  notice: { flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 2 },
  todo: { gap: 12, paddingVertical: 14, paddingHorizontal: 16 },
  todoHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  count: { fontFamily: font.monoSemibold },
  section: { marginTop: 4 },
  timeline: { gap: 8 },
  mail: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, marginTop: 4 },
  mailText: { flex: 1, fontFamily: font.medium },
});
