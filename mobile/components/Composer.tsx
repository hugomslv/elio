// Zone « Dis-le à Elio » de l'écran Parler : grandit avec le texte ; le micro du clavier iPhone fait la dictée.

import type { ComponentRef, Ref } from "react";
import { Keyboard, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useChat } from "../lib/chat";
import { font, glass, useTheme } from "../theme";
import { Icon } from "./Icon";

export function Composer({
  onSent,
  inputRef,
  onBlur,
  placeholder = "Dis-le à Elio…",
}: {
  onSent?: () => void;
  inputRef?: Ref<ComponentRef<typeof TextInput>>;
  onBlur?: () => void;
  placeholder?: string;
}) {
  const p = useTheme();
  // Le brouillon vit dans le contexte : les suggestions peuvent le remplir.
  const { send, thinking, draft: text, setDraft: setText } = useChat();
  const canSend = text.trim().length > 0 && !thinking;

  const submit = async () => {
    if (!canSend) return;
    const value = text;
    setText("");
    Keyboard.dismiss();
    onSent?.();
    // En cas d'échec, on rend le texte pour pouvoir réessayer sans tout retaper.
    if (!(await send(value)).ok) setText((current) => current || value);
  };

  return (
    <View style={[styles.box, glass(p)]}>
      <TextInput
        ref={inputRef}
        value={text}
        onChangeText={setText}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={p.ink3}
        style={[styles.input, { color: p.ink }]}
        multiline
        maxLength={2000}
        selectionColor={p.accent}
        keyboardAppearance="dark"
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
        <Icon name="up" size={22} color={p.onAccent} strokeWidth={2.2} />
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
    paddingVertical: 6,
    paddingRight: 6,
    paddingLeft: 18,
  },
  input: {
    flex: 1,
    fontFamily: font.regular,
    fontSize: 16,
    lineHeight: 21,
    paddingTop: 10,
    paddingBottom: 10,
    minHeight: 40,
    maxHeight: 140,
  },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
});
