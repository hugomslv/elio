"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { analyticsConfigured, browserRefuses, getChoice, onChoiceChange, setChoice } from "@/lib/analytics";
import { isTrackedPath, type Choice } from "@/lib/analytics-core";

const OPEN = "elio:mesure";

/** Bandeau de consentement. Se montre tant qu'aucun choix n'est fait, puis sur demande depuis le pied de page. */
export function ConsentBanner() {
  const pathname = usePathname();
  // Au rendu serveur, on ne sait pas : rien n'est affiché, donc aucun clignotement pour qui a déjà répondu.
  const choice = useSyncExternalStore<Choice | null | undefined>(onChoiceChange, getChoice, () => undefined);
  const [asked, setAsked] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const open = () => setAsked(true);
    window.addEventListener(OPEN, open);
    return () => window.removeEventListener(OPEN, open);
  }, []);

  useEffect(() => {
    const onScroll = () => window.scrollY > 60 && setScrolled(true);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!analyticsConfigured || choice === undefined) return null;
  // Sur l'accueil, il attend le premier défilement : sur un petit téléphone il cacherait le formulaire, et seulement dans la version A.
  if (pathname === "/" && !scrolled && !asked) return null;
  if (!asked && (choice !== null || !isTrackedPath(pathname))) return null;

  const answer = (c: Choice) => {
    setChoice(c);
    setAsked(false);
  };

  if (browserRefuses()) {
    return (
      <section className="consent" aria-label="Mesure d'audience">
        <p>Ton navigateur demande de ne pas être suivi. On le respecte : on ne mesure rien de ta visite.</p>
        <div className="consent-actions">
          <button type="button" className="btn btn-soft" onClick={() => setAsked(false)}>
            Fermer
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="consent" aria-label="Mesure d'audience">
      <p>
        Si tu acceptes, PostHog (serveurs dans l&apos;UE) pose un cookie et enregistre ta visite : clics, mouvements, défilement, jamais ce
        que tu écris. Sans réponse, on compte les pages et les sections vues, sans cookie. Si tu refuses, on arrête tout.{" "}
        <Link href="/mentions-legales#mesure">En savoir plus</Link>
        {choice && <> · Ton choix actuel : {choice === "accepte" ? "accepté" : "refusé"}.</>}
      </p>
      <div className="consent-actions">
        <button type="button" className="btn btn-soft" onClick={() => answer("refuse")}>
          Refuser
        </button>
        <button type="button" className="btn btn-soft" onClick={() => answer("accepte")}>
          Accepter
        </button>
      </div>
    </section>
  );
}

/** Lien du pied de page pour revenir sur son choix. */
export function ConsentLink() {
  if (!analyticsConfigured) return null;
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN))}>
      Cookies et mesure
    </button>
  );
}
