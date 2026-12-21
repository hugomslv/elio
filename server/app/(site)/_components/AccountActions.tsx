"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useState } from "react";

/** Ouvre le portail client Stripe (carte, formule, factures, résiliation). */
export function PortalButton({ primary }: { primary: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/billing/portal", { method: "POST" });
    const body = (await res.json()) as { url?: string; error?: string };
    if (body.url) {
      window.location.href = body.url;
      return;
    }
    setError(body.error ?? "Le portail n'a pas pu s'ouvrir.");
    setBusy(false);
  }

  return (
    <>
      <button type="button" className={`btn ${primary ? "btn-primary" : "btn-soft"} btn-block`} onClick={open} disabled={busy}>
        {busy ? "Ouverture…" : primary ? "Gérer mon abonnement" : "Mes factures et moyens de paiement"}
      </button>
      {error && <p className="form-error">{error}</p>}
    </>
  );
}

export function SignOutButton() {
  async function signOut() {
    await createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!).auth.signOut();
    window.location.href = "/";
  }
  return (
    <button type="button" className="link-button" onClick={signOut}>
      Se déconnecter
    </button>
  );
}
