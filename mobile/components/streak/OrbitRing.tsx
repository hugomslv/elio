// L'orbite de la série (ELIO-42) : 7 segments autour d'Elio, un par jour tenu. Le dernier segment peut se dessiner.

import { useEffect, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { ORBIT } from "../../lib/streak";
import { useTheme } from "../../theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const SEGMENT = 360 / ORBIT;
/** Moitié de l'espace entre deux segments, en degrés. */
const GAP = 6;

const point = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
};
const arc = (r: number, i: number) =>
  `M${point(r, -90 + i * SEGMENT + GAP)} A${r} ${r} 0 0 1 ${point(r, -90 + (i + 1) * SEGMENT - GAP)}`;

/** Le segment gagné aujourd'hui, tracé d'un bout à l'autre. */
function DrawnSegment({ d, length, color, width }: { d: string; length: number; color: string; width: number }) {
  const reduceMotion = useReducedMotion();
  const v = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (!reduceMotion) v.value = withDelay(350, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [reduceMotion, v]);
  // Transparent au départ : un bout arrondi se verrait même avec un tracé de longueur nulle.
  const props = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - v.value), strokeOpacity: v.value > 0 ? 1 : 0 }));
  return (
    <AnimatedPath d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={[length, length * 2]} animatedProps={props} />
  );
}

export function OrbitRing({
  size,
  fill,
  stroke = 5,
  drawLast = false,
  children,
}: {
  size: number;
  /** Segments pleins, de 0 à 7. */
  fill: number;
  /** Épaisseur, dans un repère de 100. */
  stroke?: number;
  drawLast?: boolean;
  children?: ReactNode;
}) {
  const p = useTheme();
  const r = 50 - stroke;
  const length = (r * (SEGMENT - 2 * GAP) * Math.PI) / 180;
  return (
    <View style={[styles.box, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
        {Array.from({ length: ORBIT }, (_, i) => {
          const drawn = drawLast && i === fill - 1;
          const on = i < fill && !drawn;
          return (
            <Path key={i} d={arc(r, i)} fill="none" stroke={on ? p.accent : "rgba(255, 255, 255, 0.13)"} strokeWidth={stroke} strokeLinecap="round" />
          );
        })}
        {drawLast && fill > 0 ? <DrawnSegment d={arc(r, fill - 1)} length={length} color={p.accent} width={stroke} /> : null}
      </Svg>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ box: { alignItems: "center", justifyContent: "center" } });
