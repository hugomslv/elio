// Bulles des échanges récents avec Elio, et l'indicateur « Elio réfléchit… ».

import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import type { ChatMessage } from "../lib/chat";
import { radius, shadow, type, useTheme } from "../theme";
import { Rise } from "./Rise";

function Bubble({ m }: { m: ChatMessage }) {
  const p = useTheme();
  if (m.from === "me") {
    return (
      <View style={[styles.bubble, styles.me, { backgroundColor: p.accentSoft }]}>
        <Text style={[type.callout, { color: p.ink }]}>{m.text}</Text>
      </View>
    );
  }
  if (m.from === "notice") {
    return (
      <View style={[styles.bubble, styles.notice, { borderColor: p.accent, backgroundColor: p.surface }]}>
        <View style={styles.noticeRow}>
          <Ionicons name="information-circle" size={18} color={p.accent} />
          <Text style={[type.callout, { color: p.ink, flex: 1 }]}>{m.text}</Text>
        </View>
        {m.action ? (
          <Pressable
            onPress={() => WebBrowser.openBrowserAsync(m.action!.url)}
            style={({ pressed }) => [styles.action, { backgroundColor: p.accent }, pressed && { opacity: 0.85 }]}
            accessibilityRole="link"
          >
            <Text style={styles.actionText}>{m.action.label}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  return (
    <View style={[styles.bubble, styles.elio, { backgroundColor: p.surface }, shadow(p)]}>
      <Text style={[type.callout, { color: p.ink }]}>{m.text}</Text>
    </View>
  );
}

function Thinking() {
  const p = useTheme();
  const v = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 600, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 600, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);

  const opacity = v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] });
  return (
    <View style={[styles.bubble, styles.elio, { backgroundColor: p.surface }, shadow(p)]} accessibilityLiveRegion="polite">
      <Animated.Text style={[type.callout, { color: p.ink2, opacity }]}>Elio réfléchit…</Animated.Text>
    </View>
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
  list: { gap: 10, marginBottom: 28 },
  bubble: { borderRadius: radius, paddingVertical: 12, paddingHorizontal: 16, maxWidth: "88%" },
  me: { alignSelf: "flex-end", borderBottomRightRadius: 6 },
  elio: { alignSelf: "flex-start", borderBottomLeftRadius: 6 },
  notice: { alignSelf: "stretch", maxWidth: "100%", borderWidth: StyleSheet.hairlineWidth },
  noticeRow: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  action: { alignSelf: "flex-start", marginTop: 10, marginLeft: 26, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99 },
  actionText: { color: "white", fontWeight: "600", fontSize: 14 },
});
