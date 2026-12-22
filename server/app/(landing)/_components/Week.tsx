/** Une semaine d'exemple : [début, fin, genre, texte], de 8 h à 20 h. */
type Kind = "cours" | "elio" | "fixe";
const WEEK: Record<string, [number, number, Kind, string][]> = {
  Lun: [[8, 12, "cours", "Cours"], [14, 16, "elio", "Compta"], [18, 20, "fixe", "Gym"]],
  Mar: [[9, 12, "cours", "Cours"], [14, 15.5, "fixe", "Dentiste"], [16, 17.5, "elio", "Dossier"]],
  Mer: [[8, 10, "cours", "Cours"], [10.5, 12, "elio", "Courses"], [13, 17, "cours", "Cours"]],
  Jeu: [[8, 17, "fixe", "Travail"], [18, 20, "fixe", "Gym"]],
  Ven: [[8, 12, "cours", "Cours"], [13, 15, "elio", "Révisions"], [17, 19.5, "fixe", "Resto"]],
};
const OPENS = 8;
const HOURS = 12;

/** Les tâches d'Elio tombent en place quand la section arrive à l'écran (landing.css, [data-seen]). */
export function Week() {
  let order = 0;
  return (
    <>
      <div
        className="week-grid"
        role="img"
        aria-label="Exemple de semaine : les cours en violet, les rendez-vous en gris, et les tâches placées par Elio en bleu dans les trous."
      >
        {Object.entries(WEEK).map(([day, blocks]) => (
          <div key={day} className="week-day-col">
            <span>{day}</span>
            <div>
              {blocks.map(([from, to, kind, label]) => (
                <i
                  key={from}
                  className={`week-slot week-slot-${kind}`}
                  style={
                    {
                      top: `${((from - OPENS) / HOURS) * 100}%`,
                      height: `calc(${((to - from) / HOURS) * 100}% - 3px)`,
                      "--order": kind === "elio" ? order++ : 0,
                    } as React.CSSProperties
                  }
                >
                  {label}
                </i>
              ))}
            </div>
          </div>
        ))}
      </div>
      <ul className="week-key">
        <li className="week-key-cours">Tes cours</li>
        <li className="week-key-elio">Placé par Elio</li>
        <li className="week-key-fixe">Tes rendez-vous</li>
      </ul>
    </>
  );
}
