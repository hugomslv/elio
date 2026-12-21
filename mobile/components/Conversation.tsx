// Échanges récents avec Elio (écran Parler) : tes messages à droite en verre teinté cyan,
// les réponses d'Elio à gauche avec la mascotte, et l'indicateur « Elio réfléchit » (trois points).

import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import type { ChatMessage } from "../lib/chat";
import { glass, radius, type, useTheme } from "../theme";
import { ElioMark } from "./ElioMark";
import { Icon } from "./Icon";
import { Rise } from "./Rise";
import { Button } from "./ui";

/** Ligne d'Elio : son logo à gauche, la bulle à droite. */
function FromElio({ children, thinking = false }: { children: ReactNode; thinking?: boolean }) {
  return (
    <View style={styles.elioRow}>
      <ElioMark size={24} mood={thinking ? "reflechit" : "repos"} />
      {children}
    </View>
  );
}

function Bubble({ m }: { m: ChatMessage }) {
  const p = useTheme();
  if (m.from === "me") {
    return (
      <View style={[styles.bubble, styles.me, { backgroundColor: p.accentSoft, borderColor: p.accentEdge }]}>
        <Text style={[type.body, { color: p.ink }]}>{m.text}</Text>
      </View>
    );
  }
  if (m.from === "notice") {
    return (
      <View style={[styles.notice, glass(p)]} accessibilityLiveRegion="polite">
        <View style={styles.noticeRow}>
          <Icon name="spark" size={16} color={p.accent} style={{ marginTop: 2 }} />
          <Text style={[type.callout, { color: p.ink, flex: 1 }]}>{m.text}</Text>
        </View>
        {m.action ? (
          <Button
            label={m.action.label}
            onPress={() => WebBrowser.openBrowserAsync(m.action!.url)}
            small
            style={styles.action}
          />
        ) : null}
      </View>
    );
  }
  return (
    <FromElio>
      <View style={[styles.bubble, styles.elio, glass(p)]}>
        <Text style={[type.body, { color: p.ink }]} selectable>
          {m.text}
        </Text>
      </View>
    </FromElio>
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
  const p = useTheme();
  return (
    <FromElio thinking>
      <View
        style={[styles.bubble, styles.elio, styles.typing, glass(p)]}
        accessibilityLabel="Elio réfléchit"
        accessibilityLiveRegion="polite"
      >
        <Dot index={0} />
        <Dot index={1} />
        <Dot index={2} />
      </View>
    </FromElio>
  );
}

export function Conversation({ messages, thinking }: { messages: ChatMessage[]; thinking: boolean }) {
  if (!messages.length && !thinking) return null;
  return (
    <View style={styles.list}>
      {messages.map((m) => (
        <Rise key={m.id}>
          <Bubble m={m} />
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
  list: { gap: 12 },
  elioRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  bubble: { borderRadius: radius, paddingVertical: 11, paddingHorizontal: 15, maxWidth: "84%" },
  me: { alignSelf: "flex-end", borderBottomRightRadius: 6, borderWidth: 1 },
  elio: { borderBottomLeftRadius: 6, flexShrink: 1 },
  typing: { flexDirection: "row", gap: 5, paddingVertical: 16, paddingHorizontal: 16 },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  notice: { borderRadius: radius, padding: 14 },
  noticeRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  action: { alignSelf: "flex-start", marginTop: 12, marginLeft: 26 },
});
