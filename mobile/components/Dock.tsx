// Barre d'onglets flottante en verre (maquette v2) : Aujourd'hui, Agenda, [Elio : Parler], Personnes, Notes.
// La mascotte au centre ouvre l'écran Parler. La barre se pose au-dessus du contenu : les écrans gardent
// de la place en bas avec useDockSpace(). Elle s'efface quand le clavier est ouvert.

import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardHeight } from "../lib/useKeyboardHeight";
import { font, useTheme } from "../theme";
import { Glass } from "./Glass";
import { Icon, type IconName } from "./Icon";
import { ElioMascot } from "./ElioMascot";

/** Icône de chaque onglet, par nom de route. */
const ICONS: Record<string, IconName> = { index: "sun", agenda: "cal", people: "people", notes: "note" };

/** Écrans sans onglet (href: null) : l'onglet qui reste allumé quand on y est. */
const PARENT: Record<string, string> = { todo: "index" };

const BAR = 66;

/** Place à laisser sous le contenu d'un onglet pour qu'il ne passe pas sous la barre. */
export function useDockSpace(): number {
  const insets = useSafeAreaInsets();
  return BAR + Math.max(insets.bottom, 14) + 40;
}

/** Le gros bouton central : la mascotte Elio, qui suit ton doigt des yeux. */
function TalkButton() {
  return (
    <Pressable
      onPress={() => router.push("/talk")}
      style={({ pressed }) => [styles.talk, pressed && { transform: [{ scale: 0.94 }] }]}
      accessibilityRole="button"
      accessibilityLabel="Parler à Elio"
    >
      <ElioMascot size={60} />
    </Pressable>
  );
}

export function Dock({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const p = useTheme();
  const keyboard = useKeyboardHeight();
  if (keyboard > 0) return null;

  const current = state.routes[state.index];
  const tabs = state.routes.filter((route) => !PARENT[route.name]).map((route) => {
    const focused = route.key === current.key;
    // La to-do s'ouvre depuis Aujourd'hui : l'onglet Aujourd'hui reste allumé, et le toucher y ramène.
    const active = focused || PARENT[current.name] === route.name;
    const label = descriptors[route.key].options.title ?? route.name;
    const color = active ? p.accent : p.ink3;
    const onPress = () => {
      const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
    };
    return (
      <Pressable
        key={route.key}
        onPress={onPress}
        style={styles.tab}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={label}
      >
        <Icon name={ICONS[route.name] ?? "note"} size={22} color={color} />
        <Text style={[styles.label, { color }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>
          {label}
        </Text>
        <View style={[styles.dot, active && { backgroundColor: p.accent }]} />
      </Pressable>
    );
  });
  const half = Math.ceil(tabs.length / 2);

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 14) }]} pointerEvents="box-none">
      {/* Fondu vers le noir pour que le contenu disparaisse proprement sous la barre (pas un halo). */}
      <LinearGradient colors={["rgba(5, 6, 8, 0)", p.bg]} locations={[0, 0.55]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <Glass style={styles.bar}>
        <View style={styles.row} accessibilityRole="tablist">
          {tabs.slice(0, half)}
          <View style={styles.talkSlot} />
          {tabs.slice(half)}
        </View>
      </Glass>
      <View style={[styles.talkWrap, { bottom: Math.max(insets.bottom, 14) + BAR - 36 }]} pointerEvents="box-none">
        <TalkButton />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 40 },
  bar: { height: BAR, borderRadius: BAR / 2 },
  row: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingHorizontal: 4 },
  tab: { flex: 1, alignItems: "center", gap: 4, paddingTop: 8, minHeight: 56 },
  label: { fontFamily: font.medium, fontSize: 10.5, letterSpacing: 0.1 },
  dot: { width: 4, height: 4, borderRadius: 2 },
  talkSlot: { width: 72 },
  talkWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  talk: { width: 64, height: 64, alignItems: "center", justifyContent: "center", borderRadius: 32 },
});
