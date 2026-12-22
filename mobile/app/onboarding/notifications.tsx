// Introduction, écran 5 : ce qu'Elio envoie (brief du matin, rappels de la journée, rappel du soir, anniversaires J-14 et jour J),
// puis la fenêtre système d'autorisation. Même logique que l'écran /notifications : « Plus tard » est
// retenu, et l'inscription faite dans app/_layout.tsx (usePushRegistration) reprend après l'introduction.

import { useEffect, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { Icon, type IconName } from "../../components/Icon";
import { goToNextStep, OnboardingFrame } from "../../components/Onboarding";
import { notificationsView, spokenTime, type NotificationsView } from "../../lib/onboarding";
import { canNotify, readPermission, rememberDismissed, requestAndRegister } from "../../lib/pushDevice";
import { useProfile } from "../../lib/profile";
import { font, type, useTheme } from "../../theme";

const NOTE: Record<Exclude<NotificationsView, "ask">, string> = {
  on: "Les notifications sont déjà activées.",
  off: "Les notifications sont coupées pour Elio. Tu peux les rallumer dans les Réglages du téléphone.",
  unavailable: "Pas de notifications sur cet appareil. Elles marcheront dans l'app installée.",
};

export default function NotificationsStep() {
  const p = useTheme();
  const { profile } = useProfile();
  const [view, setView] = useState<NotificationsView | null>(null);
  const [busy, setBusy] = useState(false);
  const morning = spokenTime(profile?.settings.morningTime ?? "07:00");
  const next = () => goToNextStep("notifications");

  useEffect(() => {
    const available = canNotify();
    if (!available) return setView("unavailable");
    readPermission()
      .then((perm) => setView(notificationsView(true, perm)))
      .catch(() => setView("ask"));
  }, []);

  const MOMENTS: { icon: IconName; title: string; body: string }[] = [
    { icon: "sun", title: "Le brief du matin", body: `À ${morning}, ta journée dans l'ordre : cours, rendez-vous, tâches.` },
    { icon: "clock", title: "Dans la journée", body: "10 minutes avant, puis pour savoir si c'est fait. Tu peux couper dans les réglages." },
    { icon: "bell", title: "Le rappel du soir", body: "Le bilan de ta journée, et ce qui glisse à demain." },
    { icon: "gift", title: "Les anniversaires", body: "Deux semaines avant (J-14), pour le cadeau, puis le jour J." },
  ];

  const enable = async () => {
    setBusy(true);
    // Refus ou erreur : iOS ne redemandera plus, on continue simplement.
    await requestAndRegister().catch(() => false);
    setBusy(false);
    next();
  };

  const later = () => {
    // Même effet que « Plus tard » sur l'écran /notifications : pas de nouvelle demande avant 14 jours.
    rememberDismissed().catch(() => undefined);
    next();
  };

  const ask = view === "ask";
  return (
    <OnboardingFrame
      step="notifications"
      title="Je te préviens, sans te déranger"
      subtitle="Tu choisis lesquelles tu gardes. Jamais de pub."
      primary={ask ? { label: "Activer les notifications", onPress: enable, busy } : { label: "Continuer", onPress: next, disabled: view === null }}
      onSkip={ask ? later : next}
      skipLabel={ask ? "Plus tard" : "Passer"}
    >
      <View style={styles.list}>
        {MOMENTS.map((m) => (
          <View key={m.title} style={styles.row} accessible accessibilityLabel={`${m.title}. ${m.body}`}>
            <View style={[styles.icon, { backgroundColor: p.accentSoft }]}>
              <Icon name={m.icon} size={18} color={p.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[type.subhead, { color: p.ink }]}>{m.title}</Text>
              <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]}>{m.body}</Text>
            </View>
          </View>
        ))}
      </View>
      {view && view !== "ask" ? (
        <Text style={[type.footnote, styles.note, { color: view === "on" ? p.accent : p.ink3 }]} accessibilityLiveRegion="polite">
          {NOTE[view]}
          {view === "off" ? (
            <Text style={{ color: p.accent, fontFamily: font.semibold }} onPress={() => Linking.openSettings()} accessibilityRole="link">
              {" "}Ouvrir les Réglages
            </Text>
          ) : null}
        </Text>
      ) : null}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  list: { gap: 18 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  note: { marginTop: 24 },
});
