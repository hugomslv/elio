import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { billingEnabled, describeAccess } from "@/lib/billing-core";
import { getProfile } from "@/lib/db";
import { gmailEnabled } from "@/lib/gmailSwitch";
import { authClient } from "@/lib/session";
import { DeleteAccountButton, PortalButton, SignOutButton } from "../_components/AccountActions";
import { AiAccess } from "../_components/AiAccess";

export const metadata: Metadata = { title: "Mon compte · Elio", robots: { index: false } };

export default async function Account() {
  const { data } = await (await authClient()).auth.getUser();
  if (!data.user) redirect("/login?next=/compte");
  const profile = await getProfile(data.user.id);
  const status = describeAccess(profile, Date.now());
  const billing = billingEnabled();
  const subscribed = profile.subscription_status !== "none" && profile.subscription_status !== "canceled";

  return (
    <section className="section section-narrow">
      <p className="eyebrow">Mon compte</p>
      <h1 className="section-title">Salut{profile.first_name ? ` ${profile.first_name}` : ""} !</h1>
      <p className="section-lead">Connecté avec {data.user.email}</p>

      {/* Version gratuite : ni essai ni offre à montrer, sauf à qui a déjà un abonnement. */}
      {(billing || subscribed) && (
        <div className={`status-card status-${status.tone}`}>
          <span className="status-dot" />
          <div>
            <strong>{status.title}</strong>
            {status.detail && <p>{status.detail}</p>}
          </div>
        </div>
      )}

      <div className="account-actions">
        {billing && !subscribed && (
          <Link href="/prix" className="btn btn-primary btn-block">
            Choisir une offre
          </Link>
        )}
        {/* Tableau de bord sur ordinateur (ELIO-32). Chargement complet : il a son propre habillage, sans mesure d'audience. */}
        <a href="/tableau" className="btn btn-soft btn-block">
          Ouvrir mon tableau de bord
        </a>
        {profile.stripe_customer_id && <PortalButton primary={subscribed} />}
        <SignOutButton />
      </div>

      <AiAccess mail={gmailEnabled()} />

      <div className="account-actions">
        <DeleteAccountButton />
      </div>
    </section>
  );
}
