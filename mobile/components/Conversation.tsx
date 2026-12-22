// Dernier échange avec Elio (écran Parler, maquette v2) : ce que tu as dit en grande citation,
// « J'ai compris » avec une carte par élément rangé (icône, titre, détail, coche cyan),
// la réponse d'Elio en une ligne, les avis d'erreur, et l'indicateur « Elio réfléchit » (trois points).

import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import type { ChatMessage } from "../lib/chat";
import { heardCard, lastExchange, type HeardTone } from "../lib/heard";
import type { SavedItem } from "../lib/shareLogic";
import { font, glass, type Palette, radius, type, useTheme } from "../theme";
import { CheckCircle } from "./CheckCircle";
import { ElioMark } from "./ElioMark";
import { Icon } from "./Icon";
import { Rise } from "./Rise";
import { Button, SectionLabel } from "./ui";

const TONE: Record<HeardTone, (p: Palette) => string> = {
  school: (p) => p.school,
  accent: (p) => p.accent,
  neutral: (p) => p.neutral,
};

/** « J'ai compris » : une carte par élément rangé. */
function Heard({ saved }: { saved: SavedItem[] }) {
  const p = useTheme();
  return (
    <View style={styles.heard}>
      <SectionLabel>J'ai compris</SectionLabel>
      {saved.map((item, i) => {
        const card = heardCard(item);
        return (
          <Rise key={`${item.kind}-${item.label}`} index={i}>
            <View style={[styles.card, glass(p)]} accessible accessibilityLabel={`${card.title}, ${card.detail}, rangé`}>
              <Icon name={card.icon} size={18} color={TONE[card.tone](p)} />
              <View style={styles.cardText}>
                <Text style={[styles.cardTitle, { color: p.ink }]} numberOfLines={2}>
                  {card.title}
                </Text>
                <Text style={[styles.cardDetail, { color: p.ink3 }]} numberOfLines={1}>
                  {card.detail}
                </Text>
              </View>
              <CheckCircle checked size={26} />
            </View>
          </Rise>
        );
      })}
    </View>
  );
}

/** Ce qui suit ta phrase : les cartes de ce qu'Elio a rangé, sa réponse, ou un avis. */
function Answer({ m }: { m: ChatMessage }) {
  const p = useTheme();
  if (m.from === "notice") {
    return (
      <View style={[styles.notice, glass(p)]} accessibilityLiveRegion="polite">
        <View style={styles.noticeRow}>
          <Icon name="spark" size={16} color={p.accent} style={{ marginTop: 2 }} />
          <Text style={[type.callout, { color: p.ink, flex: 1 }]}>{m.text}</Text>
        </View>
        {m.action ? (
          <Button label={m.action.label} onPress={() => WebBrowser.openBrowserAsync(m.action!.url)} small style={styles.action} />
        ) : null}
      </View>
    );
  }
  return (
    <View style={styles.answer}>
      {m.saved?.length ? <Heard saved={m.saved} /> : null}
      <View style={styles.reply} accessibilityLiveRegion="polite">
        <ElioMark size={22} mood="repos" />
        <Text style={[type.callout, { color: p.ink2, flex: 1 }]} selectable>
          {m.text}
        </Text>
      </View>
    </View>
  );
}

/** Un point qui sautille, décalé selon sa position. */
function Dot({ index }: { index: number }) {
  const p = useTheme();
  const v = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(index * 150),
        Animated.timing(v, { toValue: 1, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 300, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.delay((2 - index) * 150 + 200),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, index]);

  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const opacity = v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });
  return <Animated.View style={[styles.dot, { backgroundColor: p.ink2, opacity, transform: [{ translateY }] }]} />;
}

function Thinking() {
  return (
    <View style={styles.reply} accessibilityLabel="Elio réfléchit" accessibilityLiveRegion="polite">
      <ElioMark size={22} mood="reflechit" />
      <View style={styles.typing}>
        <Dot index={0} />
        <Dot index={1} />
        <Dot index={2} />
      </View>
    </View>
  );
}

export function Conversation({ messages, thinking }: { messages: ChatMessage[]; thinking: boolean }) {
  const p = useTheme();
  const exchange = lastExchange(messages);
  if (!exchange) return null;
  return (
    <View style={styles.list}>
      <Rise key={exchange.said.id}>
        <Text style={[styles.quote, { color: p.ink }]} accessibilityLabel={`Tu as dit : ${exchange.said.text}`}>
          « {exchange.said.text} »
        </Text>
      </Rise>
      {exchange.after.map((m) => (
        <Rise key={m.id}>
          <Answer m={m} />
        </Rise>
      ))}
      {thinking ? (
        <Rise>
          <Thinking />
        </Rise>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  quote: { fontFamily: font.medium, fontSize: 22, lineHeight: 31 },
  answer: { gap: 14 },
  heard: { gap: 8 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14 },
  cardText: { flex: 1, gap: 2 },
  cardTitle: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20 },
  cardDetail: { fontFamily: font.regular, fontSize: 12.5, lineHeight: 17 },
  reply: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  typing: { flexDirection: "row", gap: 5, paddingVertical: 8 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  notice: { borderRadius: radius, padding: 14 },
  noticeRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  action: { alignSelf: "flex-start", marginTop: 12, marginLeft: 26 },
});
