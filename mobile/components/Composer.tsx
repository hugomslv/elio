// Zone « Dis-le à Elio » : grandit avec le texte ; le micro du clavier iPhone fait la dictée.

import { Ionicons } from "@expo/vector-icons";
import { Keyboard, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useChat } from "../lib/chat";
import { shadow, useTheme } from "../theme";

export function Composer({ onSent }: { onSent?: () => void }) {
  const p = useTheme();
  // Le brouillon vit dans le contexte : les suggestions de l'écran Aujourd'hui peuvent le remplir.
  const { send, thinking, draft: text, setDraft: setText } = useChat();
  const canSend = text.trim().length > 0 && !thinking;

  const submit = async () => {
    if (!canSend) return;
    const value = text;
    setText("");
    Keyboard.dismiss();
    onSent?.();
    // En cas d'échec, on rend le texte pour pouvoir réessayer sans tout retaper.
    if (!(await send(value))) setText((current) => current || value);
  };

  return (
    <View style={[styles.box, { backgroundColor: p.surface, borderColor: p.line }, shadow(p)]}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Dis-le à Elio…"
        placeholderTextColor={p.ink3}
        style={[styles.input, { color: p.ink }]}
        multiline
        maxLength={2000}
        selectionColor={p.accent}
        accessibilityLabel="Message pour Elio"
      />
      <Pressable
        onPress={submit}
        disabled={!canSend}
        style={({ pressed }) => [
          styles.send,
          { backgroundColor: p.accent, opacity: canSend ? 1 : 0.35 },
          pressed && { transform: [{ scale: 0.92 }] },
        ]}
        accessibilityRole="button"
        accessibilityLabel="Envoyer"
      >
        <Ionicons name="arrow-up" size={22} color="white" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    paddingRight: 6,
    paddingLeft: 18,
  },
  input: { flex: 1, fontSize: 16, lineHeight: 21, paddingTop: 10, paddingBottom: 10, minHeight: 40, maxHeight: 140 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
});
