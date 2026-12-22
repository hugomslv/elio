// La mascotte Elio (logo C « En orbite », choisi par joe) : une bille de verre cyan avec deux yeux,
// un anneau incliné et sa petite lune. Reproduit buddy() de elio-design/gen/lib.py et la planche
// logo2.py : mêmes formes, proportions et couleurs, cinq humeurs (repos, écoute, réfléchit, content, dort).
//
// Tout bouge sur le fil d'animation (Reanimated) : clignements au hasard, flottement lent, lune en orbite,
// yeux qui suivent le doigt et l'inclinaison du téléphone, tremblement et danse quand on lui parle,
// halo discret qui suit le niveau de voix (`level`). Aucun rendu React par image.
// « Réduire les animations » donne une mascotte immobile. Hors de l'écran visible (écran recouvert,
// autre onglet), tout s'arrête : capteur, minuteurs et animations.

import { useIsFocused } from "expo-router";
import { memo, useEffect, useId, type ReactNode } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  isSharedValue,
  measure,
  SensorType,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedSensor,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { combineGaze, gazeToward, nextBlinkDelay, smoothLevel, tiltGaze, type Mood } from "../lib/mascot";
import { lastTouch } from "../lib/mascotLook";

export type { Mood } from "../lib/mascot";

const CYAN = "#3BE8FF";
/** Couleur des yeux (lib.py, D). */
const EYE = "#06121C";
/** L'anneau déborde de la bille : 156 % de sa taille, centré (lib.py, inset:-28%). */
const RING = 1.56;
/** Position de repos de la lune sur l'anneau (lib.py : cx 88, cy 57 dans le repère de l'anneau). */
const MOON_REST = Math.atan2(7 / 13, 38 / 47);
/** Rayon de la lune, en fraction du repère 100 de l'anneau. */
const MOON_R = 2.6;
/** Amplitude du regard en fraction de la taille (logo2.py : 7 % en x, 6 % en y). */
const GAZE_X = 0.07;
const GAZE_Y = 0.06;
const GAZE_SPRING = { damping: 16, stiffness: 120, mass: 0.6 };

/** Yeux de chaque humeur, dans le repère 100 × 100 de la bille (lib.py, buddy(), eyes). */
function Face({ mood }: { mood: Mood }) {
  switch (mood) {
    case "ecoute":
      return (
        <G>
          <Rect x={31} y={32} width={11} height={25} rx={5.5} fill={EYE} />
          <Rect x={55} y={32} width={11} height={25} rx={5.5} fill={EYE} />
          <Circle cx={35} cy={37} r={2.4} fill="#fff" />
          <Circle cx={59} cy={37} r={2.4} fill="#fff" />
        </G>
      );
    case "reflechit":
      return (
        <G>
          <Rect x={36} y={30} width={9} height={16} rx={4.5} fill={EYE} />
          <Rect x={58} y={30} width={9} height={16} rx={4.5} fill={EYE} />
          <Circle cx={40} cy={33} r={2} fill="#fff" opacity={0.9} />
          <Circle cx={62} cy={33} r={2} fill="#fff" opacity={0.9} />
        </G>
      );
    case "content":
      return (
        <G stroke={EYE} fill="none" strokeLinecap="round">
          <Path d="M31 50 q6 -10 12 0" strokeWidth={5} />
          <Path d="M54 50 q6 -10 12 0" strokeWidth={5} />
          <Path d="M42 63 q6 5 12 0" strokeWidth={4} />
        </G>
      );
    case "dort":
      return (
        <G stroke={EYE} fill="none" strokeLinecap="round" strokeWidth={4.5}>
          <Path d="M31 47 q6 5 12 0" />
          <Path d="M54 47 q6 5 12 0" />
        </G>
      );
    default:
      return (
        <G>
          <Rect x={33} y={36} width={9} height={20} rx={4.5} fill={EYE} />
          <Rect x={55} y={36} width={9} height={20} rx={4.5} fill={EYE} />
          <Circle cx={36} cy={40} r={2} fill="#fff" opacity={0.9} />
          <Circle cx={58} cy={40} r={2} fill="#fff" opacity={0.9} />
        </G>
      );
  }
}

