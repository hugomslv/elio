"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Reply = { text: string; error: boolean };

const json = { "content-type": "application/json" };

/** Envoie au serveur et renvoie le corps JSON, ou lève une erreur avec le message à montrer. */
async function call<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init).catch(() => null);
  if (!res) throw new Error("Pas de connexion. Réessaie dans un instant.");
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Elio n'a pas pu répondre. Réessaie dans un instant.");
  return body;
}

/**
 * « Parle à Elio » du tableau de bord (ELIO-32). Rien ne part à l'IA avant l'accord, donné une fois par compte
 * (même version que l'app) et enregistré sur le serveur, qui refuse sinon. Les messages passent par
 * POST /api/tableau/message, le même traitement que l'app ; la page est relue ensuite (Elio a pu ranger quelque chose).
 */
export function Talk({ consent, version }: { consent: boolean; version: number }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setReply(null);
    try {
      await action();
    } catch (err) {
      setReply({ text: (err as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  const setConsent = (given: boolean) =>
    run(async () => {
      if (!given && !window.confirm("Retirer ton accord ? Elio ne pourra plus te répondre depuis le tableau tant que tu ne l'as pas redonné.")) return;
      await call("/api/tableau/consent", given ? { method: "POST", headers: json, body: JSON.stringify({ version }) } : { method: "DELETE" });
      router.refresh();
    });

  function send(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    void run(async () => {
      try {
        const body = await call<{ reply: string }>("/api/tableau/message", { method: "POST", headers: json, body: JSON.stringify({ text: message }) });
        setReply({ text: body.reply, error: false });
        setText("");
      } finally {
        // Réponse, ou accord retiré depuis un autre onglet : la page se met à jour dans les deux cas.
        router.refresh();
      }
    });
  }

  if (!consent) {
    return (
      <section className="tb-talk" aria-label="Parle à Elio">
        {reply && (
          <p className="tb-talk-reply is-error" role="alert">
            {reply.text}
          </p>
        )}
        <div className="glass tb-consent">
          <span className="tb-orb tb-orb-sm" aria-hidden />
          <p>
            Pour te comprendre, Elio envoie ton message et ce qu&apos;il faut pour y répondre (agenda, tâches, projets, messages prévus, ville, région, trajet en train, fiches et notes) à Claude,
            l&apos;IA d&apos;Anthropic. Tu es d&apos;accord ?{" "}
            <a href="/confidentialite#ia" target="_blank" rel="noopener">
              Ce qui est envoyé
            </a>
          </p>
          <button type="button" onClick={() => setConsent(true)} disabled={busy}>
            {busy ? "…" : "J'accepte"}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="tb-talk" aria-label="Parle à Elio">
      {reply && (
        <p className={`tb-talk-reply${reply.error ? " is-error" : ""}`} role="status">
          {reply.text}
        </p>
      )}
      <form className="tb-talk-form glass" onSubmit={send}>
        <span className="tb-orb tb-orb-sm" aria-hidden />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Parle à Elio : « déplace mes révisions à demain 18 h »"
          aria-label="Message pour Elio"
          maxLength={2000}
          disabled={busy}
        />
        <button type="submit" disabled={busy || !text.trim()}>
          {busy ? "…" : "Envoyer"}
        </button>
      </form>
      <p className="tb-talk-note">
        Ton message part à Claude (Anthropic).{" "}
        <a href="/confidentialite#ia" target="_blank" rel="noopener">
          Ce qui est envoyé
        </a>{" "}
        ·{" "}
        <button type="button" className="tb-linkish" onClick={() => setConsent(false)} disabled={busy}>
          Retirer mon accord
        </button>
      </p>
    </section>
  );
}
