// Connexion : e-mail, puis code à 8 chiffres reçu par e-mail (Supabase Auth).

import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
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
import { ElioMascot } from "../components/ElioMascot";
import { Rise } from "../components/Rise";
import { Button, Title } from "../components/ui";
import { sendCodeFailure, sendCodeMessage } from "../lib/authErrors";
import { API_URL } from "../lib/env";
import { codeRefused, fixedCodeToken } from "../lib/fixedCode";
import { openPrivacy, openTerms } from "../lib/sitePages";
import { supabase } from "../lib/supabase";
import { font, glass, type, useTheme } from "../theme";

/** Longueur du code envoyé par Supabase (Auth > Email OTP Length, 8 par défaut sur les projets récents). */
const CODE_LENGTH = 8;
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
  /** Le code n'a pas pu partir : on laisse quand même taper un code qu'on a déjà. */
  const [notSent, setNotSent] = useState(false);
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
    if (err) {
      setNotSent(sendCodeFailure(err) !== "network");
      return setError(sendCodeMessage(err));
    }
    setNotSent(false);
    setEmail(clean);
    setCode("");
    setStep("code");
    setWait(RESEND_DELAY);
  };

  const typeCode = () => {
    setEmail(email.trim().toLowerCase());
    setCode("");
    setError(null);
    setStep("code");
  };

  const verify = async (token: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    let { error: err } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    if (err && codeRefused(err)) {
      const fixed = await fixedCodeToken(API_URL, email, token);
      if (fixed) ({ error: err } = await supabase.auth.verifyOtp({ token_hash: fixed, type: "email" }));
    }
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

  const input = [styles.input, glass(p), { color: p.ink }];
  const canSubmit = step === "email" ? email.trim().length > 0 : code.length === CODE_LENGTH;

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: p.bg, paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Rise style={styles.brand}>
        <ElioMark size={30} wordmark />
      </Rise>
      <View style={styles.orb}>
        <ElioMascot size={104} mood={busy ? "reflechit" : "repos"} />
      </View>
      <View style={styles.hero}>
        <Rise index={1}>
          <Title size={30}>{step === "email" ? "Tu parles.\nElio range ta vie." : "Ton code"}</Title>
        </Rise>
        <Rise index={2}>
          <Text style={[type.callout, styles.tagline, { color: p.ink2 }]}>
            {step === "email" ? "Ton e-mail suffit pour commencer." : `${CODE_LENGTH} chiffres, reçus par e-mail.`}
          </Text>
        </Rise>
      </View>

      <View style={styles.form}>
        {step === "email" ? (
          <TextInput
            key="email"
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setNotSent(false);
            }}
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
            keyboardAppearance="dark"
            style={input}
            accessibilityLabel="Adresse e-mail"
          />
        ) : (
          <>
            <Text style={[type.callout, styles.hint, { color: p.ink2 }]}>
              {notSent ? "Code pour" : "Code envoyé à"} <Text style={{ color: p.ink, fontFamily: font.semibold }}>{email}</Text>
            </Text>
            <Pressable onPress={() => codeInput.current?.focus()} style={styles.boxes} accessibilityLabel={`Code à ${CODE_LENGTH} chiffres`}>
              {Array.from({ length: CODE_LENGTH }, (_, i) => {
                const active = i === code.length;
                return (
                  <View
                    key={i}
                    style={[
                      styles.box,
                      glass(p),
                      active && { borderColor: p.accent },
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
              keyboardAppearance="dark"
              style={styles.hidden}
            />
          </>
        )}

        {error ? (
          <Text style={[type.footnote, styles.error, { color: p.danger }]} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

        <Button
          label={step === "email" ? "Recevoir un code" : "Se connecter"}
          onPress={step === "email" ? sendCode : () => verify(code)}
          busy={busy}
          disabled={!canSubmit}
          style={styles.button}
        />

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
        ) : notSent && EMAIL_RE.test(email.trim()) ? (
          <View style={styles.links}>
            <Pressable onPress={typeCode} disabled={busy} hitSlop={10} accessibilityRole="button">
              <Text style={[type.callout, { color: p.accent }]}>J'ai déjà un code</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={[type.footnote, styles.legal, { color: p.ink3 }]}>
            Pas de mot de passe : on t'envoie un code à chaque connexion.
          </Text>
        )}

        {step === "email" ? (
          <Text style={[type.footnote, styles.legal, { color: p.ink3 }]}>
            En continuant, tu acceptes les{" "}
            <Text style={{ color: p.ink2, textDecorationLine: "underline" }} onPress={openTerms} accessibilityRole="link">
              conditions
            </Text>{" "}
            et la{" "}
            <Text style={{ color: p.ink2, textDecorationLine: "underline" }} onPress={openPrivacy} accessibilityRole="link">
              confidentialité
            </Text>
            .
          </Text>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 24 },
  brand: { marginTop: 16 },
  orb: { flex: 1, alignItems: "center", justifyContent: "center" },
  hero: { paddingBottom: 28 },
  tagline: { marginTop: 12 },
  form: { width: "100%", maxWidth: 420, alignSelf: "center" },
  input: { borderRadius: 26, paddingHorizontal: 20, minHeight: 52, fontSize: 17, fontFamily: font.regular },
  hint: { textAlign: "center", marginBottom: 14 },
  boxes: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  box: { flex: 1, aspectRatio: 0.82, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  digit: { fontFamily: font.monoSemibold, fontSize: 24 },
  hidden: { position: "absolute", opacity: 0, width: 1, height: 1 },
  error: { textAlign: "center", marginTop: 12 },
  button: { marginTop: 14 },
  links: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10, marginTop: 18 },
  legal: { textAlign: "center", marginTop: 16 },
});
