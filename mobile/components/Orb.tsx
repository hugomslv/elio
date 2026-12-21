// L'orbe d'Elio : une sphère cyan → violet (lib.py, orb()), qui respire doucement quand on le demande.
// Dessinée en SVG ; l'animation (échelle seule) tourne sur le fil natif avec Reanimated
// et s'arrête si « Réduire les animations » est activé.

import { useEffect, useId, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop } from "react-native-svg";
import { orbStops } from "../theme";

export function Orb({
  size = 60,
  breathe = false,
  glow = true,
  children,
  style,
}: {
  size?: number;
  /** Respiration lente (écran Parler, attente d'une réponse). */
  breathe?: boolean;
  /** Léger reflet cyan autour de la sphère (jamais de halo de fond). */
  glow?: boolean;
  /** Posé au centre de la sphère (ex. le micro). */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const id = useId().replace(/:/g, "");
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);

  useEffect(() => {
    if (!breathe || reduced) {
      cancelAnimation(scale);
      scale.value = withTiming(1, { duration: 200 });
      return;
    }
    scale.value = withRepeat(withTiming(1.06, { duration: 1400, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(scale);
  }, [breathe, reduced, scale]);

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const r = size / 2;

  return (
    <Animated.View
      style={[{ width: size, height: size, borderRadius: size / 2 }, glow && styles.glow, glow && { shadowRadius: size / 5 }, animated, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={`o${id}`} cx="34%" cy="28%" r="98%" fx="34%" fy="28%">
            {orbStops.map((s) => (
              <Stop key={s.offset} offset={s.offset} stopColor={s.color} />
            ))}
          </RadialGradient>
          {/* Ombre intérieure du bas, qui donne le volume (inset 0 -6px 14px dans la maquette). */}
          <LinearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.3" stopColor="#14083C" stopOpacity={0} />
            <Stop offset="1" stopColor="#14083C" stopOpacity={0.5} />
          </LinearGradient>
        </Defs>
        <Circle cx={r} cy={r} r={r} fill={`url(#o${id})`} />
        <Circle cx={r} cy={r} r={r} fill={`url(#s${id})`} />
      </Svg>
      {children ? <View style={[StyleSheet.absoluteFill, styles.center]}>{children}</View> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  glow: { shadowColor: "#3BE8FF", shadowOpacity: 0.28, shadowOffset: { width: 0, height: 0 } },
  center: { alignItems: "center", justifyContent: "center" },
});
