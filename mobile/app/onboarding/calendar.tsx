// Introduction, écran 5 : tes agendas. Les apps de l'iPhone d'abord, puis Google, iCloud et Outlook (mêmes composants que
// les Réglages), ou plus tard ; le lien iCal de l'école (HyperPlanning) est facultatif et replié.

import { useCallback, useState } from "react";
import { LayoutAnimation, Pressable, StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { CalendarsSection } from "../../components/CalendarsSection";
import { CheckCircle } from "../../components/CheckCircle";
import { Icon } from "../../components/Icon";
import { IcalField } from "../../components/IcalField";
import { IphoneSection } from "../../components/IphoneSection";
import { goToNextStep, OnboardingFrame } from "../../components/Onboarding";
import { Button } from "../../components/ui";
import { ApiError } from "../../lib/api";
import { useGoogleAvailable, useGoogleConnect } from "../../lib/google";
import { useProfile } from "../../lib/profile";
import { useToday } from "../../lib/today";
import { glass, radius, type, useTheme } from "../../theme";

export default function CalendarStep() {
  const p = useTheme();
  const { profile, refresh, save } = useProfile();
  const { refresh: refreshToday } = useToday();
  const onGoogleDone = useCallback(() => {
    refresh();
    refreshToday();
  }, [refresh, refreshToday]);
  const google = useGoogleConnect(onGoogleDone);
  const googleOk = useGoogleAvailable() === true;
  const reduceMotion = useReducedMotion();
  const [icalOpen, setIcalOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = () => goToNextStep("agendas");

  const submit = async () => {
    if (!url.trim()) return next();
    setBusy(true);
    setError(null);
    try {
      // Le serveur lit le calendrier avant de l'enregistrer : son message dit ce qui coince.
      await save({ hyperplanningUrl: url });
      refreshToday();
      next();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Le lien n'a pas pu être enregistré. Réessaie.");
    } finally {
      setBusy(false);
    }
  };

  const openIcal = () => {
    // « Réduire les animations » : le champ apparaît sans glisser.
    if (!reduceMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setIcalOpen(true);
  };

  const connected = !!profile?.googleConnected;
  const hasIcal = !!profile?.hyperplanningConnected;
  return (
    <OnboardingFrame
      step="agendas"
      title="Tes agendas"
      subtitle="Je lis tes rendez-vous et tes cours pour caser tes tâches dans les vrais trous, jamais par-dessus."
      primary={{ label: url.trim() ? "Enregistrer et continuer" : "Continuer", onPress: submit, busy }}
      onSkip={next}
      skipLabel="Plus tard"
      error={error}
    >
      <IphoneSection contacts={false} />

      {/* Google : seulement si le serveur a ses clés (ou s'il est déjà relié). */}
      {connected || googleOk ? (
      <View style={[styles.google, glass(p)]}>
        <Icon name="cal" size={20} color={p.accent} />
        <View style={{ flex: 1 }}>
          <Text style={[type.subhead, { color: p.ink }]}>Google Agenda</Text>
          <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]}>
            {connected ? "Relié. Elio voit tes rendez-vous." : "Tes rendez-vous, et les tâches qu'Elio y ajoute."}
          </Text>
        </View>
        {connected ? (
          <View accessible accessibilityLabel="Google Agenda relié">
            <CheckCircle checked />
          </View>
        ) : (
          <Button label="Relier" onPress={google.connect} busy={google.busy} small kind="glass" accessibilityLabel="Relier Google Agenda" />
        )}
      </View>
      ) : null}

      {/* iCloud et Outlook : n'apparaissent que si le serveur les propose. */}
      <View style={styles.others}>
        <CalendarsSection />
      </View>

      {icalOpen ? (
        <View>
          <Text style={[type.subhead, styles.label, { color: p.ink }]}>Lien iCal de ton école (HyperPlanning)</Text>
          {hasIcal ? (
            <Text style={[type.footnote, styles.note, { color: p.accent }]}>Un lien est déjà enregistré. Colles-en un autre pour le remplacer.</Text>
          ) : null}
          <IcalField
            value={url}
            onChangeText={(v) => {
              setUrl(v);
              setError(null);
            }}
            onSubmit={submit}
          />
        </View>
      ) : (
        <Pressable
          onPress={openIcal}
          style={({ pressed }) => [styles.icalLink, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityHint="Affiche le champ pour coller le lien de ton emploi du temps"
        >
          <Icon name={hasIcal ? "check" : "school"} size={18} color={p.school} />
          <Text style={[type.callout, { color: p.ink2, flex: 1 }]}>
            {hasIcal ? "Emploi du temps de l'école relié" : "Ajouter l'emploi du temps de ton école (HyperPlanning)"}
          </Text>
          <Text style={[type.footnote, { color: p.ink3 }]}>{hasIcal ? "Changer" : "Facultatif"}</Text>
        </Pressable>
      )}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  google: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius, padding: 16 },
  others: { marginTop: 10 },
  label: { marginTop: 4, marginBottom: 10 },
  note: { marginBottom: 10 },
  icalLink: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
});
