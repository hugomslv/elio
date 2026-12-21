"use client";

// Branchement à PostHog Cloud EU, dans le navigateur et sur le site public seulement.
// Avant la réponse au bandeau : mode « cookieless » de PostHog, rien n'est écrit chez le visiteur
// (cookieless_mode "on_reject" + opt_out_capturing_by_default). Après « Accepter » : cookie, cartes de chaleur, enregistrements.
// Après « Refuser », Do Not Track ou Global Privacy Control : plus rien ne part, et posthog-js n'est pas chargé.
// Sans NEXT_PUBLIC_POSTHOG_KEY, posthog-js n'est même pas téléchargé.

import type { PostHog, PostHogConfig } from "posthog-js";
import {
  cleanUrl,
  CONSENT_KEY,
  isTrackedPath,
  parseChoice,
  prepareEvent,
  readAttribution,
  safeLocation,
  serializeChoice,
  type Attribution,
  type Choice,
} from "./analytics-core";
import type { AnalyticsEvents, EventName } from "./analytics-events";
import { VARIANT_COOKIE, type Landing } from "./landing-types";

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
const HOST = "https://eu.i.posthog.com";

/** La mesure est-elle configurée ? Sinon ni bandeau, ni lien, ni script. */
export const analyticsConfigured = !!KEY;

let client: PostHog | null = null;
let loading = false;
let landing: Landing | null = null;
let attribution: Attribution | null = null;
let queue: (() => void)[] = [];

// ---------- Choix du visiteur ----------

const listeners = new Set<() => void>();
/** Repli quand le stockage local est interdit : le choix vaut pour cette page. */
let memoryChoice: Choice | null = null;

/** « Do Not Track » ou « Global Privacy Control » : vaut un refus, le bandeau ne s'affiche pas. */
export function browserRefuses(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1";
}

export function getChoice(): Choice | null {
  if (browserRefuses()) return "refuse";
  try {
    return parseChoice(localStorage.getItem(CONSENT_KEY), Date.now()) ?? memoryChoice;
  } catch {
    return memoryChoice;
  }
}

export function onChoiceChange(listener: () => void): () => void {
  const fromOtherTab = (e: StorageEvent) => {
    if (e.key !== CONSENT_KEY) return;
    applyChoice();
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", fromOtherTab);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", fromOtherTab);
  };
}

export function setChoice(choice: Choice) {
  memoryChoice = choice;
  try {
    localStorage.setItem(CONSENT_KEY, serializeChoice(choice, Date.now()));
  } catch {
    // stockage interdit : memoryChoice suffit pour cette page
  }
  applyChoice();
  for (const l of listeners) l();
}

function applyChoice() {
  syncVariantCookie();
  const accepted = getChoice() === "accepte";
  if (!client) {
    // Refusé d'abord, accepté ensuite : la mesure n'avait pas été chargée.
    if (accepted && !loading && landing?.preview !== true && isTrackedPath(location.pathname)) {
      start();
      sendExposure();
    }
    return;
  }
  if (accepted === client.has_opted_in_capturing()) return;
  if (accepted) {
    client.opt_in_capturing({ captureEventName: false });
    client.set_config(RICH_CAPTURE);
    // PostHog repart avec un nouvel identifiant : la page vue et l'exposition doivent lui être rattachées aussi.
    client.capture("$pageview");
    sendExposure();
  } else {
    client.set_config(BARE_CAPTURE);
    client.opt_out_capturing();
    clearPostHogStorage();
  }
}

/** PostHog efface son cookie et ses données au refus, mais laisse des identifiants de fenêtre : on termine le ménage. */
function clearPostHogStorage() {
  for (const store of [localStorage, sessionStorage]) {
    for (const key of Object.keys(store)) if (key.startsWith(`ph_${KEY}`)) store.removeItem(key);
  }
}

