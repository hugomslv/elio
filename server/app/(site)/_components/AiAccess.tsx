"use client";

import { useEffect, useState } from "react";

type Token = { id: string; name: string; createdAt: string; lastUsedAt: string | null; expiresAt: string };

const day = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "numeric", month: "long" });

/**
 * Brancher une IA sur la mémoire d'Elio (ELIO-29) : télécharger les fichiers markdown, ou créer un jeton
 * pour le serveur MCP en lecture seule. Le jeton n'est montré qu'une fois, juste après sa création.
 */
export function AiAccess({ mail }: { mail: boolean }) {
  const [tokens, setTokens] = useState<Token[] | null>(null);
  const [name, setName] = useState("Claude");
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endpoint = typeof window === "undefined" ? "/api/mcp" : `${window.location.origin}/api/mcp`;

  async function call<T>(path: string, init?: RequestInit): Promise<T | null> {
    setError(null);
    const res = await fetch(path, { ...init, headers: { "Content-Type": "application/json" } });
    const body = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (res.ok) return body;
    setError(body.error ?? "Ça n'a pas marché, réessaie.");
    return null;
  }

  const reload = async () => setTokens((await call<Token[]>("/api/mcp/tokens")) ?? []);
  useEffect(() => {
    void reload();
  }, []);

  async function create() {
    setBusy(true);
    const body = await call<Token & { token: string }>("/api/mcp/tokens", { method: "POST", body: JSON.stringify({ name }) });
    if (body) setCreated(body.token);
    await reload();
    setBusy(false);
  }

  async function revoke(id: string) {
    setBusy(true);
    await call(`/api/mcp/tokens/${id}`, { method: "DELETE" });
    await reload();
    setBusy(false);
  }

  return (
    <div className="ai-access">
      <h2>Connecter une IA</h2>
      <p>
        Ta mémoire (to-do, agenda, rappels, personnes, notes{mail ? ", colis, résumés de mails" : ""}) en fichiers markdown, lisibles par
        n&apos;importe quelle IA ou par Obsidian. En lecture seule : l&apos;IA ne peut rien changer.
      </p>
      <a className="btn btn-soft btn-block" href="/api/memory?format=zip">
        Télécharger ma mémoire (.zip)
      </a>

      <h3>Serveur MCP</h3>
      <p>
        Adresse : <code>{endpoint}</code>
      </p>
      {created && (
        <div className="status-card">
          <div>
            <strong>Copie ton jeton maintenant : il ne sera plus affiché.</strong>
            <p>
              En-tête : <code>Authorization: Bearer {created}</code>
            </p>
            <p>
              Ou, pour un connecteur sans en-tête (claude.ai) : <code>{`${endpoint}?token=${created}`}</code>
            </p>
            <p>Il expire dans 90 jours. Garde cette adresse pour toi : elle donne accès à ta mémoire.</p>
          </div>
        </div>
      )}
      <ul className="ai-tokens">
        {tokens?.map((t) => (
          <li key={t.id}>
            <span>
              <strong>{t.name}</strong> · créé le {day(t.createdAt)}
              {t.lastUsedAt ? ` · utilisé le ${day(t.lastUsedAt)}` : " · jamais utilisé"} · expire le {day(t.expiresAt)}
            </span>
            <button type="button" className="link-button" onClick={() => revoke(t.id)} disabled={busy}>
              Révoquer
            </button>
          </li>
        ))}
      </ul>
      <div className="ai-new">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Nom du jeton" />
        <button type="button" className="btn btn-primary" onClick={create} disabled={busy}>
          Créer un jeton
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}
