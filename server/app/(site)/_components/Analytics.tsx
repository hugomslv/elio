"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { analyticsConfigured, enterPage, track } from "@/lib/analytics";
import { isSectionVisible, isTrackedPath, newScrollMarks, SectionTimer } from "@/lib/analytics-core";
import type { CtaId, ScrollMark, SectionId } from "@/lib/analytics-events";
import type { Landing } from "@/lib/landing-types";

/** Lit la version posée par <LandingMarker />, s'il y en a une sur la page. */
function readMarker(): Landing | null {
  const el = document.querySelector<HTMLElement>("[data-landing]");
  if (!el) return null;
  return {
    variant: el.dataset.landing === "b" ? "b" : "a",
    experiment: el.dataset.experiment === "true",
    preview: el.dataset.preview === "true",
  };
}

/**
 * Mesure d'audience du site public : écoute les attributs data-section, data-cta et data-faq de la page
 * (voir lib/analytics-events.ts) et le défilement. N'affiche rien.
 */
export function Analytics() {
  const pathname = usePathname();

  useEffect(() => {
    enterPage(pathname, readMarker());
    if (!analyticsConfigured || !isTrackedPath(pathname)) return;

    const stop = new AbortController();
    const { signal } = stop;
    const timer = new SectionTimer();
    const marks = new Set<ScrollMark>();

    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.section as SectionId;
          const visible = isSectionVisible(e.intersectionRect.height, e.boundingClientRect.height, window.innerHeight);
          if (timer.update(id, visible && !document.hidden, performance.now())) track("section_vue", { section: id });
        }
      },
      { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
    );
    const sections = document.querySelectorAll<HTMLElement>("[data-section]");
    const observe = () => sections.forEach((s) => seen.observe(s));
    observe();

    const sendTimes = (leaving: boolean) => {
      for (const t of timer.flush(performance.now(), true)) track("section_temps", { ...t, page: pathname }, { leaving });
    };

    const onScroll = () => {
      const page = document.documentElement;
      for (const pourcentage of newScrollMarks(window.scrollY, window.innerHeight, page.scrollHeight, marks)) {
        track("defilement", { pourcentage });
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true, signal });

    // Phase de capture : l'événement part avant que le clic ne change de page.
    document.addEventListener(
      "click",
      (e) => {
        const cta = (e.target as Element).closest<HTMLElement>("[data-cta]");
        if (cta) track("clic_bouton", { emplacement: cta.dataset.cta as CtaId });
      },
      { capture: true, signal },
    );
    // « toggle » ne remonte pas dans le document : il faut l'écouter en capture.
    document.addEventListener(
      "toggle",
      (e) => {
        const item = e.target as HTMLDetailsElement;
        if (item.dataset?.faq && item.open) track("faq_ouverte", { question: item.dataset.faq });
      },
      { capture: true, signal },
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) {
          sendTimes(true);
          return;
        }
        // Au retour, l'observateur redonne l'état de chaque section.
        seen.disconnect();
        observe();
      },
      { signal },
    );
    window.addEventListener("pagehide", () => sendTimes(true), { signal });

    return () => {
      stop.abort();
      seen.disconnect();
      sendTimes(false);
    };
  }, [pathname]);

  return null;
}
