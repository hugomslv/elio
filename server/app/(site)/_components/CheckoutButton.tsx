"use client";

import { useState } from "react";
import { trackCta } from "@/lib/analytics-events";
import type { Plan } from "@/lib/billing-core";

/** Lance le paiement Stripe ; sans compte, passe d'abord par la connexion. */
export function CheckoutButton({ plan, children, primary = false }: { plan: Plan; children: React.ReactNode; primary?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      if (res.status === 401) {
        window.location.href = "/login?next=/prix";
        return;
      }
      const body = (await res.json()) as { url?: string; error?: string };
      if (!body.url) throw new Error(body.error ?? "Le paiement n'a pas pu démarrer.");
      window.location.href = body.url;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={`btn ${primary ? "btn-primary" : "btn-soft"} btn-block`} onClick={go} disabled={busy} {...trackCta(plan === "yearly" ? "prix_annuel" : "prix_mensuel")}>
        {busy ? "Un instant…" : children}
      </button>
      {error && <p className="form-error">{error}</p>}
    </>
  );
}
