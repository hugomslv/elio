// Connexion : e-mail, puis code à 6 chiffres reçu par e-mail (Supabase Auth).

import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioMark } from "../components/ElioMark";
import { Rise } from "../components/Rise";
import { supabase } from "../lib/supabase";
import { shadow, type, useTheme } from "../theme";

const CODE_LENGTH = 6;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Délai avant de pouvoir redemander un code (Supabase limite aussi les envois). */
const RESEND_DELAY = 60;

export default function LoginScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const codeInput = useRef<ComponentRef<typeof TextInput>>(null);

  // Compte à rebours du bouton « Renvoyer le code ».
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const sendCode = async () => {
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) return setError("Cette adresse e-mail n'a pas l'air valide.");
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithOtp({ email: clean, options: { shouldCreateUser: true } });
    setBusy(false);
    if (err) return setError("Impossible d'envoyer le code. Réessaie dans un instant.");
    setEmail(clean);
    setCode("");
    setStep("code");
    setWait(RESEND_DELAY);
  };

  const verify = async (token: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    setBusy(false);
    // En cas de succès, la session change et la garde de navigation ouvre l'app.
    if (err) {
      setError("Code incorrect ou expiré.");
      setCode("");
      codeInput.current?.focus();
    }
  };

  const onCode = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(digits);
    if (digits.length === CODE_LENGTH) verify(digits);
  };

  const input = [styles.input, { backgroundColor: p.surface, borderColor: p.line, color: p.ink }, shadow(p)];
  const canSubmit = step === "email" ? email.trim().length > 0 : code.length === CODE_LENGTH;

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.hero}>
        <Rise>
          <ElioMark size={96} />
        </Rise>
        <Rise index={1}>
          <Text style={[styles.brand, { color: p.ink }]}>Elio</Text>
        </Rise>
        <Rise index={2}>
          <Text style={[type.body, styles.tagline, { color: p.ink2 }]}>Ton assistant de la vie de tous les jours</Text>
        </Rise>
      </View>

      <View style={styles.form}>
        {step === "email" ? (
          <TextInput
            key="email"
            value={email}
            onChangeText={setEmail}
            placeholder="ton@email.ch"
            placeholderTextColor={p.ink3}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            autoCorrect={false}
            returnKeyType="send"
            onSubmitEditing={sendCode}
            selectionColor={p.accent}
            style={input}
            accessibilityLabel="Adresse e-mail"
          />
        ) : (
          <>
            <Text style={[type.callout, styles.hint, { color: p.ink2 }]}>
              Code envoyé à <Text style={{ color: p.ink, fontWeight: "600" }}>{email}</Text>
            </Text>
            <Pressable onPress={() => codeInput.current?.focus()} style={styles.boxes} accessibilityLabel="Code à 6 chiffres">
              {Array.from({ length: CODE_LENGTH }, (_, i) => {
                const active = i === code.length;
                return (
                  <View
                    key={i}
                    style={[
                      styles.box,
                      { backgroundColor: p.surface, borderColor: active ? p.accent : p.line },
                      shadow(p),
                    ]}
                  >
                    <Text style={[styles.digit, { color: p.ink }]}>{code[i] ?? ""}</Text>
                  </View>
                );
              })}
            </Pressable>
            {/* Champ invisible qui reçoit la saisie et l'auto-remplissage du code par iOS. */}
            <TextInput
              ref={codeInput}
              value={code}
              onChangeText={onCode}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={CODE_LENGTH}
              autoFocus
              style={styles.hidden}
            />
          </>
        )}

        {error ? <Text style={[type.footnote, styles.error, { color: p.accent }]}>{error}</Text> : null}

        <Pressable
          onPress={step === "email" ? sendCode : () => verify(code)}
          disabled={busy || !canSubmit}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: p.accent, opacity: busy || !canSubmit ? 0.5 : 1 },
            pressed && { transform: [{ scale: 0.98 }] },
          ]}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={styles.buttonText}>{step === "email" ? "Recevoir un code" : "Se connecter"}</Text>
          )}
        </Pressable>

        {step === "code" ? (
          <View style={styles.links}>
            <Pressable
              onPress={() => {
                setStep("email");
                setError(null);
              }}
              hitSlop={10}
            >
              <Text style={[type.callout, { color: p.ink2 }]}>Changer d'adresse</Text>
            </Pressable>
            <Text style={{ color: p.ink3 }}>·</Text>
            <Pressable onPress={sendCode} disabled={busy || wait > 0} hitSlop={10}>
              <Text style={[type.callout, { color: wait > 0 ? p.ink3 : p.accent, fontVariant: ["tabular-nums"] }]}>
                {wait > 0 ? `Renvoyer dans ${wait} s` : "Renvoyer le code"}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Text style={[type.footnote, styles.legal, { color: p.ink3 }]}>
            Pas de mot de passe : on t'envoie un code à chaque connexion.
          </Text>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 24 },
  hero: { flex: 1, alignItems: "center", justifyContent: "center" },
  brand: { fontSize: 48, fontWeight: "800", letterSpacing: -1.5, marginTop: 22, textAlign: "center" },
  tagline: { marginTop: 6, textAlign: "center" },
  form: { width: "100%", maxWidth: 380, alignSelf: "center" },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 15, fontSize: 17 },
  hint: { textAlign: "center", marginBottom: 14 },
  boxes: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  box: { flex: 1, aspectRatio: 0.82, borderRadius: 14, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  digit: { fontSize: 24, fontWeight: "600", fontVariant: ["tabular-nums"] },
  hidden: { position: "absolute", opacity: 0, width: 1, height: 1 },
  error: { textAlign: "center", marginTop: 12 },
  button: { marginTop: 14, borderRadius: 16, paddingVertical: 15, alignItems: "center", minHeight: 52, justifyContent: "center" },
  buttonText: { color: "white", fontWeight: "600", fontSize: 17 },
  links: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10, marginTop: 18 },
  legal: { textAlign: "center", marginTop: 16 },
});
