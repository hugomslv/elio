// Briques visuelles communes de la DA v2 : titres, cartes en verre, étiquettes, boutons, puces.

import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityRole,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { glass, radius, space, type, useTheme } from "../theme";
import { Icon, type IconName } from "./Icon";

/** Petite ligne en capitales (Geist Mono) au-dessus d'un titre. */
export function Eyebrow({ children, color }: { children: string; color?: string }) {
  const p = useTheme();
  return <Text style={[type.eyebrow, { color: color ?? p.accent }]}>{children}</Text>;
}

/** Titre d'écran (Unbounded). */
export function Title({ children, size = 28, style }: { children: string; size?: number; style?: StyleProp<TextStyle> }) {
  const p = useTheme();
  return (
    <Text
      style={[type.largeTitle, { color: p.ink, fontSize: size, lineHeight: Math.round(size * 1.2) }, style]}
      accessibilityRole="header"
      maxFontSizeMultiplier={1.3}
    >
      {children}
    </Text>
  );
}

/** En-tête d'écran : petite ligne, titre, sous-titre et, à droite, une action. */
export function Header({
  eyebrow,
  title,
  subtitle,
  right,
  left,
  size,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  left?: ReactNode;
  size?: number;
}) {
  const p = useTheme();
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        {left}
        <View style={styles.headerText}>
          {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
          <Title size={size}>{title}</Title>
        </View>
        {right}
      </View>
      {subtitle ? <Text style={[type.callout, { color: p.ink2, marginTop: 10 }]}>{subtitle}</Text> : null}
    </View>
  );
}

/** Carte en verre. Avec `onPress`, elle devient un bouton. */
export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
  accessibilityRole,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
}) {
  const p = useTheme();
  const base = [styles.card, glass(p), style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [base, pressed && styles.pressed]}
      accessibilityRole={accessibilityRole ?? "button"}
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </Pressable>
  );
}

/** Titre de section : capitales espacées, gris. */
export function SectionLabel({ children, right }: { children: string; right?: ReactNode }) {
  const p = useTheme();
  return (
    <View style={styles.sectionRow}>
      <Text style={[type.eyebrow, { color: p.ink3, flex: 1 }]} accessibilityRole="header">
        {children}
      </Text>
      {right}
    </View>
  );
}

/** Rond en verre de 44 pt avec une icône (retour, fermer, réglages…). */
export function IconButton({
  icon,
  label,
  onPress,
  color,
  busy,
  size = 44,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  busy?: boolean;
  size?: number;
}) {
  const p = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconButton,
        glass(p),
        { width: size, height: size, borderRadius: size / 2 },
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {busy ? <ActivityIndicator size="small" color={p.ink2} /> : <Icon name={icon} size={20} color={color ?? p.ink} />}
    </Pressable>
  );
}

type ButtonKind = "primary" | "glass" | "ghost" | "danger";

/** Bouton pilule de 52 pt : plein cyan (action principale), en verre, discret ou rouge. */
export function Button({
  label,
  onPress,
  kind = "primary",
  icon,
  busy,
  disabled,
  small,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  busy?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const p = useTheme();
  const fg = kind === "primary" ? p.onAccent : kind === "ghost" ? p.ink2 : kind === "danger" ? p.danger : p.ink;
  const bg: ViewStyle =
    kind === "primary"
      ? { backgroundColor: p.accent }
      : kind === "glass"
        ? glass(p)
        : kind === "danger"
          ? { backgroundColor: p.dangerSoft, borderColor: "rgba(255, 107, 107, 0.33)", borderWidth: 1 }
          : {};
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        bg,
        disabled && { opacity: 0.4 },
        pressed && styles.pressed,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={18} color={fg} /> : null}
          <Text style={[type.button, small && { fontSize: 14 }, { color: fg }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function EmptyState({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  const p = useTheme();
  return (
    <Card style={styles.empty}>
      <View style={[styles.emptyIcon, { borderColor: p.edge }]}>
        <Icon name={icon} size={24} color={p.accent} />
      </View>
      <Text style={[type.headline, { color: p.ink, textAlign: "center" }]}>{title}</Text>
      <Text style={[type.callout, { color: p.ink2, textAlign: "center", marginTop: 6 }]}>{body}</Text>
    </Card>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  const p = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: p.dangerSoft }]} accessibilityLiveRegion="polite">
      <Icon name="alert" size={18} color={p.danger} />
      <Text style={[type.footnote, { color: p.ink, flex: 1 }]}>{message}</Text>
      <Pressable onPress={onRetry} hitSlop={10} accessibilityRole="button">
        <Text style={[type.subhead, { color: p.danger, fontSize: 13 }]}>Réessayer</Text>
      </Pressable>
    </View>
  );
}

/** Puce : contour teinté (cyan ou violet), pleine pour la sélection, grise sinon. */
export function Chip({
  label,
  color,
  filled,
  icon,
  onPress,
  selected,
}: {
  label: string;
  color?: string;
  filled?: boolean;
  icon?: IconName;
  onPress?: () => void;
  selected?: boolean;
}) {
  const p = useTheme();
  const c = color ?? p.ink2;
  const box: ViewStyle = filled
    ? { backgroundColor: c, borderColor: c }
    : { backgroundColor: c === p.ink2 ? p.surface : `${c}14`, borderColor: c === p.ink2 ? p.edge : `${c}55` };
  const fg = filled ? p.onAccent : c;
  const inner = (
    <>
      {icon ? <Icon name={icon} size={13} color={fg} /> : null}
      <Text style={[type.caption, { color: fg }, filled && { fontFamily: type.subhead.fontFamily }]} numberOfLines={1}>
        {label}
      </Text>
    </>
  );
  if (!onPress) return <View style={[styles.chip, box]}>{inner}</View>;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.chip, styles.chipTap, box, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
    >
      {inner}
    </Pressable>
  );
}

/** Rangée de puces de filtre, la première souvent « Tous ». */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const p = useTheme();
  return (
    <View style={styles.filters} accessibilityRole="tablist">
      {options.map((o) => (
        <Chip
          key={o.value}
          label={o.label}
          filled={o.value === value}
          color={o.value === value ? p.accent : undefined}
          selected={o.value === value}
          onPress={() => onChange(o.value)}
        />
      ))}
    </View>
  );
}

/** Pastille pleine cyan (ex. « J-12 »). */
export function Badge({ label }: { label: string }) {
  const p = useTheme();
  return <Chip label={label} filled color={p.accent} />;
}

/** Séparateur fin entre deux lignes d'une carte. */
export function Divider({ inset = 0 }: { inset?: number }) {
  const p = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: p.line, marginLeft: inset }} />;
}

const styles = StyleSheet.create({
  header: { marginBottom: space.xl },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  headerText: { flex: 1, gap: 9 },
  card: { borderRadius: radius, padding: space.lg },
  pressed: { transform: [{ scale: 0.98 }], opacity: 0.9 },
  sectionRow: { flexDirection: "row", alignItems: "center", marginTop: 6, marginBottom: 12, marginLeft: 2 },
  iconButton: { alignItems: "center", justifyContent: "center" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 22,
    borderRadius: 26,
  },
  buttonSmall: { minHeight: 40, paddingHorizontal: 16, borderRadius: 20 },
  empty: { alignItems: "center", paddingVertical: 32, paddingHorizontal: 24 },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, padding: 12, marginBottom: space.xl },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: 26,
    paddingHorizontal: 11,
    borderRadius: 13,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  chipTap: { minHeight: 32, borderRadius: 16, paddingHorizontal: 13 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
