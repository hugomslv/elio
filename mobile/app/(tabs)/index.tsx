// Aujourd'hui : la date, l'avancement, les échanges avec Elio et la chronologie du jour.

import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Conversation } from "../../components/Conversation";
import { GoogleCard } from "../../components/GoogleCard";
import { ProgressBar } from "../../components/ProgressBar";
import { Rise } from "../../components/Rise";
import { TimelineRow } from "../../components/TimelineRow";
import { EmptyState, ErrorBanner, Header, SectionLabel } from "../../components/ui";
import { useChat } from "../../lib/chat";
import { frenchDate, localIsoDate } from "../../lib/format";
import { buildTimeline, progress } from "../../lib/timeline";
import { useToday } from "../../lib/today";
import { useTheme } from "../../theme";

function summary(tasks: number, events: number): string {
  if (!tasks && !events) return "Journée libre pour l'instant.";
  const parts = [];
  if (events) parts.push(`${events} rendez-vous`);
  if (tasks) parts.push(`${tasks} tâche${tasks > 1 ? "s" : ""}`);
  return parts.join(" et ");
}

export default function TodayScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { plan, error, refreshing, refresh, toggle } = useToday();
  const { messages, thinking } = useChat();

  const items = plan ? buildTimeline(plan) : [];
  const stats = progress(plan?.tasks ?? []);

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 20 }]}
      keyboardDismissMode="interactive"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh(true)} tintColor={p.ink3} />}
    >
      <Header
        eyebrow="Aujourd'hui"
        title={frenchDate(plan?.date ?? localIsoDate())}
        subtitle={plan ? summary(plan.tasks.length, plan.events.length) : undefined}
      />

      {error ? <ErrorBanner message={error} onRetry={() => refresh(true)} /> : null}

      {plan && stats.total > 0 ? <ProgressBar {...stats} /> : null}

      {plan && !plan.googleConnected ? <GoogleCard onDone={() => refresh()} /> : null}

      <Conversation messages={messages} thinking={thinking} />

      {!plan && !error ? (
        <ActivityIndicator color={p.ink3} style={styles.loader} />
      ) : plan && items.length === 0 ? (
        <EmptyState
          icon="sparkles-outline"
          title="Rien de prévu aujourd'hui"
          body="Dis à Elio ce que tu as à faire, il trouve le bon moment."
        />
      ) : items.length ? (
        <View>
          <SectionLabel>Ta journée</SectionLabel>
          <View style={styles.timeline}>
            {items.map((item, i) => (
              <Rise key={item.key} index={i}>
                <TimelineRow item={item} onToggle={toggle} />
              </Rise>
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
  loader: { marginTop: 40 },
});
