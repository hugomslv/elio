// Logo d'Elio : trois créneaux qui se rangent, sur fond corail (comme server/app/icon.tsx).

import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import { brandGradient } from "../theme";

export function ElioMark({ size = 88 }: { size?: number }) {
  const bar = (w: number, opacity: number) => (
    <View style={{ width: w * size, height: 0.1 * size, borderRadius: 0.05 * size, backgroundColor: "white", opacity }} />
  );
  return (
    <LinearGradient
      colors={brandGradient}
      start={{ x: 0.15, y: 0 }}
      end={{ x: 0.85, y: 1 }}
      style={[styles.box, { width: size, height: size, borderRadius: size * 0.27, gap: 0.07 * size, paddingLeft: 0.24 * size }]}
    >
      {bar(0.34, 0.55)}
      {bar(0.52, 1)}
      {bar(0.26, 0.55)}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  box: {
    justifyContent: "center",
    alignItems: "flex-start",
    shadowColor: "#d9462a",
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
  },
});
