/** Écrans de l'app, avec des prénoms de démonstration. Images de 780 × 1688 dans public/landing/. */
const SCREENS = {
  talk: "L'écran Parler d'Elio : la phrase « Dentiste jeudi 14 h, faut que je révise la compta avant vendredi, et l'anniv de Zoé, c'est le 23 » devient un rendez-vous, une révision et un rappel d'anniversaire.",
  today: "L'écran Aujourd'hui d'Elio : les cours, les tâches et la gym de la journée, heure par heure.",
  todo: "La to-do du jour dans Elio : appeler mamie, réviser les maths, commander le cadeau de Zoé.",
  agenda: "L'agenda de la semaine dans Elio : les révisions ont été avancées à 17 h parce qu'un resto tombait dessus.",
  person: "La fiche de Zoé dans Elio : son anniversaire le 23 janvier, une idée de cadeau et son allergie aux noix.",
} as const;

export type Screen = keyof typeof SCREENS;

/** `cropped` : seulement le haut du téléphone, posé sur le bas d'une carte. `eager` : visible dès l'arrivée. */
export function Phone({ screen, className = "", cropped = false, eager = false }: { screen: Screen; className?: string; cropped?: boolean; eager?: boolean }) {
  return (
    <span className={`phone ${cropped ? "phone-cropped" : ""} ${className}`}>
      {/* Image déjà à la bonne taille et en WebP : next/image n'apporterait qu'un passage de plus par le serveur. */}
      <img src={`/landing/${screen}.webp`} alt={SCREENS[screen]} width={780} height={1688} loading={eager ? "eager" : "lazy"} decoding="async" />
    </span>
  );
}
