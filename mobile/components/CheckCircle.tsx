import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useTheme } from "../theme";
import { Icon } from "./Icon";

/** Rond à cocher de la to-do : se remplit de cyan avec un petit rebond. */
export function CheckCircle({ checked, size = 26 }: { checked: boolean; size?: number }) {
  const p = useTheme();
  const v = useRef(new Animated.Value(checked ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(v, { toValue: checked ? 1 : 0, friction: 6, tension: 140, useNativeDriver: true }).start();
  }, [v, checked]);

  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  const box = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.ring, box, { borderColor: p.ink3 }]}>
      <Animated.View style={[styles.fill, box, { backgroundColor: p.accent, opacity: v, transform: [{ scale }] }]}>
        <Icon name="check" size={size * 0.62} color={p.onAccent} strokeWidth={2.6} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  fill: { position: "absolute", top: -1.5, left: -1.5, alignItems: "center", justifyContent: "center" },
});
