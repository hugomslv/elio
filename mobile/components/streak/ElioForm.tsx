// Les cinq formes d'Elio (ELIO-42), selon ses jours tenus : Étincelle (la bille seule), Orbite (l'anneau),
// Lune (une vraie lune), Système (un deuxième anneau) et Galaxie (trois anneaux et des étoiles).
// Maquettes : elio-design/gen/serie.py, form().

import { memo, useId } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Stop } from "react-native-svg";
import type { Mood } from "../../lib/mascot";
import type { FormLevel } from "../../lib/streak";
import { palette } from "../../theme";
import { ElioMascot } from "../ElioMascot";

/** Anneaux en plus de celui de la mascotte : angle et rayons, dans un repère de 200 (la bille fait 100). */
const RINGS: Partial<Record<FormLevel, [angle: number, rx: number, ry: number][]>> = {
  4: [[38, 82, 22]],
  5: [[38, 82, 22], [88, 90, 24]],
};
const MOONS: Partial<Record<FormLevel, [x: number, y: number, r: number][]>> = {
  4: [[43, 53, 7]],
  5: [[43, 53, 7], [104, 186, 5.5]],
};
const STARS: [x: number, y: number, r: number][] = [
  [22, 34, 1.8], [176, 30, 2.2], [150, 14, 1.4], [12, 120, 1.6], [186, 140, 1.8], [40, 176, 2.2], [160, 178, 1.5], [66, 10, 1.5],
];

/** Dégradé des lunes grises. */
function MoonShade({ id }: { id: string }) {
  return (
    <Defs>
      <RadialGradient id={id} cx="32%" cy="28%" r="85%">
        <Stop offset={0} stopColor="#FFFFFF" />
        <Stop offset={0.5} stopColor="#C9CFDA" />
        <Stop offset={1} stopColor="#5B6478" />
      </RadialGradient>
    </Defs>
  );
}

const MoonArt = memo(function MoonArt() {
  const id = useId().replace(/:/g, "");
  return (
    <Svg width="100%" height="100%" viewBox="0 0 10 10">
      <MoonShade id={id} />
      <Circle cx={5} cy={5} r={5} fill={`url(#${id})`} />
    </Svg>
  );
});
const MOON = { radius: 0.11, art: <MoonArt /> };

const Layer = memo(function Layer({ level, size, front }: { level: FormLevel; size: number; front: boolean }) {
  const id = useId().replace(/:/g, "");
  const box = size * 2;
  return (
    <View style={{ position: "absolute", left: -size / 2, top: -size / 2, width: box, height: box }}>
      <Svg width={box} height={box} viewBox="0 0 200 200">
        {front ? (
          <>
            <MoonShade id={id} />
            {RINGS[level]?.map(([a, rx, ry]) => (
              <Path key={a} d={`M${100 - rx} 100 A${rx} ${ry} 0 0 0 ${100 + rx} 100`} transform={`rotate(${a} 100 100)`} fill="none" stroke={palette.accent} strokeWidth={2.2} />
            ))}
            {MOONS[level]?.map(([x, y, r]) => <Circle key={x} cx={x} cy={y} r={r} fill={`url(#${id})`} />)}
          </>
        ) : (
          <>
            {level === 5 ? STARS.map(([x, y, r]) => <Circle key={x} cx={x} cy={y} r={r} fill={palette.ink} />) : null}
            {RINGS[level]?.map(([a, rx, ry]) => (
              <Ellipse key={a} cx={100} cy={100} rx={rx} ry={ry} transform={`rotate(${a} 100 100)`} fill="none" stroke="rgba(59, 232, 255, 0.32)" strokeWidth={1.6} />
            ))}
          </>
        )}
      </Svg>
    </View>
  );
});

/** Elio dans sa forme, au centre d'un carré de deux fois `size` (ses anneaux débordent de la bille). */
export function ElioForm({
  level,
  size,
  mood = "repos",
  halo,
  style,
}: {
  level: FormLevel;
  /** Diamètre de la bille. */
  size: number;
  mood?: Mood;
  halo?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const decorated = level >= 4;
  return (
    <View style={[styles.box, { width: size * 2, height: size * 2 }, style]}>
      <ElioMascot
        size={size}
        mood={mood}
        ring={level >= 2}
        halo={halo}
        moon={level >= 3 ? MOON : undefined}
        behind={decorated ? <Layer level={level} size={size} front={false} /> : null}
        front={decorated ? <Layer level={level} size={size} front /> : null}
      />
    </View>
  );
}

const styles = StyleSheet.create({ box: { alignItems: "center", justifyContent: "center" } });
