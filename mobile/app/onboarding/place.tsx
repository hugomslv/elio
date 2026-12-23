// Introduction, écran 4 : où tu habites et si tu étudies, pour les fêtes, les jours fériés et les vacances scolaires.

import { useState } from "react";
import { goToNextStep, OnboardingFrame } from "../../components/Onboarding";
import { RegionFields } from "../../components/RegionFields";
import { ApiError } from "../../lib/api";
import { guessRegion } from "../../lib/dates";
import { useProfile } from "../../lib/profile";
import type { Region } from "../../lib/types";

export default function PlaceStep() {
  const { profile, save } = useProfile();
  const [region, setRegion] = useState<Region>(profile?.settings.region ?? guessRegion(profile?.timezone));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = () => goToNextStep("lieu");

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await save({ region });
      next();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Ta réponse n'a pas pu être enregistrée. Réessaie.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <OnboardingFrame
      step="lieu"
      title="Tu habites où ?"
      subtitle="Je note tout seul les fêtes, les jours fériés et tes vacances, et je te préviens à l'avance."
      primary={{ label: "Continuer", onPress: submit, busy }}
      onSkip={next}
      error={error}
    >
      <RegionFields
        value={region}
        onChange={(r) => {
          setRegion(r);
          setError(null);
        }}
      />
    </OnboardingFrame>
  );
}
