// Palette et constantes de design d'Elio, reprises de server/app/globals.css.

import { Platform, StyleSheet, useColorScheme, type ViewStyle } from "react-native";

export type Palette = {
  bg: string;
  surface: string;
  surface2: string;
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  /** Liseré des cartes : invisible en clair (l'ombre suffit), discret en sombre où l'ombre ne se voit pas. */
  edge: string;
  accent: string;
  accentSoft: string;
  task: string;
  taskSoft: string;
  school: string;
  schoolSoft: string;
  shadowColor: string;
  shadowOpacity: number;
};

export const light: Palette = {
  bg: "#f5f2ec",
  surface: "#fffdf9",
  surface2: "#efebe3",
  ink: "#1c1a17",
  ink2: "#6f6a62",
  ink3: "#a59f95",
  line: "rgba(28, 26, 23, 0.08)",
  edge: "rgba(28, 26, 23, 0.04)",
  accent: "#e8572f",
  accentSoft: "rgba(232, 87, 47, 0.12)",
  task: "#3f7d5a",
  taskSoft: "rgba(63, 125, 90, 0.12)",
  school: "#5468c4",
  schoolSoft: "rgba(84, 104, 196, 0.12)",
  shadowColor: "#1c1a17",
  shadowOpacity: 0.07,
};

export const dark: Palette = {
  bg: "#121110",
  surface: "#1c1b19",
  surface2: "#262421",
  ink: "#f3efe8",
  ink2: "#a8a197",
  ink3: "#6d675f",
  line: "rgba(255, 255, 255, 0.07)",
  edge: "rgba(255, 255, 255, 0.06)",
  accent: "#ff7a50",
  accentSoft: "rgba(255, 122, 80, 0.16)",
  task: "#6cc093",
  taskSoft: "rgba(108, 192, 147, 0.14)",
  school: "#8c9cf0",
  schoolSoft: "rgba(140, 156, 240, 0.14)",
  shadowColor: "#000000",
  shadowOpacity: 0.35,
};

/** Dégradé de l'icône (server/app/icon.tsx). */
export const brandGradient = ["#f0693f", "#d9462a"] as const;

export const radius = 20;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

/** Échelle typographique façon iOS (police système = SF Pro). */
export const type = {
  largeTitle: { fontSize: 34, fontWeight: "700", letterSpacing: -0.6, lineHeight: 40 },
  title: { fontSize: 22, fontWeight: "700", letterSpacing: -0.3 },
  headline: { fontSize: 17, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 22 },
  callout: { fontSize: 15, lineHeight: 21 },
  footnote: { fontSize: 13, lineHeight: 18 },
  subhead: { fontSize: 15, fontWeight: "600", letterSpacing: -0.1 },
  caption: { fontSize: 12, fontWeight: "600", letterSpacing: 0.1 },
  eyebrow: { fontSize: 13, fontWeight: "600", letterSpacing: 0.8, textTransform: "uppercase" },
} as const;

/** Ombre douce équivalente à --shadow. */
export function shadow(p: Palette): ViewStyle {
  return Platform.select<ViewStyle>({
    ios: {
      shadowColor: p.shadowColor,
      shadowOpacity: p.shadowOpacity,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
    },
    default: { elevation: 2 },
  });
}

/** Carte posée sur le fond : ombre douce et liseré (visible surtout en mode sombre). */
export function raised(p: Palette): ViewStyle {
  return { ...shadow(p), borderColor: p.edge, borderWidth: StyleSheet.hairlineWidth };
}

export function useTheme(): Palette {
  return useColorScheme() === "dark" ? dark : light;
}
