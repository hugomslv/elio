import type { Mood } from "@/lib/elio-lines";

/**
 * Elio, dessiné en HTML et SVG : l'orbe, ses yeux et l'anneau. Toutes les humeurs sont dans la page, le CSS montre celle de `mood`.
 * La taille vient de `font-size` : 1em = le diamètre de la boule. Purement décoratif, donc caché des lecteurs d'écran.
 */
export function Elio({ mood = "pote", ring = true, className = "" }: { mood?: Mood; ring?: boolean; className?: string }) {
  return (
    <span className={`elio ${className}`} data-mood={mood} aria-hidden>
      {ring && (
        <svg className="elio-ring" viewBox="0 0 100 100">
          <ellipse cx="50" cy="50" rx="47" ry="13" fill="none" stroke="rgba(59,232,255,.35)" strokeWidth="1.2" />
          <circle className="elio-moon elio-moon-back" r="2.6" />
        </svg>
      )}
      <span className="elio-ball" />
      <span className="elio-shine" />
      <svg className="elio-face" viewBox="0 0 100 100">
        <g className="elio-gaze">
          <g className="elio-blink">
            <g className="elio-eyes" data-for="pote">
              <rect x="33" y="36" width="9" height="20" rx="4.5" />
              <rect x="55" y="36" width="9" height="20" rx="4.5" />
              <circle cx="36" cy="40" r="2" />
              <circle cx="58" cy="40" r="2" />
            </g>
            <g className="elio-eyes" data-for="ecoute">
              <rect x="31" y="32" width="11" height="25" rx="5.5" />
              <rect x="55" y="32" width="11" height="25" rx="5.5" />
              <circle cx="35" cy="37" r="2.4" />
              <circle cx="59" cy="37" r="2.4" />
            </g>
            <g className="elio-eyes" data-for="pense">
              <rect x="36" y="30" width="9" height="16" rx="4.5" />
              <rect x="58" y="30" width="9" height="16" rx="4.5" />
              <circle cx="40" cy="33" r="2" />
              <circle cx="62" cy="33" r="2" />
            </g>
          </g>
          <g className="elio-eyes elio-lines" data-for="joie">
            <path d="M31 50q6-10 12 0M54 50q6-10 12 0M42 63q6 5 12 0" />
          </g>
          <g className="elio-eyes elio-lines" data-for="dort">
            <path d="M31 47q6 5 12 0M54 47q6 5 12 0" />
          </g>
        </g>
      </svg>
      {ring && (
        <svg className="elio-ring" viewBox="0 0 100 100">
          <path d="M3 50A47 13 0 0 0 97 50" fill="none" stroke="#3be8ff" strokeWidth="1.6" />
          <circle className="elio-moon elio-moon-front" r="2.6" />
        </svg>
      )}
    </span>
  );
}

/** Une place où Elio vient se poser quand elle est à l'écran. `resident` : il y est déjà avant que le JavaScript ne démarre. */
export function Perch({ className = "", resident = false }: { className?: string; resident?: boolean }) {
  return (
    <span className={`perch ${className}`} data-elio-perch aria-hidden>
      {resident && <Elio className="perch-resident" />}
    </span>
  );
}
