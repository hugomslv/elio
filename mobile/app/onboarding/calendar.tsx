// Introduction, étape 4 : Google Agenda, puis le lien iCal de l'école (HyperPlanning), facultatif.

import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { IcalField } from "../../components/IcalField";
import { OnboardingFrame } from "../../components/Onboarding";
import { ApiError } from "../../lib/api";
import { useGoogleConnect } from "../../lib/google";
import { useProfile } from "../../lib/profile";
import { useToday } from "../../lib/today";
import { radius, type, useTheme } from "../../theme";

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
      <View style={[styles.google, { backgroundColor: p.schoolSoft }]}>
        <View style={[styles.googleIcon, { backgroundColor: p.school }]}>
          <Ionicons name="calendar" size={20} color="white" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[type.subhead, { color: p.ink }]}>Google Agenda</Text>
          <Text style={[type.footnote, { color: p.ink2, marginTop: 2 }]}>
            {connected ? "Connecté. Elio voit tes rendez-vous." : "Tes rendez-vous, et les tâches qu'Elio y ajoute."}
          </Text>
        </View>
        {connected ? (
          <Ionicons name="checkmark-circle" size={28} color={p.task} accessibilityLabel="Connecté" />
        ) : (
          <Pressable
            onPress={google.connect}
            disabled={google.busy}
            style={({ pressed }) => [styles.connect, { backgroundColor: p.school }, (pressed || google.busy) && { opacity: 0.8 }]}
            accessibilityRole="button"
            accessibilityLabel="Connecter Google Agenda"
          >
            {google.busy ? <ActivityIndicator color="white" size="small" /> : <Text style={styles.connectText}>Connecter</Text>}
          </Pressable>
        )}
      </View>

      <Text style={[type.subhead, styles.label, { color: p.ink }]}>
        Lien iCal de ton école (HyperPlanning) <Text style={{ color: p.ink3, fontWeight: "400" }}>· facultatif</Text>
      </Text>
      {profile?.hyperplanningConnected ? (
        <Text style={[type.footnote, styles.note, { color: p.task }]}>Un lien est déjà enregistré. Colles-en un autre pour le remplacer.</Text>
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
  googleIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  connect: { borderRadius: 99, paddingHorizontal: 16, minHeight: 38, minWidth: 96, alignItems: "center", justifyContent: "center" },
  connectText: { color: "white", fontWeight: "600", fontSize: 15 },
  label: { marginTop: 28, marginBottom: 10 },
  note: { marginBottom: 10 },
});
