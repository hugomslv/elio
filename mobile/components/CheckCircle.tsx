import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useTheme } from "../theme";

/** Rond à cocher : se remplit de vert avec un petit rebond. */
export function CheckCircle({ checked }: { checked: boolean }) {
  const p = useTheme();
  const v = useRef(new Animated.Value(checked ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(v, { toValue: checked ? 1 : 0, friction: 6, tension: 140, useNativeDriver: true }).start();
  }, [v, checked]);

  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  return (
    <View style={[styles.ring, { borderColor: p.ink3 }]}>
      <Animated.View style={[styles.fill, { backgroundColor: p.task, opacity: v, transform: [{ scale }] }]}>
        <Ionicons name="checkmark" size={17} color="white" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  fill: {
    position: "absolute",
    top: -2,
    left: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
