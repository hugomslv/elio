// Logo d'Elio : l'unique emplacement du logo dans l'app. C'est la mascotte (logo C « En orbite »,
// choisi par joe), avec le mot « elio » à côté quand on demande `wordmark`.

import { StyleSheet, Text, View } from "react-native";
import { font, useTheme } from "../theme";
import { ElioMascot, type Mood } from "./ElioMascot";

export function ElioMark({ size = 30, wordmark = false, mood }: { size?: number; wordmark?: boolean; mood?: Mood }) {
  const p = useTheme();
  if (!wordmark) return <ElioMascot size={size} mood={mood} />;
  return (
    <View style={styles.row} accessible accessibilityRole="image" accessibilityLabel="Elio">
      <ElioMascot size={size} mood={mood} />
      <Text style={[styles.word, { color: p.ink, fontSize: size * 0.74 }]}>elio</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  word: { fontFamily: font.display, letterSpacing: -0.7 },
});
