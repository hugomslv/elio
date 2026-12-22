// La série s'est arrêtée (ELIO-42) : pas de reproche. Ce qui reste, et la tâche la plus courte pour repartir.

import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioForm } from "../../components/streak/ElioForm";
import { Button, Card, Divider, Title } from "../../components/ui";
import { formatDuration } from "../../lib/format";
import { daysLabel, easiestTask, formProgress } from "../../lib/streak";
import { useToday } from "../../lib/today";
import { type, useTheme } from "../../theme";

export default function RestartScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { streak: live, plan } = useToday();
  // Figée à l'ouverture : la série peut se relire pendant que l'écran est affiché.
  const [streak] = useState(live);
  const { form } = formProgress(streak?.total ?? 0);
  const task = plan ? easiestTask(plan.tasks) : null;
  const facts: [string, string][] = [
    ["Ton Elio", form.name],
    ["Jours tenus", String(streak?.total ?? 0)],
    ["Ton record", daysLabel(streak?.best ?? 0)],
  ];

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 16 }]}
    >
      <View style={styles.middle}>
        <ElioForm level={form.level} size={120} style={styles.elio} />
        <View style={styles.text}>
          <Title size={26} style={styles.center}>On repart ensemble ?</Title>
          <Text style={[type.callout, styles.center, { color: p.ink2 }]}>
            {streak?.broken ? `Ta série s'est arrêtée à ${daysLabel(streak.broken.length)}. ` : ""}Tout le reste est toujours là.
          </Text>
        </View>
        <Card style={styles.facts}>
          {facts.map(([label, value], i) => (
            <View key={label}>
              {i ? <Divider /> : null}
              <View style={styles.fact}>
                <Text style={[type.callout, { color: p.ink2, flex: 1 }]}>{label}</Text>
                <Text style={[type.mono, { color: p.ink, fontSize: 15 }]}>{value}</Text>
              </View>
            </View>
          ))}
        </Card>
      </View>
      {task ? (
        <Card style={styles.task}>
          <Text style={[type.headline, { color: p.ink }]}>{task.title}</Text>
          <Text style={[type.footnote, { color: p.ink2 }]}>La plus courte de ta journée, {formatDuration(task.durationMin)}</Text>
        </Card>
      ) : null}
      <Button label={task ? "Commencer par celle-là" : "C'est reparti"} onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 20, gap: 16 },
  middle: { flex: 1, justifyContent: "center", gap: 20 },
  elio: { alignSelf: "center", marginBottom: -30 },
  text: { alignItems: "center", gap: 12 },
  center: { textAlign: "center" },
  facts: { paddingVertical: 4 },
  fact: { flexDirection: "row", alignItems: "center", minHeight: 44 },
  task: { gap: 4 },
});
