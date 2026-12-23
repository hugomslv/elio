"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Coche ou décoche une tâche par POST /api/tasks : la même route que l'app (série comprise), puis relit la page. */
export function TaskCheck({ id, title, done }: { id: string; title: string; done: boolean }) {
  const router = useRouter();
  const [checked, setChecked] = useState(done);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    const next = !checked;
    setChecked(next);
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/tasks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, done: next }) });
      if (!res.ok) throw new Error(String(res.status));
      router.refresh();
    } catch {
      setChecked(!next);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={`tb-check${checked ? " is-done" : ""}${failed ? " is-error" : ""}`}
      role="checkbox"
      aria-checked={checked}
      aria-label={checked ? `Décocher « ${title} »` : `Cocher « ${title} »`}
      title={failed ? "Pas enregistré, réessaie." : undefined}
      onClick={toggle}
      disabled={busy}
    >
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M6 12.5l4 4 8-9" />
      </svg>
    </button>
  );
}
