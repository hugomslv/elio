// La carte de la série, en haut d'Aujourd'hui (ELIO-42) : l'orbite, le compteur et quoi faire pour tenir le jour.

import { router } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { daysLabel, orbitFill, streakHint } from "../../lib/streak";
import type { Streak } from "../../lib/types";
import { type, useTheme } from "../../theme";
import { ElioMascot } from "../ElioMascot";
import { Icon } from "../Icon";
import { Card } from "../ui";
import { OrbitRing } from "./OrbitRing";

export function StreakCard({ streak, openTasks }: { streak: Streak; openTasks: number }) {
  const p = useTheme();
  const hint = streakHint(streak, openTasks);
  return (
    <Card onPress={() => router.push("/streak")} style={styles.card} accessibilityLabel={`Ma série : ${daysLabel(streak.current)}. ${hint}`}>
      <OrbitRing size={66} fill={orbitFill(streak.current)} stroke={7}>
        <ElioMascot size={38} mood={streak.heldToday ? "content" : "repos"} halo={false} />
      </OrbitRing>
      <View style={styles.text}>
        <Text style={[type.title, { color: p.ink, fontSize: 19, lineHeight: 24 }]} maxFontSizeMultiplier={1.4}>
          {daysLabel(streak.current)}
        </Text>
        <Text style={[type.footnote, { color: p.ink2 }]}>{hint}</Text>
      </View>
      <Icon name="chev" size={18} color={p.ink3} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 14, marginBottom: 22 },
  text: { flex: 1, gap: 4 },
});
