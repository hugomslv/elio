// Introduction, écran 6 : tes proches. Import des Contacts de l'iPhone, facultatif ; les fiches se complètent ensuite.

import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useContactImport } from "../../components/ContactImport";
import { Icon, type IconName } from "../../components/Icon";
import { goToNextStep, OnboardingFrame } from "../../components/Onboarding";
import { IPHONE } from "../../lib/iphoneDevice";
import { type, useTheme } from "../../theme";

const POINTS: { icon: IconName; text: string }[] = [
  { icon: "gift", text: "Je te préviens deux semaines avant chaque anniversaire, le temps de trouver un cadeau." },
  { icon: "people", text: "Chaque personne a sa fiche : ses goûts, vos souvenirs, tes idées cadeaux." },
  { icon: "lock", text: "Je copie le nom et l'anniversaire de ceux que tu coches. Ni numéro, ni adresse." },
];

export default function PeopleStep() {
  const p = useTheme();
  const [added, setAdded] = useState<number | null>(null);
  const contacts = useContactImport(setAdded);
  const next = () => goToNextStep("proches");
  const done = added !== null || !IPHONE;

  return (
    <OnboardingFrame
      step="proches"
      title="Les gens qui comptent"
      subtitle={
        added !== null
          ? `C'est fait : ${added} ${added > 1 ? "personnes sont" : "personne est"} dans Elio. Ouvre une fiche dans Personnes pour la compléter, ou parle-moi d'eux.`
          : IPHONE
            ? "Ajoute-les depuis tes contacts. Tu choisis qui."
            : "Parle-moi d'eux quand tu veux : « Léa adore l'escalade, son anniversaire c'est le 9 mars. »"
      }
      primary={done ? { label: "Continuer", onPress: next } : { label: "Choisir dans mes contacts", onPress: contacts.start, busy: contacts.busy }}
      onSkip={done ? undefined : next}
      skipLabel="Plus tard"
    >
      <View style={styles.points}>
        {POINTS.slice(0, IPHONE ? 3 : 2).map((x) => (
          <View key={x.icon} style={styles.point}>
            <Icon name={x.icon} size={20} color={p.accent} />
            <Text style={[type.callout, { color: p.ink2, flex: 1 }]}>{x.text}</Text>
          </View>
        ))}
      </View>
      {contacts.sheet}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  points: { gap: 18 },
  point: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
});
