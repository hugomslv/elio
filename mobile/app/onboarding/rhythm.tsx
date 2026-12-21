// Introduction, étape 3 : réveil, coucher, to-do du matin et mode de déplacement des tâches.

import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { MoveModePicker, RhythmFields } from "../../components/RhythmFields";
import { OnboardingFrame } from "../../components/Onboarding";
import { Card } from "../../components/ui";
import { ApiError } from "../../lib/api";
import { nearestSlot, rhythmIssue, timeSlots } from "../../lib/onboarding";
import { useProfile } from "../../lib/profile";
import type { MoveMode, Rhythm } from "../../lib/types";
import { type, useTheme } from "../../theme";

const SLOTS = timeSlots();

export default function RhythmStep() {
  const p = useTheme();
  const { profile, save } = useProfile();
  const s = profile?.settings;
  const [rhythm, setRhythm] = useState<Rhythm>({
    dayStart: nearestSlot(s?.dayStart ?? "07:00", SLOTS),
    dayEnd: nearestSlot(s?.dayEnd ?? "22:00", SLOTS),
    morningTime: nearestSlot(s?.morningTime ?? "07:00", SLOTS),
  });
  const [moveMode, setMoveMode] = useState<MoveMode>(s?.moveMode ?? "auto");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const issue = rhythmIssue(rhythm);
  const next = () => router.push("/onboarding/calendar");

  const submit = async () => {
    if (issue) return;
    setBusy(true);
    setSaveError(null);
    try {
      await save({ rhythm, moveMode });
      next();
    } catch (err) {
      setSaveError(err instanceof ApiError ? err.message : "Ton rythme n'a pas pu être enregistré. Réessaie.");
    } finally {
      setBusy(false);
    }
  };

  const hello = profile?.firstName ? `Enchanté, ${profile.firstName} ! ` : "";
  return (
    <OnboardingFrame
      step={3}
      title="Tes journées, ça ressemble à quoi ?"
      subtitle={`${hello}Je ne place rien en dehors de ces heures.`}
      primary={{ label: "Continuer", onPress: submit, disabled: !!issue, busy }}
      onSkip={next}
      error={issue ?? saveError}
    >
      <Card style={styles.card}>
        <RhythmFields
          value={rhythm}
          onChange={(r) => {
            setRhythm(r);
            setSaveError(null);
          }}
        />
      </Card>
      <Text style={[type.subhead, styles.label, { color: p.ink }]}>Quand un imprévu décale une tâche…</Text>
      <MoveModePicker value={moveMode} onChange={setMoveMode} />
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 4, paddingHorizontal: 14 },
  label: { marginTop: 28, marginBottom: 12 },
});
