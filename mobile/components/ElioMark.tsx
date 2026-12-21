// Logo d'Elio : l'unique emplacement du logo dans l'app. joe choisira le logo définitif plus tard ;
// en attendant, c'est l'orbe. Le mot « elio » s'affiche à côté avec `wordmark`.

import { StyleSheet, Text, View } from "react-native";
import { font, useTheme } from "../theme";
import { Orb } from "./Orb";

export function ElioMark({ size = 30, wordmark = false }: { size?: number; wordmark?: boolean }) {
  const p = useTheme();
  if (!wordmark) return <Orb size={size} glow={size >= 40} />;
  return (
    <View style={styles.row} accessible accessibilityRole="image" accessibilityLabel="Elio">
      <Orb size={size} glow={false} />
      <Text style={[styles.word, { color: p.ink, fontSize: size * 0.74 }]}>elio</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  word: { fontFamily: font.display, letterSpacing: -0.7 },
});
