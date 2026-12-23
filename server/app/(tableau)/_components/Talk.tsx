"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** « Parle à Elio » : envoie à POST /api/message, la même fonction que l'app, puis relit la page (Elio a pu ranger quelque chose). */
export function Talk() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<{ text: string; error: boolean } | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setReply(null);
    try {
      const res = await fetch("/api/message", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: message }) });
      const body = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (res.ok && body.reply) {
        setReply({ text: body.reply, error: false });
        setText("");
        router.refresh();
      } else setReply({ text: body.error ?? "Elio n'a pas pu répondre. Réessaie dans un instant.", error: true });
    } catch {
      setReply({ text: "Pas de connexion. Réessaie dans un instant.", error: true });
    } finally {
      setBusy(false);
    }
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
    </section>
  );
}
