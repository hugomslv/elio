// Silhouettes de chargement qui « respirent », à la place d'une roue qui tourne.

import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View, type DimensionValue } from "react-native";
import { radius, useTheme } from "../theme";

function useBreath(): Animated.Value {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 750, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return v;
}

function Line({ width, height = 12 }: { width: DimensionValue; height?: number }) {
  const p = useTheme();
  return <View style={{ width, height, borderRadius: height / 2, backgroundColor: p.surface2 }} />;
}

/** Quelques cartes fantômes : `variant` choisit la forme (chronologie ou personne). */
export function Skeleton({ variant, rows = 3 }: { variant: "timeline" | "person"; rows?: number }) {
  const p = useTheme();
  const v = useBreath();
  const opacity = v.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] });
  return (
    <Animated.View style={[styles.list, { opacity }]} accessibilityLabel="Chargement" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) =>
        variant === "timeline" ? (
          <View key={i} style={styles.timelineRow}>
            <View style={styles.timeCol}>
              <Line width={38} height={13} />
            </View>
            <View style={[styles.card, { backgroundColor: p.surface }]}>
              <Line width={`${70 - i * 12}%`} height={14} />
              <Line width={90} height={10} />
            </View>
          </View>
        ) : (
          <View key={i} style={[styles.card, styles.personRow, { backgroundColor: p.surface }]}>
            <View style={[styles.avatar, { backgroundColor: p.surface2 }]} />
            <View style={{ flex: 1, gap: 8 }}>
              <Line width={`${60 - i * 10}%`} height={14} />
              <Line width="35%" height={10} />
            </View>
          </View>
        ),
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  timelineRow: { flexDirection: "row", gap: 12 },
  timeCol: { width: 46, paddingTop: 18 },
  card: { flex: 1, borderRadius: radius, padding: 16, gap: 10 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 2 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
});