/** La bille de verre : dégradé, ombre intérieure en bas à droite, liseré et reflet (lib.py, buddy()). */
const Body = memo(function Body({ size }: { size: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        {/* radial-gradient(circle at 32% 26%, …) : rayon jusqu'au coin le plus loin. */}
        <RadialGradient id={`b${id}`} cx={32} cy={26} r={100.5} fx={32} fy={26} gradientUnits="userSpaceOnUse">
          <Stop offset={0} stopColor="#FFFFFF" />
          <Stop offset={0.1} stopColor="#B9F8FF" />
          <Stop offset={0.32} stopColor={CYAN} />
          <Stop offset={0.62} stopColor="#4F7BFF" />
          <Stop offset={1} stopColor="#2A1A7A" />
        </RadialGradient>
        {/* inset -8% -10% 20% rgba(30,10,90,.55) : l'ombre qui donne le volume. */}
        <RadialGradient id={`s${id}`} cx={42} cy={40} r={62} fx={42} fy={40} gradientUnits="userSpaceOnUse">
          <Stop offset={0.7} stopColor="#1E0A5A" stopOpacity={0} />
          <Stop offset={1} stopColor="#1E0A5A" stopOpacity={0.55} />
        </RadialGradient>
        <RadialGradient id={`h${id}`} cx="50%" cy="50%" r="50%">
          <Stop offset={0} stopColor="#FFFFFF" stopOpacity={0.75} />
          <Stop offset={0.7} stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={50} cy={50} r={50} fill={`url(#b${id})`} />
      <Circle cx={50} cy={50} r={50} fill={`url(#s${id})`} />
      <Circle cx={50} cy={50} r={49.5} fill="none" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth={Math.max(1, 100 / size)} />
      <Ellipse cx={35} cy={20} rx={17} ry={10} fill={`url(#h${id})`} transform="rotate(-24 35 20)" />
    </Svg>
  );
});

/** Lueur très douce sous la bille (box-shadow 0 12% 30% rgba(59,232,255,.22)). */
const Halo = memo(function Halo({ size }: { size: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <Svg width={size * 2} height={size * 2} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id={`g${id}`} cx="50%" cy="50%" r="50%">
          <Stop offset={0} stopColor={CYAN} stopOpacity={0.24} />
          <Stop offset={0.45} stopColor={CYAN} stopOpacity={0.16} />
          <Stop offset={0.8} stopColor={CYAN} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={50} cy={50} r={50} fill={`url(#g${id})`} />
    </Svg>
  );
});

/** Moitié arrière (pâle, derrière la bille) ou avant (vive, devant) de l'anneau. */
const RingArt = memo(function RingArt({ size, front }: { size: number; front: boolean }) {
  const s = size * RING;
  return (
    <Svg width={s} height={s} viewBox="0 0 100 100">
      {front ? (
        <Path d="M3 50 A47 13 0 0 0 97 50" fill="none" stroke={CYAN} strokeWidth={1.6} />
      ) : (
        <Ellipse cx={50} cy={50} rx={47} ry={13} fill="none" stroke="rgba(59,232,255,0.35)" strokeWidth={1.2} />
      )}
    </Svg>
  );
});

/** Fait suivre le doigt et l'inclinaison aux yeux (monté seulement quand le regard est actif). */
function GazeDriver({
  target,
  gx,
  gy,
  glanceX,
  glanceY,
  reach,
}: {
  target: ReturnType<typeof useAnimatedRef<Animated.View>>;
  gx: SharedValue<number>;
  gy: SharedValue<number>;
  glanceX: SharedValue<number>;
  glanceY: SharedValue<number>;
  reach: number;
}) {
  const rotation = useAnimatedSensor(SensorType.ROTATION, { interval: 33 }).sensor;
  const base = useSharedValue<{ pitch: number; roll: number } | null>(null);

  useAnimatedReaction(
    () => ({ r: rotation.value, t: lastTouch.value, gx: glanceX.value, gy: glanceY.value }),
    (cur) => {
      const tilt = tiltGaze(base.value, { pitch: cur.r.pitch, roll: cur.r.roll });
      base.value = tilt.base;
      let touch = null;
      if (cur.t.active) {
        const m = measure(target);
        if (m) touch = gazeToward(cur.t.x - (m.pageX + m.width / 2), cur.t.y - (m.pageY + m.height / 2), reach);
      }
      const g = combineGaze(touch, tilt.gaze, { x: cur.gx, y: cur.gy });
      gx.value = withSpring(g.x, GAZE_SPRING);
      gy.value = withSpring(g.y, GAZE_SPRING);
    },
  );

  useEffect(
    () => () => {
      gx.value = withSpring(0, GAZE_SPRING);
      gy.value = withSpring(0, GAZE_SPRING);
    },
    [gx, gy],
  );
  return null;
}