/** Après consentement seulement : garde la même version d'un jour à l'autre. Un refus l'efface. */
function syncVariantCookie() {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  if (getChoice() !== "accepte") {
    if (document.cookie.includes(`${VARIANT_COOKIE}=`)) document.cookie = `${VARIANT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  } else if (landing?.experiment) {
    document.cookie = `${VARIANT_COOKIE}=${landing.variant}; Path=/; Max-Age=${90 * 86_400}; SameSite=Lax${secure}`;
  }
}

// ---------- PostHog ----------

const BARE_CAPTURE = { autocapture: false, capture_heatmaps: false, rageclick: false } satisfies Partial<PostHogConfig>;
const RICH_CAPTURE = { autocapture: true, capture_heatmaps: true, rageclick: true } satisfies Partial<PostHogConfig>;

function start() {
  if (client || loading || !KEY || getChoice() === "refuse") return;
  loading = true;
  void import("posthog-js")
    .then(({ default: posthog }) => {
      const accepted = getChoice() === "accepte";
      if (!accepted) forgetPostHogConsent();
      const instance = posthog.init(KEY, {
        api_host: HOST,
        ui_host: "https://eu.posthog.com",
        defaults: "2026-08-30",
        cookieless_mode: "on_reject",
        opt_out_capturing_by_default: true,
        respect_dnt: true,
        person_profiles: "never",
        cross_subdomain_cookie: false,
        // prepareEvent nettoie ce qui part ; ceci nettoie aussi ce que PostHog garde dans son cookie.
        mask_personal_data_properties: true,
        custom_personal_data_properties: ["email", "mail", "token", "code"],
        capture_pageview: "history_change",
        capture_pageleave: true,
        capture_performance: { web_vitals: true, network_timing: false },
        capture_dead_clicks: false,
        capture_exceptions: false,
        // La variante est choisie par notre serveur : PostHog ne doit pas en tirer une autre.
        advanced_disable_feature_flags: true,
        disable_surveys: true,
        disable_product_tours: true,
        disable_conversations: true,
        session_recording: {
          maskAllInputs: true,
          recordHeaders: false,
          recordBody: false,
          maskCapturedNetworkRequestFn: (request) => ({ ...request, name: request.name && cleanUrl(request.name) }),
        },
        before_send: (event) =>
          event && prepareEvent(event, { pathname: location.pathname, choice: getChoice(), landing, attribution }),
        ...(accepted ? RICH_CAPTURE : BARE_CAPTURE),
      });
      if (accepted && !instance.has_opted_in_capturing()) instance.opt_in_capturing({ captureEventName: false });
      client = instance;
      applyChoice(); // le visiteur a pu répondre pendant le chargement
      for (const send of queue) send();
      queue = [];
    })
    .catch((err) => console.warn("mesure d'audience indisponible", err))
    .finally(() => {
      loading = false;
    });
}

/** Notre choix a expiré ou n'existe plus : celui que PostHog avait gardé ne doit pas le remplacer. */
function forgetPostHogConsent() {
  try {
    localStorage.removeItem(`__ph_opt_in_out_${KEY}`);
  } catch {
    // stockage interdit : rien à oublier
  }
}

/** Appelé à chaque page affichée. `marker` : la version de la page d'accueil, null ailleurs. */
export function enterPage(pathname: string, marker: Landing | null) {
  attribution ??= readAttribution(location.href, document.referrer, navigator.userAgent);
  // Un aperçu (?v=) le reste jusqu'au prochain chargement complet.
  if (!landing?.preview && marker) landing = marker;
  if (!KEY) return;
  if (!isTrackedPath(pathname) || landing?.preview) {
    client?.set_config({ disable_session_recording: true });
    return;
  }
  const safe = safeLocation(location.href);
  if (safe !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(history.state, "", safe);
  syncVariantCookie();
  if (client?.config.disable_session_recording) client.set_config({ disable_session_recording: false });
  start();
  if (marker) sendExposure();
}

function sendExposure() {
  if (landing?.experiment && location.pathname === "/") track("exposition_landing", { variante: landing.variant });
}

/** Envoie un événement typé. Sans effet si la mesure est éteinte ou si la page n'est pas suivie. */
export function track<E extends EventName>(event: E, props: AnalyticsEvents[E], options?: { leaving?: boolean }) {
  if (!KEY || getChoice() === "refuse" || landing?.preview || !isTrackedPath(location.pathname)) return;
  if (!client) {
    if (queue.length < 50) queue.push(() => track(event, props));
    return;
  }
  client.capture(event, props, options?.leaving ? { transport: "sendBeacon", send_instantly: true } : undefined);
}

/** Provenance et variante à joindre à une inscription. Hors expérience, pas de variante. */
export function signupContext(): { attribution: Attribution; variant: Landing["variant"] | null } {
  attribution ??= readAttribution(location.href, document.referrer, navigator.userAgent);
  return { attribution, variant: landing?.experiment ? landing.variant : null };
}
