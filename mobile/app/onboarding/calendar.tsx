// Introduction, étape 4 : Google Agenda, puis le lien iCal de l'école (HyperPlanning), facultatif.

import { router } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CheckCircle } from "../../components/CheckCircle";
import { Icon } from "../../components/Icon";
import { IcalField } from "../../components/IcalField";
import { OnboardingFrame } from "../../components/Onboarding";
import { Button } from "../../components/ui";
import { ApiError } from "../../lib/api";
import { useGoogleConnect } from "../../lib/google";
import { useProfile } from "../../lib/profile";
import { useToday } from "../../lib/today";
import { font, glass, radius, type, useTheme } from "../../theme";

export default function CalendarStep() {
  const p = useTheme();
  const { profile, refresh, save } = useProfile();
  const { refresh: refreshToday } = useToday();
  const onGoogleDone = useCallback(() => {
    refresh();
    refreshToday();
  }, [refresh, refreshToday]);
  const google = useGoogleConnect(onGoogleDone);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = () => router.push("/onboarding/message");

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

  const connected = profile?.googleConnected;
  return (
    <OnboardingFrame
      step={4}
      title="Où sont tes cours et tes rendez-vous ?"
      subtitle="Je lis ton agenda pour caser tes tâches dans les vrais trous, jamais par-dessus un cours."
      primary={{ label: url.trim() ? "Enregistrer et continuer" : "Continuer", onPress: submit, busy }}
      onSkip={next}
      error={error}
    >
      <View style={[styles.google, glass(p)]}>
        <Icon name="cal" size={22} color={p.accent} />
        <View style={{ flex: 1 }}>
          <Text style={[type.subhead, { color: p.ink }]}>Google Agenda</Text>
          <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]}>
            {connected ? "Connecté. Elio voit tes rendez-vous." : "Tes rendez-vous, et les tâches qu'Elio y ajoute."}
          </Text>
        </View>
        {connected ? (
          <View accessible accessibilityLabel="Connecté">
            <CheckCircle checked />
          </View>
        ) : (
          <Button
            label="Connecter"
            onPress={google.connect}
            busy={google.busy}
            small
            accessibilityLabel="Connecter Google Agenda"
          />
        )}
      </View>

      <Text style={[type.subhead, styles.label, { color: p.ink }]}>
        Lien iCal de ton école (HyperPlanning) <Text style={{ color: p.ink3, fontFamily: font.regular }}>· facultatif</Text>
      </Text>
      {profile?.hyperplanningConnected ? (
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
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  google: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius, padding: 16 },
  label: { marginTop: 28, marginBottom: 10 },
  note: { marginBottom: 10 },
});
