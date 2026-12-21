// Direction artistique v2 « Verre de nuit » (validée par joe le 21.12) : app noire, sobre, esprit liquid glass.
// Source de vérité des maquettes : elio-design/gen/lib.py (jetons) et v2.py (écrans).
// Deux couleurs seulement : cyan (Elio, actions, tâches) et violet (cours), du gris, et du rouge pour les erreurs.
// Pas de halo lumineux de fond, pas de mode clair.

import type { TextStyle, ViewStyle } from "react-native";

export type Palette = {
  /** Fond de toute l'app. */
  bg: string;
  /** Verre des cartes : blanc à 5,5 % posé sur le fond. */
  surface: string;
  /** Verre un peu plus dense : champs, boutons secondaires, segments actifs. */
  surface2: string;
  ink: string;
  ink2: string;
  ink3: string;
  /** Séparateur entre deux lignes d'une même carte. */
  line: string;
  /** Liseré des cartes en verre. */
  edge: string;
  /** Reflet du haut des cartes (le « bord de verre »). */
  highlight: string;
  /** Cyan : Elio, actions, tâches. */
  accent: string;
  accentSoft: string;
  accentEdge: string;
  /** Texte posé sur le cyan (presque noir). */
  onAccent: string;
  /** Les tâches partagent le cyan d'Elio. */
  task: string;
  taskSoft: string;
  /** Violet : les cours. */
  school: string;
  schoolSoft: string;
  /** Gris neutre : le reste (rendez-vous, personnes). */
  neutral: string;
  neutralSoft: string;
  danger: string;
  dangerSoft: string;
};

export const palette: Palette = {
  bg: "#050608",
  surface: "rgba(255, 255, 255, 0.055)",
  surface2: "rgba(255, 255, 255, 0.10)",
  ink: "#F2F5FA",
  ink2: "#A3ABBA",
  ink3: "#808899",
  line: "rgba(255, 255, 255, 0.06)",
  edge: "rgba(255, 255, 255, 0.11)",
  highlight: "rgba(255, 255, 255, 0.10)",
  accent: "#3BE8FF",
  accentSoft: "rgba(59, 232, 255, 0.08)",
  accentEdge: "rgba(59, 232, 255, 0.33)",
  onAccent: "#05060A",
  task: "#3BE8FF",
  taskSoft: "rgba(59, 232, 255, 0.08)",
  school: "#A68BFF",
  schoolSoft: "rgba(166, 139, 255, 0.13)",
  neutral: "#C9CFDA",
  neutralSoft: "rgba(138, 147, 166, 0.13)",
  danger: "#FF6B6B",
  dangerSoft: "rgba(255, 107, 107, 0.10)",
};

/** Dégradé de l'orbe d'Elio, du reflet au cœur (lib.py, orb()). */
export const orbStops = [
  { offset: 0, color: "#F2FEFF" },
  { offset: 0.16, color: "#7FF3FF" },
  { offset: 0.34, color: "#3BE8FF" },
  { offset: 0.72, color: "#6A5CFF" },
  { offset: 1, color: "#22125A" },
] as const;

/** Polices chargées au lancement (app/_layout.tsx). Avec une police personnalisée, la graisse passe par la famille. */
export const font = {
  display: "Unbounded_600SemiBold",
  displayBold: "Unbounded_700Bold",
  displayMedium: "Unbounded_500Medium",
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  bold: "Geist_700Bold",
  mono: "GeistMono_500Medium",
  monoRegular: "GeistMono_400Regular",
  monoSemibold: "GeistMono_600SemiBold",
} as const;

export const radius = 22;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

/** Échelle typographique (maquettes v2). */
export const type = {
  /** Gros titre d'écran (Unbounded). */
  largeTitle: { fontFamily: font.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  title: { fontFamily: font.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  headline: { fontFamily: font.semibold, fontSize: 16, lineHeight: 21 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 23 },
  callout: { fontFamily: font.regular, fontSize: 15, lineHeight: 21 },
  footnote: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  subhead: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20 },
  caption: { fontFamily: font.medium, fontSize: 12, lineHeight: 16 },
  /** Petite ligne en capitales espacées (Geist Mono), au-dessus d'un titre. */
  eyebrow: { fontFamily: font.mono, fontSize: 11.5, letterSpacing: 1.6, textTransform: "uppercase" },
  /** Heures, compteurs, étiquettes techniques. */
  mono: { fontFamily: font.mono, fontSize: 13, fontVariant: ["tabular-nums"] },
  /** Ligne de la to-do : grande et lisible. */
  todo: { fontFamily: font.medium, fontSize: 17, lineHeight: 22 },
  button: { fontFamily: font.semibold, fontSize: 15.5 },
} satisfies Record<string, TextStyle>;

/** Carte en verre : fond translucide, liseré fin et reflet en haut (pas d'ombre portée sur fond noir). */
export function glass(p: Palette = palette): ViewStyle {
  return {
    backgroundColor: p.surface,
    borderColor: p.edge,
    borderWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.16)",
  };
}

/** L'app est toujours sombre : le hook reste pour garder un seul point d'accès aux couleurs. */
export function useTheme(): Palette {
  return palette;
}
