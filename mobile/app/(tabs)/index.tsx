// Aujourd'hui : la salutation et la date, l'avancement, les échanges avec Elio et la chronologie du jour.

import { Fragment } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Conversation } from "../../components/Conversation";
import { ElioMark } from "../../components/ElioMark";
import { GoogleCard } from "../../components/GoogleCard";
import { ProgressBar } from "../../components/ProgressBar";
import { Rise } from "../../components/Rise";
import { Skeleton } from "../../components/Skeleton";
import { NowMarker, TimelineRow } from "../../components/TimelineRow";
import { Card, ErrorBanner, Header, SectionLabel } from "../../components/ui";
import { useChat } from "../../lib/chat";
import { frenchDate, greeting, localIsoDate, localTime } from "../../lib/format";
import { buildTimeline, isPast, nowIndex, progress } from "../../lib/timeline";
import { useToday } from "../../lib/today";
import { useNow } from "../../lib/useNow";
import { radius, type, useTheme } from "../../theme";

/** Exemples de phrases pour lancer Elio quand la journée est vide. */
const SUGGESTIONS = [
  "Réviser les maths 2 h cette semaine",
  "Appeler maman demain soir",
  "Sport mardi et jeudi à 18 h",
];

function summary(tasks: number, events: number): string {
  if (!tasks && !events) return "Rien de prévu pour l'instant.";
  const parts = [];
  if (events) parts.push(`${events} rendez-vous`);
  if (tasks) parts.push(`${tasks} tâche${tasks > 1 ? "s" : ""}`);
  return parts.join(" et ");
}

/** Journée vide : Elio se présente et propose des phrases à reprendre dans la zone de saisie. */
function EmptyDay() {
  const p = useTheme();
  const { setDraft } = useChat();
  return (
    <Card style={styles.empty}>
      <ElioMark size={52} />
      <Text style={[type.title, styles.emptyTitle, { color: p.ink }]}>Ta journée est libre</Text>
      <Text style={[type.callout, styles.emptyBody, { color: p.ink2 }]}>
        Dis à Elio ce que tu as à faire : il trouve le bon moment entre tes cours et tes rendez-vous.
      </Text>
      <View style={styles.suggestions}>
        {SUGGESTIONS.map((s) => (
          <Pressable
            key={s}
            onPress={() => setDraft(s)}
            style={({ pressed }) => [styles.suggestion, { backgroundColor: p.surface2 }, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityHint="Préremplit le message pour Elio"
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
  const now = useNow();
  const { plan, error, refreshing, refresh, toggle } = useToday();
  const { messages, thinking } = useChat();

  const items = plan ? buildTimeline(plan) : [];
  const stats = progress(plan?.tasks ?? []);
  const clock = localTime(now);
  const marker = plan ? nowIndex(items, clock, plan.date === localIsoDate(now)) : null;
  // Pas de repère « Maintenant » avant la première ligne ni après la dernière : il n'apporte rien.
  const showMarker = marker !== null && marker > 0 && marker < items.length;

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
      keyboardDismissMode="interactive"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor={p.ink3} />}
    >
      <Header
        eyebrow={greeting(now.getHours())}
        title={frenchDate(plan?.date ?? localIsoDate(now))}
        subtitle={plan ? summary(plan.tasks.length, plan.events.length) : " "}
      />

      {error ? <ErrorBanner message={error} onRetry={() => refresh(true)} /> : null}

      {plan && stats.total > 0 ? <ProgressBar {...stats} /> : null}

      {plan && !plan.googleConnected ? <GoogleCard onDone={() => refresh()} /> : null}

      <Conversation messages={messages} thinking={thinking} />

      {!plan && !error ? (
        <Skeleton variant="timeline" />
      ) : plan && items.length === 0 ? (
        <Rise>
          <EmptyDay />
        </Rise>
      ) : items.length ? (
        <View>
          <SectionLabel>Ta journée</SectionLabel>
          <View style={styles.timeline}>
            {items.map((item, i) => (
              <Fragment key={item.key}>
                {showMarker && i === marker ? <NowMarker time={clock} /> : null}
                <Rise index={i}>
                  <TimelineRow item={item} past={plan?.date === localIsoDate(now) && isPast(item, clock)} onToggle={toggle} />
                </Rise>
              </Fragment>
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  timeline: { gap: 10 },
  empty: { alignItems: "center", paddingVertical: 28, paddingHorizontal: 22, borderRadius: radius },
  emptyTitle: { marginTop: 16, textAlign: "center" },
  emptyBody: { marginTop: 6, textAlign: "center" },
  suggestions: { marginTop: 18, gap: 8, alignSelf: "stretch" },
  suggestion: { borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14 },
});
