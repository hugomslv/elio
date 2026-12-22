// Champ « Lien iCal de ton école (HyperPlanning) » avec une aide repliable.

import { useState } from "react";
import { LayoutAnimation, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { font, glass, type, useTheme } from "../theme";
import { Icon } from "./Icon";

const HELP = [
  "Ouvre ton emploi du temps dans HyperPlanning (souvent sur le site ou l'espace élève de ton école).",
  "Cherche l'option d'export, en général une icône ou un menu «\u00a0Exporter\u00a0» près de l'emploi du temps.",
  "Choisis iCal (ou «\u00a0lien d'abonnement\u00a0») et copie le lien proposé, puis colle-le ici.",
];

export function IcalField({
  value,
  onChangeText,
  onSubmit,
  placeholder = "https://…",
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
}) {
  const p = useTheme();
  const [open, setOpen] = useState(false);

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((o) => !o);
  };

  return (
    <View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={p.ink3}
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="URL"
        returnKeyType="done"
        selectionColor={p.accent}
        style={[styles.input, glass(p), { color: p.ink }]}
        accessibilityLabel="Lien iCal de ton école"
      />
      <Pressable onPress={toggle} hitSlop={8} style={styles.helpToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Icon name="alert" size={16} color={p.school} />
        <Text style={[type.footnote, { color: p.school, fontFamily: font.semibold }]}>Où trouver ce lien ?</Text>
        <Icon name="down" size={14} color={p.school} style={open ? styles.flip : undefined} />
      </Pressable>
      {open ? (
        <View style={[styles.help, { backgroundColor: p.schoolSoft }]}>
          {HELP.map((line, i) => (
            <View key={line} style={styles.helpLine}>
              <Text style={[type.footnote, styles.helpNumber, { color: p.school }]}>{i + 1}</Text>
              <Text style={[type.footnote, { color: p.ink, flex: 1 }]}>{line}</Text>
            </View>
          ))}
          <Text style={[type.footnote, { color: p.ink2, marginTop: 4 }]}>
            Les menus varient selon les écoles. Si tu ne trouves pas, demande le lien iCal de ton emploi du temps au secrétariat.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, fontFamily: font.regular },
  helpToggle: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 10, alignSelf: "flex-start" },
  help: { borderRadius: 16, padding: 14, marginTop: 10, gap: 8 },
  helpLine: { flexDirection: "row", gap: 10 },
  helpNumber: { fontFamily: font.monoSemibold, width: 12 },
  flip: { transform: [{ rotate: "180deg" }] },
});
