// Section « À placer » de l'écran Aujourd'hui (ELIO-41) : les tâches qu'Elio n'a pas pu mettre dans
// l'agenda (aucun créneau libre, ou aucun agenda relié). Repliable, visible seulement s'il y en a.

import * as Haptics from "expo-haptics";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { api, ApiError } from "../lib/api";
import { toPlaceMeta, visibleToPlace } from "../lib/toPlace";
import { useToday } from "../lib/today";
import type { ToPlaceTask } from "../lib/types";
import { type, useTheme } from "../theme";
import { CheckCircle } from "./CheckCircle";
import { Icon } from "./Icon";
import { Card, SectionLabel } from "./ui";

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

export function ToPlaceSection({ today }: { today: string }) {
  const p = useTheme();
  const { plan, refresh } = useToday();
  const [open, setOpen] = useState(true);
  /** Tâches cochées ou supprimées à l'instant, retirées sans attendre le serveur. */
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [placing, setPlacing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const items = visibleToPlace(plan?.toPlace, hidden);
  if (!items.length) return null;

  const hide = (id: string, on: boolean) =>
    setHidden((h) => {
      const next = new Set(h);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const done = (t: ToPlaceTask) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    hide(t.id, true);
    api
      .setTaskDone(t.id, true)
      .then(() => refresh())
      .catch((err) => {
        hide(t.id, false);
        Alert.alert("À placer", errorText(err, "La tâche n'a pas pu être cochée. Réessaie."));
      });
  };

  const place = async (t: ToPlaceTask) => {
    setPlacing(t.id);
    setNotice(null);
    try {
      const res = await api.placeTask(t.id);
      setNotice(res.message);
      if (res.placed) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        await refresh();
      }
    } catch (err) {
      Alert.alert("À placer", errorText(err, "Elio n'a pas pu chercher de créneau. Réessaie."));
    } finally {
      setPlacing(null);
    }
  };

  const remove = (t: ToPlaceTask) =>
    Alert.alert("Supprimer la tâche ?", `« ${t.title} » sera supprimée.`, [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer",
        style: "destructive",
        onPress: () => {
          hide(t.id, true);
          api.deleteTask(t.id).catch((err) => {
            hide(t.id, false);
            Alert.alert("À placer", errorText(err, "La tâche n'a pas pu être supprimée."));
          });
        },
      },
    ]);

  return (
    <View style={styles.section}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => pressed && { opacity: 0.7 }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`À placer, ${items.length} tâche${items.length > 1 ? "s" : ""}`}
      >
        <SectionLabel
          right={
            <View style={styles.headerRight}>
              <Text style={[type.mono, { color: p.accent, fontSize: 15 }]}>{items.length}</Text>
              <Icon name="down" size={14} color={p.ink3} style={open ? styles.flip : undefined} />
            </View>
          }
        >
          À placer
        </SectionLabel>
      </Pressable>
      {open ? (
        <>
          <Card style={styles.card}>
            {items.map((t, i) => (
              <View key={t.id} style={[styles.row, i < items.length - 1 && { borderBottomColor: p.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                <Pressable onPress={() => done(t)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: false }} accessibilityLabel={`${t.title}, marquer comme fait`}>
                  <CheckCircle checked={false} />
                </Pressable>
                <View style={styles.body}>
                  <Text style={[type.todo, { color: p.ink }]}>{t.title}</Text>
                  <Text style={[type.mono, { color: p.ink3 }]}>{toPlaceMeta(t, today)}</Text>
                  <Pressable
                    onPress={() => place(t)}
                    disabled={placing !== null}
                    hitSlop={6}
                    style={({ pressed }) => [styles.placeButton, { borderColor: p.accentEdge, backgroundColor: p.accentSoft }, pressed && { opacity: 0.7 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Trouve-moi un créneau pour ${t.title}`}
                  >
                    {placing === t.id ? <ActivityIndicator size="small" color={p.accent} /> : <Icon name="clock" size={14} color={p.accent} />}
                    <Text style={[type.caption, { color: p.accent }]}>Trouve-moi un créneau</Text>
                  </Pressable>
                </View>
                <Pressable onPress={() => remove(t)} hitSlop={8} style={({ pressed }) => pressed && { opacity: 0.7 }} accessibilityRole="button" accessibilityLabel={`Supprimer ${t.title}`}>
                  <Icon name="trash" size={18} color={p.ink3} />
                </Pressable>
              </View>
            ))}
          </Card>
          {notice ? <Text style={[type.footnote, styles.notice, { color: p.ink2 }]}>{notice}</Text> : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 28 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  flip: { transform: [{ rotate: "180deg" }] },
  card: { paddingVertical: 2, paddingHorizontal: 18, marginTop: 12 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 14, paddingVertical: 14 },
  body: { flex: 1, gap: 4 },
  placeButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    marginTop: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  notice: { marginTop: 10, marginLeft: 2 },
});
