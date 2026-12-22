// Abonnements Stripe : Checkout, portail client et webhook. La logique pure est dans billing-core.ts.

import Stripe from "stripe";
import { HttpError } from "./api";
import { billingEnabled, canApply, canUseElio, paywall, processEvent, withPastDueSince, type BillingPatch, type CurrentBilling, type Plan, type Target, TRIAL_DAYS } from "./billing-core";
import { db, unwrap, type Profile } from "./db";
import type { Ctx } from "./orchestrator";

let client: Stripe | null = null;

/** Client Stripe. Sans apiVersion explicite, le SDK utilise la version d'API qu'il épingle. */
function stripe(): Stripe {
  if (!client) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("STRIPE_SECRET_KEY doit être défini");
    client = new Stripe(key, { appInfo: { name: "Elio" } });
  }
  return client;
}

/** Adresse publique du site (pages /prix, /compte...). */
export function siteUrl(req?: Request): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || (req ? new URL(req.url).origin : "http://localhost:3000")).replace(/\/$/, "");
}

/** Bloque l'assistant (pas la lecture) quand l'essai et l'abonnement sont terminés. Jamais sans BILLING_ENABLED. */
export function requireAccess(profile: Profile, now = Date.now()): void {
  if (!canUseElio(profile, now)) throw new HttpError(402, paywall(siteUrl()));
}

function priceFor(plan: Plan): string {
  const price = plan === "yearly" ? process.env.STRIPE_PRICE_YEARLY : process.env.STRIPE_PRICE_MONTHLY;
  if (!price) throw new HttpError(400, { error: plan === "yearly" ? "L'offre annuelle n'est pas encore disponible." : "STRIPE_PRICE_MONTHLY doit être défini" });
  return price;
}

/**
 * Carte + TWINT (TWINT accepte les abonnements en CHF via un mandat récurrent).
 * `allowed_payment_method_types` filtre les moyens activés dans le Dashboard Stripe :
 * tant que TWINT n'y est pas approuvé, Checkout propose simplement la carte.
 */
const PAYMENT_METHODS: Stripe.Checkout.SessionCreateParams.AllowedPaymentMethodType[] = ["card", "twint"];

/** Réutilise le client Stripe du profil, ou le crée et l'enregistre. */
async function customerFor(ctx: Ctx): Promise<string> {
  if (ctx.profile.stripe_customer_id) return ctx.profile.stripe_customer_id;
  const { data } = await db().auth.admin.getUserById(ctx.userId);
  const customer = await stripe().customers.create(
    { email: data.user?.email, metadata: { user_id: ctx.userId } },
    { idempotencyKey: `customer-${ctx.userId}` },
  );
  // Si deux demandes se croisent, la première enregistrée gagne.
  const saved = unwrap<{ stripe_customer_id: string }[]>(
    await db()
      .from("profiles")
      .update({ stripe_customer_id: customer.id })
      .eq("user_id", ctx.userId)
      .is("stripe_customer_id", null)
      .select("stripe_customer_id"),
  );
  if (saved.length) return customer.id;
  const row = unwrap<{ stripe_customer_id: string }>(await db().from("profiles").select("stripe_customer_id").eq("user_id", ctx.userId).single());
  return row.stripe_customer_id;
}

/** URL de la page de paiement Stripe. Déjà abonné : on renvoie vers le portail. */
export async function createCheckout(ctx: Ctx, plan: Plan, req: Request, now = Date.now()): Promise<string> {
  const base = siteUrl(req);
  // Déjà abonné (ou paiement en retard) : un second Checkout créerait un deuxième abonnement.
  if (["active", "trialing", "past_due"].includes(ctx.profile.subscription_status) && ctx.profile.stripe_customer_id) return createPortal(ctx, req);
  // Version gratuite : aucune vente, même par une ancienne page restée ouverte.
  if (!billingEnabled()) throw new HttpError(400, "Elio est gratuit pour le moment : rien à payer.");
  const customer = await customerFor(ctx);

  // Abonné pendant l'essai gratuit : le premier paiement tombe à la fin de l'essai (Stripe exige au moins 48 h).
  const trialEnd = ctx.profile.trial_ends_at ? Date.parse(ctx.profile.trial_ends_at) : 0;
  const keepTrial = trialEnd - now > 48 * 3_600_000 && trialEnd - now <= TRIAL_DAYS * 86_400_000;

  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: ctx.userId,
    line_items: [{ price: priceFor(plan), quantity: 1 }],
    allowed_payment_method_types: PAYMENT_METHODS,
    subscription_data: {
      metadata: { user_id: ctx.userId },
      ...(keepTrial ? { trial_end: Math.floor(trialEnd / 1000) } : {}),
    },
    allow_promotion_codes: true,
    locale: "fr",
    success_url: `${base}/merci?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/prix`,
  });
  if (!session.url) throw new Error("Stripe n'a pas renvoyé d'URL de paiement");
  return session.url;
}

