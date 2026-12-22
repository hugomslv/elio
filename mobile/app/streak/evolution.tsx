// L'évolution d'Elio (ELIO-42) : sa forme actuelle, le chemin vers la suivante et les cinq formes.

import { router } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../../components/Icon";
import { ElioForm } from "../../components/streak/ElioForm";
import { Eyebrow, IconButton, Title } from "../../components/ui";
import { daysLabel, formProgress, FORMS } from "../../lib/streak";
import { useToday } from "../../lib/today";
import { type, useTheme } from "../../theme";

export default function EvolutionScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { streak } = useToday();
  const total = streak?.total ?? 0;
  const { form, next, left, ratio } = formProgress(total);
  const held = total > 1 ? `${total} jours tenus` : `${total} jour tenu`;

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 }]}
    >
      <View style={styles.top}>
        <IconButton icon="back" label="Retour" onPress={() => router.back()} />
        {streak?.current ? <IconButton icon="share" label="Partager ma série" onPress={() => router.push("/streak/share")} /> : null}
      </View>
      <ElioForm level={form.level} size={112} mood="content" style={styles.big} />
      <View style={styles.text}>
        <Eyebrow>Ton Elio</Eyebrow>
        <Title size={30}>{form.name}</Title>
        <Text style={[type.callout, styles.center, { color: p.ink2 }]}>
          {next ? `${held}. Encore ${daysLabel(left)} et il devient ${next.name}.` : `${held}. Il a atteint sa plus belle forme.`}
        </Text>
      </View>
      <View
        style={[styles.track, { backgroundColor: p.surface2 }]}
        accessibilityRole="progressbar"
        accessibilityLabel={next ? `${total} jours sur ${next.from}` : "Toutes les formes sont débloquées"}
      >
        <View style={[styles.fill, { backgroundColor: p.accent, width: `${ratio * 100}%` }]} />
      </View>
      <View>
        {FORMS.map((f) => {
          const now = f.level === form.level;
          const got = f.level <= form.level;
          return (
            <View
              key={f.level}
              style={[styles.row, now && { backgroundColor: p.surface, borderColor: p.accent }]}
              accessible
              accessibilityLabel={`${f.name}, ${daysLabel(f.from)}, ${now ? "forme actuelle" : got ? "débloquée" : "à débloquer"}`}
            >
              <ElioForm level={f.level} size={27} mood={got ? "repos" : "dort"} halo={false} style={!got && styles.locked} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[type.subhead, { color: got ? p.ink : p.ink2 }]}>{f.name}</Text>
                <Text style={[type.mono, { color: p.ink3, fontSize: 12.5 }]}>{f.from === 1 ? "Jour 1" : daysLabel(f.from)}</Text>
              </View>
              {now ? (
                <Text style={[type.caption, { color: p.accent }]}>Maintenant</Text>
              ) : (
                <Icon name={got ? "check" : "lock"} size={18} color={got ? p.accent : p.ink3} />
              )}
            </View>
          );
        })}
      </View>
      <Text style={[type.footnote, styles.center, { color: p.ink3 }]}>
        Il grandit avec tous tes jours tenus. Il ne redescend jamais, même si ta série s'arrête.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 16 },
  top: { flexDirection: "row", justifyContent: "space-between", zIndex: 1 },
  big: { alignSelf: "center", marginTop: -46, marginBottom: -24 },
  text: { alignItems: "center", gap: 10 },
  center: { textAlign: "center" },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 66, paddingLeft: 8, paddingRight: 16, borderRadius: 20, borderWidth: 1.5, borderColor: "transparent" },
  locked: { opacity: 0.35 },
});
