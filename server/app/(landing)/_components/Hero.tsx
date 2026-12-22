import { trackCta, trackSection } from "@/lib/analytics-events";
import type { Access, AppLink } from "@/lib/app-link";
import type { Variant } from "@/lib/landing-types";
import { WaitlistForm } from "../../(site)/_components/WaitlistForm";
import { Download } from "./Download";
import { Perch } from "./Elio";
import { Phone } from "./Phone";

const Kicker = () => <p className="lp-kicker">Elio, l&apos;assistant agenda sur iPhone</p>;

type HeroProps = { access: Access; app: AppLink | null };

function Join({ access, app }: HeroProps) {
  if (app) {
    return (
      <div className="lp-join">
        <Download app={app} cta="telecharger_hero" />
      </div>
    );
  }
  return (
    <div className="lp-join">
      {access === "liste" ? (
        <WaitlistForm placement="hero" submitLabel="Rejoindre la liste" />
      ) : (
        <a href="#comment" className="lp-btn" {...trackCta("hero_secondaire")}>
          Voir comment ça marche
        </a>
      )}
      <p className="lp-note">Bientôt sur iPhone.</p>
    </div>
  );
}

/** Version A, « la démo » : on voit une phrase devenir une semaine. */
function HeroDemo(props: HeroProps) {
  return (
    <section className="lp-wrap hero-a" {...trackSection("hero")}>
      <div className="hero-a-copy">
        <Perch className="perch-hero-phone" resident />
        <Kicker />
        <h1>Tu dis une phrase. Elio range ta semaine.</h1>
        <p className="lp-text">
          À la voix ou par écrit, comme ça vient. Le rendez-vous va dans ton Google Agenda, la révision dans un créneau libre,
          l&apos;anniversaire dans tes rappels.
        </p>
        <Join {...props} />
      </div>
      <div className="hero-a-phones">
        <Phone screen="today" className="hero-a-back" eager />
        <span className="hero-a-front">
          <Perch className="perch-hero-desktop" resident />
          <Phone screen="talk" eager />
        </span>
      </div>
    </section>
  );
}

/** Tout ce qui traîne en tête : [texte, inclinaison, décalage, présence de 0 à 1]. */
const THOUGHTS: [string, number, number, number][] = [
  ["rendu de compta vendredi", -4, 0, 1],
  ["c'est quand l'anniv de Zoé ?", 3, 6, 0.8],
  ["dentiste, rappeler", -2, -4, 0.62],
  ["payer la facture du natel", 5, 4, 0.9],
  ["horaire du boulot changé", -5, -2, 1],
  ["sac de gym !!", 4, 8, 0.7],
  ["réviser 3 h quelque part", -3, 2, 0.95],
  ["appeler mamie", 6, -6, 0.75],
  ["cadeau ?", -6, 5, 0.6],
];

/** Version B, « la tête pleine » : on se reconnaît, puis on voit la liste rangée. */
function HeroFullHead(props: HeroProps) {
  return (
    <section className="lp-wrap hero-b" {...trackSection("hero")}>
      <Perch className="perch-hero-b" resident />
      <Kicker />
      <h1>T&apos;as trop de trucs en tête. Vide-la ici.</h1>
      <p className="lp-text">
        Les cours, le boulot, le rendu de vendredi, l&apos;anniversaire de ta sœur. Balance tout en vrac à Elio, il range et te le rappelle
        au bon moment.
      </p>
      <Join {...props} />
      <ul className="thoughts" aria-label="Exemples de choses à lui dire">
        {THOUGHTS.map(([text, tilt, shift, presence]) => (
          <li key={text} style={{ "--tilt": `${tilt}deg`, "--shift": `${shift}px`, "--presence": presence } as React.CSSProperties}>
            {text}
          </li>
        ))}
      </ul>
      <span className="hero-b-phone">
        <Perch className="perch-on-phone" />
        <Phone screen="todo" />
      </span>
    </section>
  );
}

export const Hero = ({ variant, ...props }: HeroProps & { variant: Variant }) =>
  variant === "b" ? <HeroFullHead {...props} /> : <HeroDemo {...props} />;
