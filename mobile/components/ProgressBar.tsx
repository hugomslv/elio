import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useTheme } from "../theme";

/** Fine barre d'avancement cyan, animée à chaque coche. */
export function ProgressBar({ done, total, ratio }: { done: number; total: number; ratio: number }) {
  const p = useTheme();
  const v = useRef(new Animated.Value(ratio)).current;

  useEffect(() => {
    Animated.timing(v, { toValue: ratio, duration: 500, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: false }).start();
  }, [v, ratio]);

  const width = v.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  return (
    <View
      style={[styles.track, { backgroundColor: p.surface2 }]}
      accessibilityRole="progressbar"
      accessibilityLabel={`${done} tâches faites sur ${total}`}
    >
      <Animated.View style={[styles.fill, { width, backgroundColor: p.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
});
