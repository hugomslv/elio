// L'image de la série à partager (ELIO-42), au format story 9:16. Jamais de tâche, d'agenda ni de note dessus.

import { StyleSheet, Text, View } from "react-native";
import { formProgress } from "../../lib/streak";
import { font, type, useTheme } from "../../theme";
import { ElioMascot } from "../ElioMascot";
import { ElioForm } from "./ElioForm";

/** Largeur de la maquette : tout le reste est proportionnel. */
const BASE = 278;

export function ShareCard({ width, current, total, firstName }: { width: number; current: number; total: number; firstName: string | null }) {
  const p = useTheme();
  const k = width / BASE;
  return (
    <View style={[styles.card, { width, height: (width * 16) / 9, paddingTop: 30 * k, paddingBottom: 26 * k, paddingHorizontal: 20 * k }]}>
      <Text allowFontScaling={false} numberOfLines={1} style={[type.eyebrow, { color: p.accent, fontSize: 11.5 * k }]}>
        {firstName ? `La série de ${firstName}` : "Ma série"}
      </Text>
      <ElioForm level={formProgress(total).form.level} size={104 * k} mood="content" />
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ fontFamily: font.display, fontSize: 88 * k, lineHeight: 98 * k, letterSpacing: -3 * k, color: p.ink }}
      >
        {current}
      </Text>
      <Text allowFontScaling={false} style={[type.title, { color: p.ink, fontSize: 19 * k, lineHeight: 25 * k }]}>
        {current > 1 ? "jours d'affilée" : "premier jour"}
      </Text>
      <View style={{ flex: 1 }} />
      <View style={[styles.brand, { gap: 8 * k }]}>
        <ElioMascot size={20 * k} ring={false} follow={false} halo={false} />
        <Text allowFontScaling={false} style={{ fontFamily: font.display, fontSize: 17 * k, letterSpacing: -0.5 * k, color: p.ink }}>
          elio
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: "center", backgroundColor: "#0A0C12" },
  brand: { flexDirection: "row", alignItems: "center" },
});
