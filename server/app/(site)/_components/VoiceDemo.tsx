/**
 * Démonstration animée (HTML/CSS seulement) : un message vocal devient un agenda rangé.
 * La boucle dure 12 s ; avec « réduire les animations », l'état final s'affiche directement.
 */
const AGENDA = [
  { time: "08:15", title: "Cours de compta", kind: "school", label: "Cours" },
  { time: "14:00", title: "Réviser la compta", kind: "task", label: "Placé par Elio" },
  { time: "18:00", title: "Sport", kind: "fixed", label: "Rendez-vous" },
] as const;

export function VoiceDemo() {
  return (
    <div className="demo" aria-label="Exemple : un message vocal devient un agenda rangé" role="img">
      <div className="phone">
        <div className="phone-island" />
        <div className="phone-screen">
          <div className="demo-head">
            <span className="eyebrow">Mercredi 13 janvier</span>
            <strong>Demain</strong>
          </div>

          <div className="voice">
            <span className="voice-mic">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            </span>
            <span className="wave">
              {Array.from({ length: 22 }, (_, i) => (
                <i key={i} style={{ animationDelay: `${(i % 7) * 0.09}s`, height: `${30 + ((i * 37) % 70)}%` }} />
              ))}
            </span>
            <span className="voice-time">0:07</span>
          </div>

          <p className="transcript">« Demain sport à 18 h, faut que je révise la compta avant jeudi, et samedi c&apos;est l&apos;anniv de Léa. »</p>

          <p className="demo-sorting">
            <span className="spark" /> Elio range ta journée
          </p>

          <ul className="demo-agenda">
            {AGENDA.map((a) => (
              <li key={a.time} className={`item ${a.kind}`}>
                <span className="item-time">{a.time}</span>
                <span>
                  <span className="item-title">{a.title}</span>
                  <span className="item-kind">{a.label}</span>
                </span>
                <span className="dot" />
              </li>
            ))}
          </ul>

          <div className="demo-birthday">
            <span className="avatar" style={{ background: "var(--school)" }}>
              L
            </span>
            <span>
              <strong>Anniversaire de Léa</strong>
              <span>Samedi · je te le rappelle vendredi</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
