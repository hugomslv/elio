// « Elio te parle » (planche) : la mascotte et sa phrase, les heures en gras blanc.

import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { splitTimes } from "../lib/emphasis";
import type { Mood } from "../lib/mascot";
import { font, type, useTheme } from "../theme";
import { ElioMascot } from "./ElioMascot";
import { Card } from "./ui";

type Props = {
  text: string;
  mood?: Mood;
  size?: number;
  lines?: number;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** Boutons sous la phrase (ex. « Parfait » et « Annuler »). */
  children?: ReactNode;
};

export function ElioSays({ text, mood = "repos", size = 30, lines, onPress, accessibilityLabel, children }: Props) {
  const p = useTheme();
  return (
    <Card onPress={onPress} style={styles.card} accessibilityLabel={accessibilityLabel}>
      <View style={styles.row}>
        <ElioMascot size={size} mood={mood} />
        <Text style={[type.callout, { color: p.ink2, flex: 1 }]} numberOfLines={lines}>
          {splitTimes(text).map((r, i) =>
            r.strong ? (
              <Text key={i} style={{ color: p.ink, fontFamily: font.semibold }}>
                {r.text}
              </Text>
            ) : (
              r.text
            ),
          )}
        </Text>
      </View>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
});
