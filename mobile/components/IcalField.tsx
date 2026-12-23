// Champ « Lien iCal » avec une aide repliable : celle de HyperPlanning (école) ou d'un lien iCal quelconque (ELIO-52).

import { useState } from "react";
import { LayoutAnimation, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { font, glass, type, useTheme } from "../theme";
import { Icon } from "./Icon";

const HELP = {
  school: {
    steps: [
      "Ouvre ton emploi du temps dans HyperPlanning (souvent sur le site ou l'espace élève de ton école).",
      "Cherche l'option d'export, en général une icône ou un menu «\u00a0Exporter\u00a0» près de l'emploi du temps.",
      "Choisis iCal (ou «\u00a0lien d'abonnement\u00a0») et copie le lien proposé, puis colle-le ici.",
    ],
    note: "Les menus varient selon les écoles. Si tu ne trouves pas, demande le lien iCal de ton emploi du temps au secrétariat.",
    a11y: "Lien iCal de ton école",
  },
  ical: {
    steps: [
      "Ouvre l'agenda à ajouter sur son site (Moodle, club, application de réservation…).",
      "Cherche «\u00a0Exporter\u00a0», «\u00a0iCal\u00a0», «\u00a0S'abonner\u00a0» ou «\u00a0Lien d'abonnement\u00a0». Dans Moodle : Agenda > Exporter l'agenda.",
      "Copie le lien proposé (il finit souvent par .ics), puis colle-le ici.",
    ],
    note: "Elio lit ce lien sans jamais rien y écrire. Garde-le pour toi : il donne accès à cet agenda.",
    a11y: "Lien iCal",
  },
};

export function IcalField({
  value,
  onChangeText,
  onSubmit,
  placeholder = "https://…",
  kind = "school",
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  /** school : lien HyperPlanning de l'école ; ical : n'importe quel lien iCal. */
  kind?: keyof typeof HELP;
}) {
  const p = useTheme();
  const help = HELP[kind];
  // Violet pour les cours, cyan pour les autres agendas.
  const tint = kind === "school" ? p.school : p.accent;
  const soft = kind === "school" ? p.schoolSoft : p.accentSoft;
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
        accessibilityLabel={help.a11y}
      />
      <Pressable onPress={toggle} hitSlop={8} style={styles.helpToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Icon name="alert" size={16} color={tint} />
        <Text style={[type.footnote, { color: tint, fontFamily: font.semibold }]}>Où trouver ce lien ?</Text>
        <Icon name="down" size={14} color={tint} style={open ? styles.flip : undefined} />
      </Pressable>
      {open ? (
        <View style={[styles.help, { backgroundColor: soft }]}>
          {help.steps.map((line, i) => (
            <View key={line} style={styles.helpLine}>
              <Text style={[type.footnote, styles.helpNumber, { color: tint }]}>{i + 1}</Text>
              <Text style={[type.footnote, { color: p.ink, flex: 1 }]}>{line}</Text>
            </View>
          ))}
          <Text style={[type.footnote, { color: p.ink2, marginTop: 4 }]}>{help.note}</Text>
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
