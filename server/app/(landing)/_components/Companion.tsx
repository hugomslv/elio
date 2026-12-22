"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import type { SectionId } from "@/lib/analytics-events";
import type { Access, AppLink } from "@/lib/app-link";
import { gazeToward, pickPerch, placeBubble, readingTime, stepSpring, stretch, type Point, type Spot, type Spring } from "@/lib/companion";
import { SIGNED_UP, sectionLines, type Line, type Mood } from "@/lib/elio-lines";
import type { Variant } from "@/lib/landing-types";
import { french } from "@/lib/typography";
import { WAITLIST_JOINED } from "@/lib/waitlist-form";
import { Chat } from "./Chat";
import { Elio } from "./Elio";
import { afterIntro, introIsOver } from "./intro-state";

/** Diamètre dessiné. Les autres tailles sont une mise à l'échelle : aucune mise en page pendant le vol. */
const BASE = 148;
/** Largeur que prend une bulle à côté de lui. */
const BUBBLE_ROOM = 250;
/** Sans rien faire pendant ce temps, il s'endort. */
const SLEEP_MS = 50_000;

const spotOf = (el: Element): Spot => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: r.width };
};

/**
 * Elio, le fil rouge de la page. Il vole vers les perchoirs ([data-elio-perch]) quand ils passent à l'écran, sinon il reste
 * dans le coin comme une bulle de chat. Il commente la section qu'on lit, suit le doigt ou la souris des yeux, et on peut le toucher.
 * La position est écrite directement dans le style à chaque image ; React ne gère que ce qu'il dit et son humeur.
 */
