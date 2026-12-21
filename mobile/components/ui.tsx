// Briques visuelles communes : en-tête façon iOS, carte, titre de section, état vide, puce.

import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { raised, radius, space, type, useTheme } from "../theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

export function Header({ eyebrow, title, subtitle }: { eyebrow?: string; title: string; subtitle?: string }) {
  const p = useTheme();
  return (
    <View style={styles.header}>
      {eyebrow ? <Text style={[type.eyebrow, { color: p.accent }]}>{eyebrow}</Text> : null}
      <Text style={[type.largeTitle, { color: p.ink, marginTop: 4 }]} accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text style={[type.callout, { color: p.ink2, marginTop: 6 }]}>{subtitle}</Text> : null}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const p = useTheme();
  const base = [styles.card, { backgroundColor: p.surface }, raised(p), style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

export function SectionLabel({ children }: { children: string }) {
  const p = useTheme();
  return <Text style={[type.footnote, styles.section, { color: p.ink3 }]}>{children}</Text>;
}

export function EmptyState({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  const p = useTheme();
  return (
    <Card style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: p.accentSoft }]}>
        <Ionicons name={icon} size={26} color={p.accent} />
      </View>
      <Text style={[type.headline, { color: p.ink, textAlign: "center" }]}>{title}</Text>
      <Text style={[type.callout, { color: p.ink2, textAlign: "center", marginTop: 6 }]}>{body}</Text>
    </Card>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  const p = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: p.accentSoft }]}>
      <Ionicons name="cloud-offline-outline" size={18} color={p.accent} />
      <Text style={[type.footnote, { color: p.ink, flex: 1 }]}>{message}</Text>
      <Pressable onPress={onRetry} hitSlop={10}>
        <Text style={[type.footnote, { color: p.accent, fontWeight: "700" }]}>Réessayer</Text>
      </Pressable>
    </View>
  );
}

export function Chip({ label, tone = "neutral", icon }: { label: string; tone?: "neutral" | "gift"; icon?: IconName }) {
  const p = useTheme();
  const bg = tone === "gift" ? p.taskSoft : p.surface2;
  const fg = tone === "gift" ? p.task : p.ink;
  return (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
      <Text style={[type.footnote, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Badge({ label }: { label: string }) {
  const p = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: p.accentSoft }]}>
      <Text style={{ color: p.accent, fontSize: 12, fontWeight: "700" }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { marginBottom: space.xxl },
  card: { borderRadius: radius, padding: space.lg },
  pressed: { transform: [{ scale: 0.985 }], opacity: 0.92 },
  section: { fontWeight: "600", marginLeft: 4, marginBottom: 10 },
  empty: { alignItems: "center", paddingVertical: 36, paddingHorizontal: 24 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, padding: 12, marginBottom: space.xl },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
});
