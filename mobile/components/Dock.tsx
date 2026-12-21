// Bas d'écran : la zone pour parler à Elio, posée au-dessus de la barre d'onglets.
// Quand le clavier est ouvert, les onglets s'effacent et la zone remonte avec lui.

import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useKeyboardHeight } from "../lib/useKeyboardHeight";
import { useTheme } from "../theme";
import { Composer } from "./Composer";

type IconName = ComponentProps<typeof Ionicons>["name"];

/** Icône (contour / plein) de chaque onglet, par nom de route. */
const ICONS: Record<string, [IconName, IconName]> = {
  index: ["sunny-outline", "sunny"],
  mail: ["mail-outline", "mail"],
  people: ["people-outline", "people"],
  notes: ["document-text-outline", "document-text"],
  settings: ["settings-outline", "settings"],
};

/** Onglets où l'on peut parler à Elio. */
const WITH_COMPOSER = new Set(["index", "people"]);

export function Dock({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const p = useTheme();
  const keyboard = useKeyboardHeight();
  const current = state.routes[state.index].name;

  // Les réponses s'affichent sur Aujourd'hui : on y revient après un envoi.
  const showToday = () => current !== "index" && router.navigate("/");

  return (
    <View style={[styles.dock, { backgroundColor: p.bg }]}>
      {WITH_COMPOSER.has(current) ? (
        <View style={styles.composer}>
          <Composer onSent={showToday} />
        </View>
      ) : null}
      {keyboard > 0 ? (
        <View style={{ height: keyboard + 8 }} />
      ) : (
        <View style={[styles.tabs, { paddingBottom: Math.max(insets.bottom, 12) }]} accessibilityRole="tablist">
          {state.routes.map((route, index) => {
            const focused = index === state.index;
            const { options } = descriptors[route.key];
            const label = options.title ?? route.name;
            const [outline, filled] = ICONS[route.name] ?? ["ellipse-outline", "ellipse"];
            const onPress = () => {
              const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            };
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                style={[styles.tab, focused && { backgroundColor: p.surface2 }]}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={label}
              >
                <Ionicons name={focused ? filled : outline} size={18} color={focused ? p.ink : p.ink3} />
                {/* Cinq onglets : seul l'onglet actif montre son nom, pour garder une barre légère. */}
                {focused ? <Text style={[styles.label, { color: p.ink }]}>{label}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { paddingTop: 10 },
  composer: { paddingHorizontal: 16 },
  tabs: { flexDirection: "row", justifyContent: "center", gap: 6, paddingTop: 10 },
  tab: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 99 },
  label: { fontSize: 14, fontWeight: "600" },
});