/** URL du portail client Stripe (changer de carte, de formule, résilier, factures). */
export async function createPortal(ctx: Ctx, req: Request): Promise<string> {
  if (!ctx.profile.stripe_customer_id) throw new HttpError(400, { error: "Tu n'as pas encore d'abonnement.", url: `${siteUrl(req)}/prix` });
  const session = await stripe().billingPortal.sessions.create({
    customer: ctx.profile.stripe_customer_id,
    return_url: `${siteUrl(req)}/compte`,
    locale: "fr",
  });
  return session.url;
}

/** Vérifie la signature Stripe sur le corps brut et renvoie l'événement. */
export function verifyEvent(rawBody: string, signature: string | null): Stripe.Event {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET doit être défini");
  if (!signature) throw new HttpError(400, { error: "signature Stripe manquante" });
  try {
    return stripe().webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    throw new HttpError(400, { error: "signature Stripe invalide" });
  }
}

type CurrentProfile = CurrentBilling & { user_id: string; past_due_since: string | null };

/**
 * Écrit l'abonnement sur le profil de son client Stripe. Le client est relié au profil par notre serveur
 * (customerFor) avant tout paiement : on cherche donc d'abord par client, et l'identifiant Elio des
 * métadonnées ne sert qu'en secours, pour un profil encore sans client.
 */
async function applyPatch(target: Target, patch: BillingPatch): Promise<void> {
  const cols = "user_id, stripe_customer_id, stripe_subscription_id, past_due_since";
  const byCustomer = target.customerId
    ? unwrap<CurrentProfile | null>(await db().from("profiles").select(cols).eq("stripe_customer_id", target.customerId).maybeSingle())
    : null;
  const current =
    byCustomer ??
    (target.userId ? unwrap<CurrentProfile | null>(await db().from("profiles").select(cols).eq("user_id", target.userId).maybeSingle()) : null);
  if (!current) {
    // Compte supprimé (ELIO-40) : son client Stripe l'a été avant lui ; rien à réessayer.
    if (await customerGone(target.customerId)) {
      console.warn("stripe webhook pour un compte supprimé, ignoré", { customer: target.customerId });
      return;
    }
    // Sinon c'est une vraie anomalie : Stripe réessaiera, et l'erreur reste visible.
    throw new Error(`aucun profil pour le client Stripe ${target.customerId ?? "?"}`);
  }

  const verdict = canApply(current, patch);
  if (verdict !== "ok") {
    // Rien à réessayer : on journalise et on marque l'événement comme traité.
    console.warn("stripe webhook ignoré", verdict, { user: current.user_id, subscription: patch.stripe_subscription_id });
    return;
  }
  unwrap(
    await db()
      .from("profiles")
      .update(withPastDueSince(patch, current.past_due_since, Date.now()))
      .eq("user_id", current.user_id)
      .select("user_id"),
  );
}

export function handleEvent(event: Stripe.Event) {
  return processEvent(event, {
    alreadyProcessed: async (id) => !!unwrap(await db().from("stripe_events").select("id").eq("id", id).maybeSingle()),
    markProcessed: async (id, type) => {
      unwrap(await db().from("stripe_events").upsert({ id, type }, { onConflict: "id", ignoreDuplicates: true }).select("id"));
    },
    fetchSubscription: (id) => stripe().subscriptions.retrieve(id),
    applyPatch,
  });
}

/** Le client ou l'abonnement n'existe plus chez Stripe : déjà fait lors d'un essai précédent. */
const alreadyGone = (err: unknown) => err instanceof Stripe.errors.StripeError && err.code === "resource_missing";

/**
 * Le client Stripe a-t-il été supprimé ? C'est le cas d'un compte Elio supprimé (closeStripeCustomer passe avant
 * l'effacement du profil). Sans client connu, ou client encore actif : false, l'événement reste une erreur.
 */
export async function customerGone(
  customerId: string | null,
  retrieve: (id: string) => Promise<{ deleted?: unknown }> = (id) => stripe().customers.retrieve(id),
): Promise<boolean> {
  if (!customerId) return false;
  try {
    return (await retrieve(customerId)).deleted === true;
  } catch (err) {
    if (alreadyGone(err)) return true;
    throw err;
  }
}

/**
 * Suppression de compte (ELIO-40) : annule l'abonnement en cours puis supprime le client Stripe (ce qui annule
 * aussi tout autre abonnement). Relançable : ce qui n'existe plus est ignoré. Sans Stripe configuré : « skipped ».
 */
export async function closeStripeCustomer(customerId: string, subscriptionId: string | null): Promise<"done" | "skipped"> {
  if (!process.env.STRIPE_SECRET_KEY) {
    console.warn("suppression de compte : STRIPE_SECRET_KEY manque, client Stripe non supprimé", { customer: customerId });
    return "skipped";
  }
  if (subscriptionId) {
    try {
      await stripe().subscriptions.cancel(subscriptionId);
    } catch (err) {
      // Déjà annulé ou introuvable : la suppression du client ci-dessous fait foi.
      if (!(err instanceof Stripe.errors.StripeInvalidRequestError)) throw err;
    }
  }
  try {
    await stripe().customers.del(customerId);
  } catch (err) {
    if (!alreadyGone(err)) throw err;
  }
  return "done";
}
