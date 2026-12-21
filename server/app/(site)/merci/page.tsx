import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "../_components/Logo";

export const metadata: Metadata = { title: "Merci · Elio", robots: { index: false } };

export default function Thanks() {
  return (
    <section className="section section-narrow center">
      <div className="thanks-mark">
        <Logo size={72} />
      </div>
      <p className="eyebrow">Paiement reçu</p>
      <h1 className="section-title">Merci, et bienvenue !</h1>
      <p className="section-lead">
        Ton abonnement est activé. Tu reçois ta facture par e-mail, et tu peux retourner dans l&apos;app : Elio t&apos;attend.
      </p>
      <div className="hero-actions center">
        <Link href="/compte" className="btn btn-primary">
          Voir mon compte
        </Link>
      </div>
    </section>
  );
}