export function Companion({ variant, access, app, ai }: { variant: Variant; access: Access; app: AppLink | null; ai: boolean }) {
  const chatId = useId();
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLParagraphElement>(null);
  const dock = useRef<HTMLSpanElement>(null);
  const wake = useRef(() => {});
  const [line, setLine] = useState<Line | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [asleep, setAsleep] = useState(false);
  const [open, setOpen] = useState(false);
  const [chatMood, setChatMood] = useState<Mood>("ecoute");
  const isOpen = useRef(false);

  // ---------- Vol, regard et place de la bulle ----------
  useEffect(() => {
    const page = root.current!.closest<HTMLElement>(".lp")!;
    const perches = [...page.querySelectorAll("[data-elio-perch]")];
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const stop = new AbortController();
    const { signal } = stop;

    let x: Spring = { value: 0, velocity: 0 };
    let y: Spring = { value: 0, velocity: 0 };
    let size: Spring = { value: 0, velocity: 0 };
    let gaze: Point = { x: 0, y: 0 };
    let perch = -1;
    let frame = 0;
    let last = 0;
    let started = false;
    let scrollY = window.scrollY;
    let scrollSpeed = 0;
    let pointer: (Point & { at: number }) | null = null;
    let glance: Point = { x: 0, y: 0 };

    /** Haut du bandeau de consentement s'il est affiché, sinon bas de l'écran : Elio et sa bulle restent au-dessus. */
    const floor = () => page.querySelector(".consent")?.getBoundingClientRect().top ?? window.innerHeight;
    const target = (): Spot => {
      const inChat = page.querySelector("[data-elio-chat]");
      if (inChat) return spotOf(inChat);
      const bottom = floor();
      const free = (s: Spot) => (s.y + s.size * 0.8 > bottom ? { ...s, size: 0 } : s);
      perch = pickPerch(perches.map((p) => free(spotOf(p))), perch, window.innerHeight);
      if (perch >= 0) return spotOf(perches[perch]);
      const corner = spotOf(dock.current!);
      // Il ne cache ni « Refuser » ni « Rejoindre la liste » ou « Télécharger » : il monte sur le bandeau ou sur le bouton qui passe dessous.
      const banner = page.querySelector(".consent")?.getBoundingClientRect();
      if (banner && banner.right > corner.x - corner.size - BUBBLE_ROOM) corner.y = Math.min(corner.y, bottom - corner.size * 0.7);
      for (const form of page.querySelectorAll(".waitlist, .download-main")) {
        const r = form.getBoundingClientRect();
        const covers = r.right > corner.x - corner.size && r.bottom > corner.y - corner.size * 0.7 && r.top < corner.y + corner.size * 0.7;
        if (covers && r.top > corner.size * 2) corner.y = r.top - corner.size * 0.7;
      }
      return corner;
    };

    const look = (now: number): Point => {
      const here = { x: x.value, y: y.value };
      const field = document.activeElement;
      if (field instanceof HTMLInputElement) return gazeToward(here, spotOf(field));
      if (pointer && now - pointer.at < 2500) return gazeToward(here, pointer);
      if (Math.abs(scrollSpeed) > 60) return { x: 0, y: Math.sign(scrollSpeed) * 0.9 };
      return glance;
    };

    const draw = (now: number) => {
      const dt = last ? (now - last) / 1000 : 1 / 60;
      last = now;
      const to = target();
      scrollSpeed = dt > 0 ? (window.scrollY - scrollY) / dt : 0;
      scrollY = window.scrollY;
      const bubbleBox = { width: bubble.current!.offsetWidth, height: bubble.current!.offsetHeight };

      if (still.matches) {
        x = { value: to.x, velocity: 0 };
        y = { value: to.y, velocity: 0 };
        size = { value: to.size, velocity: 0 };
      } else {
        // Raideurs différentes : la trajectoire se courbe au lieu d'aller tout droit.
        x = stepSpring(x, to.x, 70, 13.5, dt);
        y = stepSpring(y, to.y, 130, 19, dt);
        size = stepSpring(size, to.size, 110, 16, dt);
      }
      const eyes = look(now);
      const ease = still.matches ? 1 : 1 - Math.exp(-dt * 11);
      gaze = { x: gaze.x + (eyes.x - gaze.x) * ease, y: gaze.y + (eyes.y - gaze.y) * ease };

      const s = stretch(x.velocity, y.velocity);
      const lean = Math.max(-16, Math.min(16, x.velocity * 0.02));
      const el = body.current!;
      el.style.transform =
        `translate3d(${x.value - BASE / 2}px, ${y.value - BASE / 2}px, 0) scale(${Math.max(0, size.value) / BASE}) ` +
        `rotate(${lean}deg) rotate(${s.angle}rad) scale(${s.along}, ${s.across}) rotate(${-s.angle}rad)`;
      el.style.setProperty("--gaze-x", gaze.x.toFixed(3));
      el.style.setProperty("--gaze-y", gaze.y.toFixed(3));

      const place = placeBubble(
        { x: x.value, y: y.value, size: size.value },
        bubbleBox,
        { width: document.documentElement.clientWidth, height: floor() },
      );
      bubble.current!.style.transform = `translate3d(${place.left}px, ${place.top}px, 0)`;
      bubble.current!.dataset.side = place.side;
      root.current!.dataset.docked = String(perch < 0);
      // En sortant de l'intro il couvre l'écran : on ne peut le toucher qu'une fois à sa taille.
      if (size.value < to.size * 1.25) root.current!.dataset.ready = "true";

      const resting =
        Math.hypot(x.velocity, y.velocity, size.velocity) < 2 &&
        Math.hypot(x.value - to.x, y.value - to.y, size.value - to.size) < 0.5 &&
        Math.hypot(gaze.x - eyes.x, gaze.y - eyes.y) < 0.01 &&
        scrollSpeed === 0;
      frame = resting ? 0 : requestAnimationFrame(draw);
      if (resting) last = 0;
    };
    const run = () => {
      if (started && !frame) frame = requestAnimationFrame(draw);
    };
    wake.current = run;

    const fromIntro = !introIsOver();
    const cancel = afterIntro(() => {
      const to = target();
      // Après l'intro on ressort de sa tête : il part du centre, immense, et va se poser. Sinon il est déjà à sa place.
      const from =
        fromIntro && !still.matches
          ? { x: window.innerWidth / 2, y: window.innerHeight / 2, size: Math.max(window.innerWidth, window.innerHeight) * 1.6 }
          : to;
      x = { value: from.x, velocity: 0 };
      y = { value: from.y, velocity: 0 };
      size = { value: from.size, velocity: 0 };
      started = true;
      page.dataset.live = "true";
      run();
    });

    let nap = 0;
    const active = () => {
      setAsleep(false);
      clearTimeout(nap);
      nap = window.setTimeout(() => setAsleep(true), SLEEP_MS);
    };
    const onPointer = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY, at: performance.now() };
      active();
      run();
    };
    active();
    window.addEventListener("pointermove", onPointer, { passive: true, signal });
    window.addEventListener("pointerdown", onPointer, { passive: true, signal });
    window.addEventListener("scroll", () => (active(), run()), { passive: true, signal });
    window.addEventListener("resize", run, { signal });
    // Une question ouverte ou une image chargée déplace ses perchoirs, un champ touché attire son regard.
    const layout = new ResizeObserver(run);
    layout.observe(page);
    const banner = new MutationObserver(run);
    banner.observe(page, { childList: true });
    document.addEventListener("focusin", run, { signal });
    document.addEventListener("focusout", run, { signal });

    // Même quand rien ne bouge, il jette un œil autour de lui.
    const idle = setInterval(() => {
      if (document.hidden || still.matches) return;
      const angle = Math.random() * Math.PI * 2;
      glance = Math.random() < 0.4 ? { x: 0, y: 0 } : { x: Math.cos(angle) * 0.7, y: Math.sin(angle) * 0.5 };
      run();
    }, 2300);

    return () => {
      stop.abort();
      cancel();
      layout.disconnect();
      banner.disconnect();
      clearInterval(idle);
      clearTimeout(nap);
      cancelAnimationFrame(frame);
      delete page.dataset.live;
    };
  }, []);

  // ---------- Ce qu'il dit ----------
  useEffect(() => {
    const page = root.current!.closest<HTMLElement>(".lp")!;
    const lines = sectionLines(variant, access);
    const said = new Set<Line>();
    let timer = 0;
    let celebrating = false;

    const say = (l: Line, then?: () => void) => {
      said.add(l);
      setLine(l);
      setSpeaking(true);
      wake.current();
      timer = window.setTimeout(() => {
        setSpeaking(false);
        then?.();
      }, readingTime(l.text));
    };
    const talkAbout = (id: SectionId) => {
      const next = lines[id]?.find((l) => !said.has(l));
      if (!next) return;
      timer = window.setTimeout(() => {
        // Pas pendant qu'on écrit son e-mail, ni par-dessus le chat.
        if (isOpen.current || document.activeElement instanceof HTMLInputElement) return;
        say(next, () => (timer = window.setTimeout(() => talkAbout(id), 2600)));
      }, 550);
    };

    // La section qui traverse le milieu de l'écran est celle qu'on lit.
    const reading = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          (e.target as HTMLElement).dataset.seen = "true";
          if (celebrating) continue;
          clearTimeout(timer);
          setSpeaking(false);
          talkAbout((e.target as HTMLElement).dataset.section as SectionId);
        }
      },
      { rootMargin: "-48% 0px -48% 0px" },
    );
    const cancel = afterIntro(() => {
      timer = window.setTimeout(() => page.querySelectorAll("[data-section]").forEach((s) => reading.observe(s)), 500);
    });

    const onJoined = () => {
      clearTimeout(timer);
      celebrating = true;
      say(SIGNED_UP, () => (celebrating = false));
    };
    window.addEventListener(WAITLIST_JOINED, onJoined);
    return () => {
      window.removeEventListener(WAITLIST_JOINED, onJoined);
      reading.disconnect();
      cancel();
      clearTimeout(timer);
    };
  }, [variant, access]);

  useEffect(() => wake.current(), [line]);

  // Le chat s'ouvre, se ferme ou grandit avec une réponse : il change de place.
  useEffect(() => {
    wake.current();
    if (!open) return;
    const chat = root.current!.querySelector(".chat")!;
    const resized = new ResizeObserver(() => wake.current());
    resized.observe(chat);
    return () => resized.disconnect();
  }, [open]);

  const toggle = useCallback((next: boolean) => {
    isOpen.current = next;
    setOpen(next);
    setSpeaking(false);
    setChatMood("ecoute");
    if (next) track("elio_ouvert", {});
    else body.current?.focus({ preventScroll: true });
  }, []);
  const close = useCallback(() => toggle(false), [toggle]);
  const moved = useCallback(() => wake.current(), []);

  const mood: Mood = open ? chatMood : speaking && line ? line.mood : asleep ? "dort" : "pote";
  return (
    <div className="companion" ref={root} data-open={open}>
      <span className="companion-dock" ref={dock} aria-hidden />
      {open && <Chat id={chatId} access={access} app={app} ai={ai} onMood={setChatMood} onMoved={moved} onClose={close} />}
      <p className="companion-bubble" ref={bubble} data-on={speaking && !open} aria-hidden>
        {line && french(line.text)}
      </p>
      <button
        type="button"
        className="companion-body"
        ref={body}
        onClick={() => toggle(!open)}
        aria-label={open ? "Fermer la discussion avec Elio" : "Poser une question à Elio"}
        aria-expanded={open}
        aria-controls={open ? chatId : undefined}
      >
        <span className="companion-float">
          <Elio mood={mood} />
        </span>
      </button>
    </div>
  );
}
