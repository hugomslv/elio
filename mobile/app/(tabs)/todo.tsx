// Ta to-do (maquette « Todo v2 ») : le cœur de l'app. Les tâches du jour, les colis qui arrivent et les
// réponses de mail à valider, en grandes lignes cochables d'un tap. Ouverte depuis la carte d'Aujourd'hui.

import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckCircle } from "../../components/CheckCircle";
import { useDockSpace } from "../../components/Dock";
import { EmptyDay } from "../../components/EmptyDay";
import { Icon } from "../../components/Icon";
import { Rise } from "../../components/Rise";
import { Skeleton } from "../../components/Skeleton";
import { ToPlaceSection } from "../../components/ToPlaceSection";
import { Card, ErrorBanner, Eyebrow, IconButton, Title } from "../../components/ui";
import { api, ApiError } from "../../lib/api";
import { frenchShortDate, localIsoDate } from "../../lib/format";
import { buildTodo, todoCount, type TodoItem } from "../../lib/todo";
import { useToday } from "../../lib/today";
import { useMail } from "../../lib/useMail";
import { useNow } from "../../lib/useNow";
import { WIDGET_AVAILABLE } from "../../lib/widget";
import { font, glass, type, useTheme } from "../../theme";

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
      style={({ pressed }) => [styles.row, !last && { borderBottomColor: p.line, borderBottomWidth: StyleSheet.hairlineWidth }, pressed && { opacity: 0.7 }]}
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
      <Text style={[type.todo, styles.text, { color: item.done ? p.ink3 : p.ink }, item.done && styles.struck]}>{item.title}</Text>
      {item.kind === "parcel" ? <Icon name="box" size={18} color={p.ink2} /> : null}
      {item.right && item.kind !== "draft" ? <Text style={[type.mono, { color: p.ink3 }]}>{item.right}</Text> : null}
      {item.kind === "draft" ? <Icon name="chev" size={18} color={p.ink3} /> : null}
    </Pressable>
  );
}

/** Le widget vit sur l'écran d'accueil : on explique comment l'y poser. */
function addWidget() {
  Alert.alert(
    "Widget To-do du jour",
    WIDGET_AVAILABLE
      ? "Sur l'écran d'accueil, appuie longuement sur le fond, touche «\u00a0Modifier\u00a0» puis «\u00a0Ajouter un widget\u00a0» et choisis Elio."
      : "Le widget s'ajoute depuis l'écran d'accueil avec la version App Store d'Elio. Il n'existe pas dans Expo Go.",
  );
}

export default function TodoScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const dockSpace = useDockSpace();
  const now = useNow();
  const { plan, error, refreshing, refresh, toggle } = useToday();
  const { mail, setMail, reload } = useMail();

  const today = localIsoDate(now);
  const todo = plan ? buildTodo(plan.tasks, mail?.parcels ?? [], mail?.drafts ?? [], today) : [];
  const count = todoCount(todo);

  const press = (item: TodoItem) => {
    // Une tâche se coche via useToday : la série de jours tenus se met à jour avec.
    if (item.kind === "task") return toggle(item.id, !item.done);
    if (item.kind === "draft") return router.push("/mail");
    // Colis : « reçu » le retire de la to-do (et du Courrier).
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setMail((m) => (m ? { ...m, parcels: m.parcels.filter((x) => x.id !== item.id) } : m));
    api.parcelReceived(item.id).catch((err) => {
      Alert.alert("Colis", err instanceof ApiError ? err.message : "Le colis n'a pas pu être rangé.");
      reload();
    });
  };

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
      <View style={styles.top}>
        <IconButton icon="back" label="Retour" onPress={() => (router.canGoBack() ? router.back() : router.navigate("/"))} />
        <Pressable
          onPress={addWidget}
          style={({ pressed }) => [styles.widget, glass(p), pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel="Ajouter le widget"
        >
          <Icon name="plus" size={16} color={p.ink} />
          <Text style={[styles.widgetText, { color: p.ink }]}>Widget</Text>
        </Pressable>
      </View>

      <View style={styles.head}>
        <Eyebrow>{frenchShortDate(plan?.date ?? today)}</Eyebrow>
        <View style={styles.titleRow}>
          <Title size={30}>Ta to-do</Title>
          {count.total ? (
            <Text style={[type.mono, styles.count, { color: p.accent }]} accessibilityLabel={`${count.done} faites sur ${count.total}`}>
              {`${count.done} / ${count.total}`}
            </Text>
          ) : null}
        </View>
      </View>

      {error ? <ErrorBanner message={error} onRetry={() => refresh(true)} /> : null}

      {!plan && !error ? (
        <Skeleton variant="timeline" />
      ) : plan && !todo.length ? (
        <Rise>
          <EmptyDay />
        </Rise>
      ) : todo.length ? (
        <>
          <Card style={styles.list}>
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 18 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  widget: { flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 16, borderRadius: 22 },
  widgetText: { fontFamily: font.medium, fontSize: 13.5 },
  head: { gap: 10 },
  titleRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  count: { fontSize: 15, fontFamily: font.monoSemibold },
  list: { paddingVertical: 2, paddingHorizontal: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56, paddingVertical: 10 },
  text: { flex: 1 },
  struck: { textDecorationLine: "line-through" },
  mailDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  rollover: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: -4, marginLeft: 2 },
});
