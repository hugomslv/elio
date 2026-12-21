// Introduction, étape 2 : le prénom (PATCH /api/profile { first_name }).

import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, TextInput } from "react-native";
import { OnboardingFrame } from "../../components/Onboarding";
import { ApiError } from "../../lib/api";
import { cleanFirstName } from "../../lib/onboarding";
import { useProfile } from "../../lib/profile";
import { shadow, useTheme } from "../../theme";

export default function NameStep() {
  const p = useTheme();
  const { profile, save } = useProfile();
  const [name, setName] = useState(profile?.firstName ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const clean = cleanFirstName(name);
    if ("error" in clean) return setError(clean.error);
    setBusy(true);
    setError(null);
    try {
      if (clean.value !== profile?.firstName) await save({ firstName: clean.value });
      router.push("/onboarding/rhythm");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Ton prénom n'a pas pu être enregistré. Réessaie.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <OnboardingFrame
      step={2}
      title="Comment tu t'appelles ?"
      subtitle="Juste ton prénom, pour que je sache à qui je parle."
      primary={{ label: "Continuer", onPress: submit, disabled: !name.trim(), busy }}
      error={error}
    >
      <TextInput
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(null);
        }}
        placeholder="Ton prénom"
        placeholderTextColor={p.ink3}
        autoFocus
        autoCapitalize="words"
        autoComplete="given-name"
        textContentType="givenName"
        returnKeyType="next"
        onSubmitEditing={submit}
        maxLength={50}
        selectionColor={p.accent}
        style={[styles.input, { backgroundColor: p.surface, borderColor: p.line, color: p.ink }, shadow(p)]}
        accessibilityLabel="Ton prénom"
      />
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, paddingHorizontal: 20, paddingVertical: 18, fontSize: 22, fontWeight: "600" },
});
