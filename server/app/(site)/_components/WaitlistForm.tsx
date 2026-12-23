"use client";

import { useId, useRef, useState } from "react";
import { signupContext, track } from "@/lib/analytics";
import type { FormPlacement, SignupError } from "@/lib/analytics-events";
import { CONSENT_TEXTS, CONSENT_VERSION, HONEYPOT, PRICE_CONSENT_VERSION, WAITLIST_JOINED, type WaitlistBody } from "@/lib/waitlist-form";

const MESSAGES: Record<SignupError, string> = {
  invalide: "Cette adresse e-mail ne semble pas valide.",
  debit: "Trop d'essais d'un coup. Réessaie dans quelques minutes.",
  serveur: "Ça n'a pas marché de notre côté. Réessaie dans un instant.",
  reseau: "Pas de connexion. Vérifie ton réseau et réessaie.",
};

const reasonFor = (status: number): SignupError => (status === 400 ? "invalide" : status === 429 ? "debit" : "serveur");

type Props = {
  /** Où le formulaire est posé (statistiques). */
  placement: FormPlacement;
  submitLabel?: string;
  /** Prix auquel la personne vient de dire oui, sur /offre. */
  price?: number;
};

/** Inscription à la liste d'attente. */
export function WaitlistForm({ placement, submitLabel = "Me prévenir", price }: Props) {
  const consent = price === undefined ? CONSENT_VERSION : PRICE_CONSENT_VERSION;
  const id = useId();
  const started = useRef(false);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<SignupError | null>(null);

  function start() {
    if (started.current) return;
    started.current = true;
    track("formulaire_debut", { emplacement: placement });
  }

  function fail(raison: SignupError) {
    setError(raison);
    setState("idle");
    track("inscription_erreur", { emplacement: placement, raison });
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Champ non contrôlé : l'adresse n'apparaît jamais dans le HTML, donc jamais dans un enregistrement de visite.
    const form = new FormData(e.currentTarget);
    setState("busy");
    setError(null);
    const { attribution, variant } = signupContext();
    const body: WaitlistBody = {
      email: String(form.get("email") ?? ""),
      [HONEYPOT]: String(form.get(HONEYPOT) ?? ""),
      consent,
      variant,
      price,
      ...attribution,
    };
    let status: number;
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      status = res.status;
    } catch {
      fail("reseau");
      return;
    }
    if (status !== 200) {
      fail(reasonFor(status));
      return;
    }
    setState("done");
    track("inscription_reussie", { emplacement: placement });
    window.dispatchEvent(new Event(WAITLIST_JOINED));
  }

  if (state === "done") {
    return (
      <p className="waitlist-done" role="status">
        <strong>C&apos;est noté.</strong> On t&apos;écrit dès qu&apos;Elio est prêt.
      </p>
    );
  }

  return (
    <form className="auth-card waitlist" onSubmit={submit} onFocus={start}>
      <label htmlFor={`${id}-email`}>Ton e-mail</label>
      <input
        id={`${id}-email`}
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder="prenom@exemple.ch"
        maxLength={254}
        required
        aria-invalid={error === "invalide"}
        aria-describedby={`${id}-consent${error ? ` ${id}-error` : ""}`}
      />
      {/* Pot de miel : invisible pour une personne, rempli par les robots. */}
      <div className="waitlist-trap" aria-hidden>
        <label htmlFor={`${id}-trap`}>Ne remplis pas ce champ</label>
        <input id={`${id}-trap`} name={HONEYPOT} type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <button type="submit" className="btn btn-primary btn-block" disabled={state === "busy"}>
        {state === "busy" ? "Un instant…" : submitLabel}
      </button>
      {error && (
        <p className="form-error" id={`${id}-error`} role="alert">
          {MESSAGES[error]}
        </p>
      )}
      <p className="fine" id={`${id}-consent`}>
        {CONSENT_TEXTS[consent]}
      </p>
    </form>
  );
}
