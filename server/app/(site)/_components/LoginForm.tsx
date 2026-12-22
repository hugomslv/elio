"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useState } from "react";

const supabase = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

/** Connexion par code à 8 chiffres reçu par e-mail (crée le compte au premier passage). */
export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    if (step === "email") {
      const { error } = await supabase().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
      if (error) setError("Impossible d'envoyer le code. Vérifie ton adresse e-mail.");
      else setStep("code");
    } else {
      const { error } = await supabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
      if (!error) {
        window.location.href = next;
        return;
      }
      setError("Ce code ne marche pas. Réessaie ou demande-en un nouveau.");
    }
    setBusy(false);
  }

  return (
    <form className="auth-card" onSubmit={submit}>
      {step === "email" ? (
        <>
          <label htmlFor="email">Ton e-mail</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="prenom@exemple.ch"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? "Envoi…" : "Recevoir mon code"}
          </button>
        </>
      ) : (
        <>
          <label htmlFor="code">Code reçu à {email}</label>
          <input
            id="code"
            className="code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={8}
            placeholder="12345678"
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? "Vérification…" : "Me connecter"}
          </button>
          <button type="button" className="link-button" onClick={() => setStep("email")}>
            Changer d&apos;adresse
          </button>
        </>
      )}
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}