export function ElioMascot({
  mood = "repos",
  size = 96,
  level = 0,
  ring = size >= 40,
  follow = size >= 40,
  halo = true,
  moon: moonLook,
  behind,
  front,
  style,
}: {
  mood?: Mood;
  size?: number;
  /** Niveau de voix, de 0 à 1 : un nombre, ou une valeur partagée mise à jour hors de React. */
  level?: number | SharedValue<number>;
  /** L'anneau et sa lune (masqués par défaut sous 40 points, comme sur la planche). */
  ring?: boolean;
  /** Les yeux suivent le doigt et l'inclinaison (par défaut dès 40 points). */
  follow?: boolean;
  /** La lueur douce sous la bille (retirée là où l'écran doit rester tout noir, ex. l'introduction). */
  halo?: boolean;
  /** Autre lune que la petite cyan : rayon (fraction de la bille) et dessin, qui remplit son carré (formes d'Elio, ELIO-42). */
  moon?: { radius: number; art: ReactNode };
  /** Décor qui flotte avec lui, derrière et devant la bille (anneaux et lunes des formes, ELIO-42). */
  behind?: ReactNode;
  front?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  /** Anime seulement si l'écran est visible et que « Réduire les animations » est éteint. */
  const animate = !reduceMotion && focused;
  const ref = useAnimatedRef<Animated.View>();
  const levelIn = useSharedValue(0);
  const source = isSharedValue<number>(level) ? level : levelIn;
  const levelNumber = typeof level === "number" ? level : null;

  const float = useSharedValue(0);
  const orbit = useSharedValue(MOON_REST);
  const sway = useSharedValue(0.5);
  const blink = useSharedValue(1);
  const hop = useSharedValue(0);
  const listen = useSharedValue(0);
  const phase = useSharedValue(0);
  const lvl = useSharedValue(0);
  const gx = useSharedValue(0);
  const gy = useSharedValue(0);
  const glanceX = useSharedValue(0);
  const glanceY = useSharedValue(0);

  useEffect(() => {
    if (levelNumber !== null) levelIn.value = levelNumber;
  }, [levelNumber, levelIn]);

  // Flottement lent, plus lent quand il dort.
  useEffect(() => {
    if (!animate) {
      cancelAnimation(float);
      float.value = 0;
      return;
    }
    float.value = withRepeat(withTiming(1, { duration: mood === "dort" ? 4200 : 2800, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(float);
  }, [animate, mood, float]);

  // La lune fait le tour de l'anneau : vite quand il réfléchit, très lentement quand il dort.
  useEffect(() => {
    if (!animate || !ring) {
      cancelAnimation(orbit);
      cancelAnimation(sway);
      orbit.value = MOON_REST;
      sway.value = 0.5;
      return;
    }
    const period = mood === "reflechit" ? 3200 : mood === "dort" ? 24000 : 10000;
    const from = orbit.value % (2 * Math.PI);
    orbit.value = from;
    orbit.value = withRepeat(withTiming(from + 2 * Math.PI, { duration: period, easing: Easing.linear }), -1, false);
    sway.value = withRepeat(withTiming(1, { duration: 6000, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => {
      cancelAnimation(orbit);
      cancelAnimation(sway);
    };
  }, [animate, ring, mood, orbit, sway]);

  // Clignements au hasard (parfois doubles) et petits coups d'œil quand rien ne se passe.
  useEffect(() => {
    if (!animate || mood === "dort") {
      blink.value = 1;
      glanceX.value = withSpring(0, GAZE_SPRING);
      glanceY.value = withSpring(0, GAZE_SPRING);
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const close = withSequence(withTiming(0.12, { duration: 70 }), withTiming(1, { duration: 110 }));
    const next = () => {
      timer = setTimeout(() => {
        blink.value = Math.random() < 0.2 ? withSequence(close, withTiming(1, { duration: 90 }), close) : close;
        const glance = follow && mood === "repos" && Math.random() < 0.4;
        glanceX.value = withSpring(glance ? Math.random() - 0.5 : 0, GAZE_SPRING);
        glanceY.value = withSpring(glance ? (Math.random() - 0.5) * 0.6 : 0, GAZE_SPRING);
        next();
      }, nextBlinkDelay(Math.random()));
    };
    next();
    return () => clearTimeout(timer);
  }, [animate, mood, follow, blink, glanceX, glanceY]);

  // Petit bond de joie quand il devient content.
  useEffect(() => {
    if (!animate || mood !== "content") return;
    hop.value = withSequence(
      withTiming(1, { duration: 170, easing: Easing.out(Easing.quad) }),
      withSpring(0, { damping: 7, stiffness: 170 }),
    );
  }, [animate, mood, hop]);

  // En écoute : une horloge par image (fil d'animation) pour le tremblement, la danse et le lissage du niveau.
  const frame = useFrameCallback((f) => {
    const dt = f.timeSincePreviousFrame ?? 16;
    phase.value += dt;
    lvl.value = smoothLevel(lvl.value, source.value, dt);
  }, false);
  const listening = animate && mood === "ecoute";
  useEffect(() => {
    frame.setActive(listening);
    listen.value = withTiming(listening ? 1 : 0, { duration: 250 });
    if (!listening) lvl.value = withTiming(0, { duration: 400 });
  }, [listening, frame, listen, lvl]);

  const bodyStyle = useAnimatedStyle(() => {
    const t = phase.value;
    const l = lvl.value;
    // Tremblement (lib.py, elioJitter : ±0,8 px sur 96 px, 0,35 s).
    const j = size * 0.009 * listen.value;
    const jx = j * (Math.sin(t / 55) * 0.6 + Math.sin(t / 23) * 0.4);
    const jy = j * (Math.cos(t / 47) * 0.6 + Math.sin(t / 19) * 0.4);
    // Il bouge dans tous les sens quand la voix monte.
    const wx = size * 0.05 * l * Math.sin(t / 210);
    const wy = size * 0.035 * l * Math.sin(t / 160 + 1);
    const rot = 9 * l * Math.sin(t / 260);
    return {
      transform: [
        { translateX: jx + wx },
        { translateY: -size * 0.03 * float.value - size * 0.12 * hop.value + jy + wy },
        { rotate: `${rot}deg` },
        { scale: 1 + 0.07 * l },
      ],
    };
  });

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.75 + 0.25 * lvl.value,
    transform: [{ scale: 1 + 0.45 * lvl.value }],
  }));

  const ringStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-18 + (sway.value - 0.5) * 6}deg` }] }));

  const ringSize = size * RING;
  const moonSize = moonLook ? 2 * moonLook.radius * size : (2 * MOON_R * ringSize) / 100;
  const moon = (front: boolean) => {
    "worklet";
    const a = orbit.value;
    const depth = Math.sin(a);
    return {
      opacity: front ? Math.min(1, Math.max(0, depth * 6)) : Math.min(1, Math.max(0, -depth * 6)) * 0.45,
      transform: [
        { translateX: (ringSize * (50 + 47 * Math.cos(a))) / 100 - moonSize / 2 },
        { translateY: (ringSize * (50 + 13 * depth)) / 100 - moonSize / 2 },
      ],
    };
  };
  const moonFront = useAnimatedStyle(() => moon(true));
  const moonBack = useAnimatedStyle(() => moon(false));

  const eyesStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: gx.value * size * GAZE_X }, { translateY: gy.value * size * GAZE_Y }],
  }));
  const blinkStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: blink.value }] }));

  const ringBox = { width: ringSize, height: ringSize, left: (size - ringSize) / 2, top: (size - ringSize) / 2 };
  const moonBox = { width: moonSize, height: moonSize, borderRadius: moonSize / 2, backgroundColor: moonLook ? "transparent" : CYAN };

  return (
    <Animated.View
      ref={ref}
      collapsable={false}
      style={[{ width: size, height: size }, style]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {follow && animate && mood !== "dort" ? (
        <GazeDriver target={ref} gx={gx} gy={gy} glanceX={glanceX} glanceY={glanceY} reach={Math.max(140, size * 2.2)} />
      ) : null}
      <Animated.View style={[StyleSheet.absoluteFill, bodyStyle]}>
        {halo ? (
          <Animated.View style={[styles.abs, { left: -size / 2, top: -size / 2 + size * 0.12 }, haloStyle]}>
            <Halo size={size} />
          </Animated.View>
        ) : null}
        {behind}
        {ring ? (
          <Animated.View style={[styles.abs, ringBox, ringStyle]}>
            <RingArt size={size} front={false} />
            <Animated.View style={[styles.moon, moonBox, moonBack]}>{moonLook?.art}</Animated.View>
          </Animated.View>
        ) : null}
        <Body size={size} />
        <Animated.View style={[StyleSheet.absoluteFill, eyesStyle]}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.blink, blinkStyle]}>
            <Animated.View key={mood} entering={!reduceMotion ? FadeIn.duration(180) : undefined} style={StyleSheet.absoluteFill}>
              <Svg width={size} height={size} viewBox="0 0 100 100">
                <Face mood={mood} />
              </Svg>
            </Animated.View>
          </Animated.View>
        </Animated.View>
        {ring ? (
          <Animated.View style={[styles.abs, ringBox, ringStyle]}>
            <RingArt size={size} front />
            <Animated.View style={[styles.moon, moonBox, moonFront]}>{moonLook?.art}</Animated.View>
          </Animated.View>
        ) : null}
        {front}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  abs: { position: "absolute" },
  moon: { position: "absolute", left: 0, top: 0 },
  blink: { transformOrigin: "50% 46%" },
});
