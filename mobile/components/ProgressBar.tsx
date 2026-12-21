import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../theme";

/** Barre d'avancement des tâches du jour, animée à chaque coche. */
export function ProgressBar({ done, total, ratio }: { done: number; total: number; ratio: number }) {
  const p = useTheme();
  const v = useRef(new Animated.Value(ratio)).current;

  useEffect(() => {
    Animated.timing(v, { toValue: ratio, duration: 500, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: false }).start();
  }, [v, ratio]);

  const width = v.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  return (
    <View style={styles.row} accessibilityLabel={`${done} tâches faites sur ${total}`}>
      <View style={[styles.track, { backgroundColor: p.surface2 }]}>
        <Animated.View style={[styles.fill, { width, backgroundColor: p.task }]} />
      </View>
      <Text style={[styles.label, { color: p.ink2 }]}>
        {done}/{total}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 28 },
  track: { flex: 1, height: 6, borderRadius: 99, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 99 },
  label: { fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
