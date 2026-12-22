// Ligne de réglage de la planche (Settings v2) : icône 19, libellé, et à droite une puce, une valeur ou « Connecter ».
// Les lignes d'une même carte sont séparées par un filet fin (voir SettingRows).

import { Children, Fragment, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { font, type, useTheme } from "../theme";
import { Icon, type IconName } from "./Icon";
import { Chip, Divider } from "./ui";

export function SettingRow({
  icon,
  tint,
  label,
  sub,
  subColor,
  labelColor,
  right,
  onPress,
  busy,
  accessibilityLabel,
}: {
  icon: IconName;
  tint?: string;
  label: string;
  /** Petite ligne sous le libellé (compte relié, état). */
  sub?: string | null;
  subColor?: string;
  labelColor?: string;
  right?: ReactNode;
  onPress?: () => void;
  busy?: boolean;
  accessibilityLabel?: string;
}) {
  const p = useTheme();
  const inner = (
    <>
      <Icon name={icon} size={19} color={tint ?? p.ink2} />
      <View style={styles.text}>
        <Text style={[styles.label, { color: labelColor ?? p.ink }]} numberOfLines={1}>
          {label}
        </Text>
        {sub ? (
          <Text style={[type.footnote, { color: subColor ?? p.ink3 }]} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {busy ? <ActivityIndicator size="small" color={p.ink3} /> : right}
    </>
  );
  if (!onPress) return <View style={styles.row}>{inner}</View>;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      {inner}
    </Pressable>
  );
}

/** Puce cyan « Connecté ». */
export function StatusChip({ label = "Connecté" }: { label?: string }) {
  const p = useTheme();
  return <Chip label={label} color={p.accent} />;
}

/** Action en texte cyan à droite d'une ligne (« Connecter »). */
export function RowAction({ label, color }: { label: string; color?: string }) {
  const p = useTheme();
  return <Text style={[styles.action, { color: color ?? p.accent }]}>{label}</Text>;
}

/** Valeur en Geist Mono à droite d'une ligne (« 07:30 → 23:00 »). */
export function RowValue({ value }: { value: string }) {
  const p = useTheme();
  return (
    <Text style={[type.mono, styles.value, { color: p.ink2 }]} numberOfLines={1}>
      {value}
    </Text>
  );
}

/** Pose des lignes l'une sous l'autre avec un filet entre chacune (les `null` sont ignorés). */
export function SettingRows({ children }: { children: ReactNode }) {
  const items = Children.toArray(children);
  return (
    <>
      {items.map((child, i) => (
        <Fragment key={i}>
          {i > 0 ? <Divider /> : null}
          {child}
        </Fragment>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 8 },
  text: { flex: 1, gap: 1 },
  label: { fontFamily: font.medium, fontSize: 15, lineHeight: 20 },
  action: { fontFamily: font.semibold, fontSize: 15 },
  value: { fontSize: 14, flexShrink: 1 },
});
