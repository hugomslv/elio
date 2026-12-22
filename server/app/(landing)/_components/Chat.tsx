"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { track } from "@/lib/analytics";
import { trackCta } from "@/lib/analytics-events";
import type { Access, AppLink } from "@/lib/app-link";
import { chatEntries, type ChatEntry, type Mood } from "@/lib/elio-lines";
import { EXCUSES, MAX_HISTORY, MAX_QUESTION, VISITOR_LIMIT, type SiteChatBody, type SiteChatError, type SiteChatReply } from "@/lib/site-chat-form";
import { french } from "@/lib/typography";

/** `id` : question proposée. `a` null : Elio réfléchit. `error` : l'IA n'a pas répondu, `a` est une excuse. */
type Turn = { id?: string; q: string; a: string | null; error?: SiteChatError };

/** Plus de questions libres aujourd'hui : le champ disparaît. */
const isOver = (error?: SiteChatError) => error === "visiteur" || error === "plafond";

async function askClaude(body: SiteChatBody, signal: AbortSignal): Promise<SiteChatReply> {
  try {
    const res = await fetch("/api/elio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    return (await res.json()) as SiteChatReply;
  } catch {
    return { error: "panne" };
  }
}

/**
 * Petit chat. Les questions proposées ont des réponses écrites à l'avance (lib/elio-lines.ts), immédiates et gratuites.
 * `ai` : on peut aussi écrire sa question, Claude répond (app/api/elio).
 */
export function Chat({ id, access, app, ai, onMood, onMoved, onClose }: { id: string; access: Access; app: AppLink | null; ai: boolean; onMood: (mood: Mood) => void; onMoved: () => void; onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const panel = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);
  const thinking = turns.at(-1)?.a === null;

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    return () => pending.current?.abort();
  }, []);

  useEffect(() => {
    // La dernière question en haut : la réponse se lit depuis son début, les autres questions viennent après.
    const turn = scroller.current?.querySelector<HTMLElement>(".chat-turn:last-child");
    if (turn) scroller.current!.scrollTo({ top: turn.offsetTop - 14, behavior: "smooth" });
  }, [turns]);

  useEffect(() => {
    // Sur iPhone, le clavier passe par-dessus la page sans la redimensionner : le chat se cale sur la partie visible.
    const view = window.visualViewport;
    if (!view) return;
    const fit = () => {
      const hidden = window.innerHeight - view.height - view.offsetTop;
      const chat = panel.current!;
      const typing = view.scale === 1 && hidden > 80;
      chat.dataset.typing = String(typing);
      chat.style.setProperty("--keyboard", typing ? `${hidden}px` : "0px");
      chat.style.setProperty("--visible", typing ? `${view.height}px` : "100dvh");
      onMoved();
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, [onMoved]);

  /** Affiche la question, attend la réponse, puis la met à sa place. */
  async function ask(turn: Pick<Turn, "id" | "q">, answer: (signal: AbortSignal) => Promise<Pick<Turn, "a" | "error">>) {
    const run = new AbortController();
    pending.current = run;
    track("elio_question", { question: turn.id ?? "libre" });
    setTurns((list) => [...list, { ...turn, a: null }]);
    onMood("pense");
    const result = await answer(run.signal);
    if (run.signal.aborted) return;
    setTurns((list) => [...list.slice(0, -1), { ...turn, ...result }]);
    onMood(result.error ? "pote" : "joie");
    // Le champ va disparaître : on garde le focus dans le chat, sinon Échap ne le fermerait plus.
    if (isOver(result.error)) panel.current?.focus({ preventScroll: true });
  }

  function choose(entry: ChatEntry) {
    void ask(entry, async () => {
      await new Promise((done) => setTimeout(done, 750));
      return { a: entry.a };
    });
    // Le bouton touché disparaît : sans ça, le focus retomberait en haut de la page.
    panel.current?.focus({ preventScroll: true });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const question = draft.trim();
    if (!question || thinking) return;
    const history = turns.flatMap(({ q, a, error }) => (a && !error ? [{ q, a }] : [])).slice(-MAX_HISTORY);
    setDraft("");
    void ask({ q: question }, async (signal) => {
      const reply = await askClaude({ question, history }, signal);
      return "answer" in reply ? { a: reply.answer } : { a: EXCUSES[reply.error] ?? EXCUSES.panne, error: reply.error };
    });
  }

  const left = chatEntries(access).filter((c) => !turns.some((t) => t.id === c.id));
  const canWrite = ai && !turns.some((t) => isOver(t.error));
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
          {turns.map((t, i) => (
            // ph-no-capture : ce qu'un visiteur écrit, et la réponse qui peut le répéter, n'apparaît pas dans les enregistrements PostHog.
            <div key={i} className={t.id ? "chat-turn" : "chat-turn ph-no-capture"}>
              <p className="chat-me">{t.id ? french(t.q) : t.q}</p>
              {t.a === null ? (
                <p className="chat-elio chat-dots" aria-label="Elio réfléchit">
                  <i />
                  <i />
                  <i />
                </p>
              ) : (
                <p className="chat-elio">{french(t.a)}</p>
              )}
            </div>
          ))}
        </div>
        <div className="chat-choices">
          {left.map((c) => (
            <button key={c.id} type="button" onClick={() => choose(c)} disabled={thinking}>
              {french(c.q)}
            </button>
          ))}
        </div>
      </div>
      {canWrite && (
        <form className="chat-form" onSubmit={submit}>
          <div className="chat-field">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={MAX_QUESTION}
              placeholder="Écris ta question"
              aria-label="Ta question à Elio"
              aria-describedby={`${id}-note`}
              autoComplete="off"
              enterKeyHint="send"
            />
            <button type="submit" aria-label="Envoyer" aria-disabled={thinking || !draft.trim()}>
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            </button>
          </div>
          <p id={`${id}-note`}>
            {VISITOR_LIMIT} questions par jour. Réponses d&apos;une IA, elle peut se tromper. N&apos;écris rien de privé. <a href="/mentions-legales#chat">En savoir plus</a>
          </p>
        </form>
      )}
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
