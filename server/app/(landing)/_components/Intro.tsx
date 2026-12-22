"use client";

import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { Elio } from "./Elio";
import { endIntro, introIsOver } from "./intro-state";

/** Pensées qui filent quand on est dans la tête d'Elio : [texte, x, y] en part de l'écran depuis le centre, dans l'ordre de passage. */
const THOUGHTS: [string, number, number][] = [
  ["dentiste jeudi 14 h", -28, -22],
  ["anniv de Zoé", 30, -12],
  ["rendu vendredi", -24, 20],
  ["sac de gym !!", 26, 26],
  ["appeler mamie", -34, 4],
  ["réviser la compta", 12, -32],
  ["horaire du boulot", 34, 8],
  ["cadeau ?", -10, 34],
  ["payer le natel", -16, -36],
];

/**
 * Rechargement, retour arrière ou lien vers une section : pas d'intro. Lu avant le premier affichage, sans rien stocker.
 * Écrit en script pour décider avant que React ne démarre.
 */
const SKIP_SCRIPT = `try{var n=performance.getEntriesByType("navigation")[0];if(location.hash||(n&&n.type!=="navigate"))document.documentElement.classList.add("no-intro")}catch(e){}`;

/** Vrai si le visiteur est arrivé directement ici. Venu d'une autre page du site, il a déjà quitté l'accueil : pas d'intro. */
function landedHere(): boolean {
  if (typeof window === "undefined") return true;
  const entry = performance.getEntriesByType("navigation")[0];
  // Pas location.pathname : pendant le changement de page, il donne encore l'ancienne adresse.
  return !introIsOver() && (!entry || new URL(entry.name).pathname === "/");
}

/**
 * L'intro : Elio s'approche, dit bonjour, puis on entre par son œil. Tout le déroulé est en CSS (landing.css, « Intro »),
 * donc elle joue et disparaît même si le JavaScript tarde ou manque. Un geste suffit pour la passer.
 */
export function Intro() {
  const [mounted, setMounted] = useState(landedHere);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || getComputedStyle(el).display === "none") {
      endIntro();
      setMounted(false);
      return;
    }
    const stop = new AbortController();
    const { signal } = stop;
    let done = false;
    const finish = (fin: "vue" | "passee") => {
      if (done) return;
      done = true;
      track("intro", { fin });
      stop.abort();
      if (fin === "passee") el.classList.add("intro-skipped");
      endIntro();
      setTimeout(() => setMounted(false), fin === "passee" ? 400 : 0);
    };
    const skip = () => finish("passee");
    // Défiler, toucher ou appuyer sur une touche : le visiteur veut la page, il l'a. Toucher = « click », pas « pointerdown » :
    // sinon l'intro s'efface sous le doigt et le clic tombe sur ce qu'il y a dessous, par exemple « Accepter » les cookies.
    el.addEventListener("click", skip, { signal });
    for (const type of ["wheel", "touchmove", "keydown"]) window.addEventListener(type, skip, { passive: true, signal });
    el.addEventListener("animationend", (e) => e.target === el && finish("vue"), { signal });
    // Le JavaScript est arrivé après la fin : l'animation ne préviendra plus.
    if (getComputedStyle(el).visibility === "hidden") finish("vue");
    return () => stop.abort();
  }, []);

  if (!mounted) return null;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SKIP_SCRIPT }} />
      <div className="intro" ref={root}>
        <div className="intro-scene" aria-hidden>
          <div className="intro-camera">
            <Elio className="intro-elio" ring={false} />
          </div>
          <p className="intro-say intro-say-1">Salut, moi c&apos;est Elio.</p>
          <p className="intro-say intro-say-2">Viens, entre dans ma tête.</p>
          <div className="intro-inside">
            {THOUGHTS.map(([text, x, y], i) => (
              <span key={text} style={{ "--x": `${x}vw`, "--y": `${y}vh`, "--i": i } as React.CSSProperties}>
                {text}
              </span>
            ))}
          </div>
        </div>
        <button type="button" className="intro-skip">
          Passer
        </button>
      </div>
    </>
  );
}
