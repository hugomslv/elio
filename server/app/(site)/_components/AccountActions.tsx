"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useState } from "react";
import { DELETE_CONFIRMATION } from "@/lib/accountDeletion-core";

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

const browserAuth = () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!).auth;

export function SignOutButton() {
  async function signOut() {
    await browserAuth().signOut();
    window.location.href = "/";
  }
  return (
    <button type="button" className="link-button" onClick={signOut}>
      Se déconnecter
    </button>
  );
}

/** Suppression définitive du compte (ELIO-40) : confirmation, puis le mot SUPPRIMER à taper. */
export function DeleteAccountButton() {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmed = word.trim().toUpperCase() === DELETE_CONFIRMATION;

  function start() {
    const ok = window.confirm(
      "Supprimer ton compte ? Tes tâches, notes, fiches, photos et réglages seront effacés pour de bon et ton abonnement annulé.",
    );
    if (ok) setOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/account", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: DELETE_CONFIRMATION }),
    }).catch(() => null);
    if (res?.ok) {
      // L'utilisateur n'existe plus : on oublie seulement la session de ce navigateur.
      await browserAuth().signOut({ scope: "local" });
      window.location.href = "/";
      return;
    }
    const body = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
    setError(body?.error ?? "La suppression n'a pas abouti. Vérifie ta connexion et réessaie.");
    setBusy(false);
  }

  if (!open) {
    return (
      <button type="button" className="link-button" onClick={start}>
        Supprimer mon compte
      </button>
    );
  }
  return (
    <form className="auth-card" onSubmit={submit}>
      <label htmlFor="delete-word">Tape {DELETE_CONFIRMATION} pour confirmer</label>
      <input id="delete-word" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} placeholder={DELETE_CONFIRMATION} />
      <button type="submit" className="btn btn-ghost btn-block" disabled={!confirmed || busy} style={{ marginTop: 12 }}>
        {busy ? "Suppression…" : "Supprimer définitivement"}
      </button>
      <button type="button" className="link-button" onClick={() => setOpen(false)} disabled={busy}>
        Annuler
      </button>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}
