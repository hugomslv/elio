"use client";

import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { trackCta } from "@/lib/analytics-events";
import type { Access, AppLink } from "@/lib/app-link";
import { chatEntries, type ChatEntry, type Mood } from "@/lib/elio-lines";
import { french } from "@/lib/typography";

/** Petit chat à questions choisies. Les réponses sont écrites à l'avance (lib/elio-lines.ts). */
export function Chat({ id, access, app, onMood, onClose }: { id: string; access: Access; app: AppLink | null; onMood: (mood: Mood) => void; onClose: () => void }) {
  const [asked, setAsked] = useState<ChatEntry[]>([]);
  const [thinking, setThinking] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    // La dernière question en haut : la réponse se lit depuis son début, les autres questions viennent après.
    const turn = scroller.current?.querySelector<HTMLElement>(".chat-turn:last-child");
    if (turn) scroller.current!.scrollTo({ top: turn.offsetTop - 14, behavior: "smooth" });
  }, [asked, thinking]);

  useEffect(() => {
    if (!thinking) return;
    const answer = setTimeout(() => {
      setThinking(false);
      onMood("joie");
    }, 750);
    return () => clearTimeout(answer);
  }, [thinking, onMood]);

  function ask(entry: ChatEntry) {
    track("elio_question", { question: entry.id });
    setAsked((list) => [...list, entry]);
    setThinking(true);
    onMood("pense");
    // Le bouton touché disparaît : sans ça, le focus retomberait en haut de la page.
    panel.current?.focus({ preventScroll: true });
  }

  const left = chatEntries(access).filter((c) => !asked.some((a) => a.id === c.id));
  return (
    <section
      className="chat"
      id={id}
      ref={panel}
      role="dialog"
      aria-label="Discuter avec Elio"
      tabIndex={-1}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <header className="chat-head">
        <span className="chat-perch" data-elio-chat aria-hidden />
        <strong>Elio</strong>
        <button type="button" className="chat-close" onClick={onClose} aria-label="Fermer">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <div className="chat-scroll" ref={scroller}>
        <div className="chat-log" role="log" aria-live="polite">
          <p className="chat-elio">Salut&nbsp;! Tu veux savoir quoi&nbsp;?</p>
          {asked.map((c, i) => (
            <div key={c.id} className="chat-turn">
              <p className="chat-me">{french(c.q)}</p>
              {thinking && i === asked.length - 1 ? (
                <p className="chat-elio chat-dots" aria-label="Elio réfléchit">
                  <i />
                  <i />
                  <i />
                </p>
              ) : (
                <p className="chat-elio">{french(c.a)}</p>
              )}
            </div>
          ))}
        </div>
        <div className="chat-choices">
          {left.map((c) => (
            <button key={c.id} type="button" onClick={() => ask(c)} disabled={thinking}>
              {french(c.q)}
            </button>
          ))}
        </div>
      </div>
      {app && (
        <a className="lp-btn chat-join" href={app.url} {...trackCta("telecharger_elio")}>
          Installer Elio
        </a>
      )}
      {access === "liste" && (
        <a className="lp-btn chat-join" href="#liste" onClick={onClose} {...trackCta("elio")}>
          Rejoindre la liste
        </a>
      )}
    </section>
  );
}
