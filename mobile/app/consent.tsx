// Accord avant l'IA : ce qu'Elio envoie, à qui, et pourquoi. Affiché après la connexion, avant tout envoi.

import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioMascot } from "../components/ElioMascot";
import { DeleteAccount } from "../components/DangerZone";
import { Icon, type IconName } from "../components/Icon";
import { Button, Title } from "../components/ui";
import { useGmailAvailable } from "../lib/google";
import { useAiConsent } from "../lib/aiConsent";
import { openPrivacy } from "../lib/sitePages";
import { signOutAndForgetDevice } from "../lib/pushDevice";
import { font, type, useTheme } from "../theme";

const SENT: { icon: IconName; text: string }[] = [
  { icon: "mic", text: "Tes messages, tes notes dictées et ce que tu partages avec Elio" },
  { icon: "cal", text: "Ce qu'il faut de ton agenda, de tes tâches et de tes rappels, y compris ceux de l'iPhone si tu les relies" },
  { icon: "people", text: "Ce qu'il faut de tes fiches (dont les noms et anniversaires pris dans tes contacts) et de tes notes" },
  { icon: "sun", text: "Tes projets et vacances : dates, lieu, personnes et budget" },
  { icon: "send", text: "Les messages que tu prévois, ta ville, ta région et ton trajet en train, si tu les donnes" },
  { icon: "mail", text: "Tes mails récents, seulement si tu relies Gmail" },
];

export default function ConsentScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { accept } = useAiConsent();
  const gmailOk = useGmailAvailable();
  const [leaving, setLeaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const refuse = async () => {
    setLeaving(true);
    await signOutAndForgetDevice().catch(() => undefined);
    setLeaving(false);
  };

  return (
    <View style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 12 }]}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={styles.hero}>
          <ElioMascot size={72} halo={false} />
        </View>
        <Title size={28}>Elio a besoin d'une IA pour te comprendre</Title>
        <Text style={[type.body, { color: p.ink2 }]}>
          Il envoie ces données à Claude, l'IA de la société Anthropic, aux États-Unis :
        </Text>
        <View style={styles.list}>
          {SENT.filter((s) => s.icon !== "mail" || gmailOk).map((s) => (
            <View key={s.icon} style={styles.row}>
              <Icon name={s.icon} size={20} color={p.accent} />
              <Text style={[type.callout, styles.rowText, { color: p.ink }]}>{s.text}</Text>
            </View>
          ))}
        </View>
        <Text style={[type.footnote, { color: p.ink3 }]}>Tu peux retirer ton accord à tout moment dans les Réglages.</Text>
        <Pressable onPress={openPrivacy} hitSlop={10} accessibilityRole="link">
          <Text style={[type.footnote, { color: p.accent, fontFamily: font.semibold }]}>Lire la page de confidentialité</Text>
        </Pressable>
        {/* Le compte existe déjà : on peut le supprimer sans accepter l'IA (règle 5.1.1(v) d'Apple). */}
        <View style={styles.remove}>
          <DeleteAccount quiet onConfirming={setDeleting} />
        </View>
      </ScrollView>
      {deleting ? null : (
        <>
          <Button label="J'accepte" onPress={accept} disabled={leaving} />
          <Button label="Refuser et me déconnecter" kind="ghost" onPress={refuse} busy={leaving} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 24 },
  // La mascotte flotte vers le haut : la marge est dans la zone qui défile, sinon elle serait coupée.
  body: { gap: 16, paddingTop: 12, paddingBottom: 24 },
  hero: { alignItems: "center", marginBottom: 12 },
  list: { gap: 14, paddingVertical: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  rowText: { flex: 1 },
  remove: { gap: 12, marginTop: 8 },
});
