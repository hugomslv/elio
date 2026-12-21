// Verre flouté pour ce qui flotte au-dessus du contenu (barre d'onglets) : le vrai « liquid glass »
// d'iOS 26 quand il est là, sinon un flou expo-blur. Les cartes posées sur le fond noir n'ont pas
// besoin de flou (il n'y a rien derrière à flouter) : elles utilisent glass() de theme.ts.

import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme";

const LIQUID = isLiquidGlassAvailable();

export function Glass({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = useTheme();
  if (LIQUID) {
    return (
      <GlassView glassEffectStyle="regular" colorScheme="dark" tintColor="rgba(5, 6, 8, 0.55)" style={[styles.clip, style]}>
        {children}
      </GlassView>
    );
  }
  return (
    <View style={[styles.clip, { borderColor: p.edge, borderWidth: 1 }, style]}>
      <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(20, 22, 28, 0.72)" }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
});
