import Link from "next/link";
import { trackCta, trackSection } from "@/lib/analytics-events";
import { PRICING, TRIAL_DAYS } from "@/lib/billing-core";
import { FAQ, HOME_DESCRIPTION, HOME_TITLE, homeJsonLd, pageMetadata } from "@/lib/site";
import { readLanding } from "@/lib/variant";
import { waitlistOpen } from "@/lib/waitlist-form";
import { Faq } from "./_components/Faq";
import { JsonLd } from "./_components/JsonLd";
import { LandingMarker } from "./_components/LandingMarker";
import { VoiceDemo } from "./_components/VoiceDemo";
import { WaitlistForm } from "./_components/WaitlistForm";

export const metadata = pageMetadata("/", HOME_TITLE, HOME_DESCRIPTION);

/** Semaine type : [genre, début en heures après 8 h, durée en heures]. */
type Block = ["school" | "task" | "fixed", number, number];
const WEEK: { day: string; blocks: Block[] }[] = [
  { day: "Lu", blocks: [["school", 1, 3], ["task", 5, 2]] },
  { day: "Ma", blocks: [["school", 0, 4], ["fixed", 6, 1]] },
  { day: "Me", blocks: [["task", 1, 2], ["school", 4, 3]] },
  { day: "Je", blocks: [["school", 0, 2], ["task", 3, 1], ["school", 5, 2]] },
  { day: "Ve", blocks: [["school", 1, 3], ["fixed", 6, 2]] },
];

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Les versions A et B se choisiront ici selon landing.variant. Pour l'instant, une seule page existe.
  const landing = await readLanding(searchParams);
  const waitlist = waitlistOpen(); // liste ouverte : on n'annonce ni prix ni essai
  return (
    <>
      <LandingMarker landing={landing} />
      <JsonLd data={homeJsonLd(FAQ)} />
      <section className="hero" {...trackSection("hero")}>
        <div className="hero-glow" aria-hidden />
        <div className="hero-copy">
          <p className="eyebrow">Ton assistant de tous les jours</p>
          <h1 className="hero-title">
            Parle.
            <br />
            <span>Elio s&apos;occupe du reste.</span>
          </h1>
          <p className="hero-sub">
            Dis-lui ta semaine en vrac, comme à un pote. Elio range tout dans ton agenda, le recale quand ça bouge et te rappelle ce qui
            compte vraiment.
          </p>
          <div className="hero-actions">
            {waitlist ? (
              <a href="#liste-attente" className="btn btn-primary" {...trackCta("hero")}>
                Rejoindre la liste d&apos;attente
              </a>
            ) : (
              <Link href="/prix" className="btn btn-primary" {...trackCta("hero")}>
                Essayer {TRIAL_DAYS} jours gratuits
              </Link>
            )}
            <a href="#comment" className="btn btn-ghost" {...trackCta("hero_secondaire")}>
              Voir comment ça marche
            </a>
          </div>
          <p className="hero-note">
            {waitlist ? "Bientôt sur iPhone." : <>Sans carte pour l&apos;essai · puis {PRICING.monthly.amount} CHF par mois</>}
          </p>
        </div>
        <VoiceDemo />
      </section>

      <section className="section" id="comment" {...trackSection("comment")}>
        <p className="eyebrow">Comment ça marche</p>
        <h2 className="section-title">Tu parles. Il range. Tu vis ta journée.</h2>
        <ol className="steps">
          <li>
            <span className="step-num">1</span>
            <strong>Tu lui dis tout, en vrac</strong>
            <p>Un message vocal en marchant, trois mots tapés entre deux cours. Pas besoin de formuler proprement.</p>
          </li>
          <li>
            <span className="step-num">2</span>
            <strong>Elio comprend et organise</strong>
            <p>Rendez-vous, tâches, idées, infos sur tes proches : chaque chose va au bon endroit, au bon moment.</p>
          </li>
          <li>
            <span className="step-num">3</span>
            <strong>Ta journée est prête</strong>
            <p>Chaque matin, tu sais quoi faire et quand. Si un imprévu tombe, le reste se décale tout seul.</p>
          </li>
        </ol>
      </section>

      <section className="section" {...trackSection("benefices")}>
        <p className="eyebrow">Ce qu&apos;il fait pour toi</p>
        <h2 className="section-title">Moins de charge mentale, plus de temps pour toi.</h2>
        <div className="benefits">
          <article className="benefit">
            <div className="benefit-visual" aria-hidden>
              <div className="mini-cal">
                {["13:00", "14:00", "15:00", "16:00", "17:00"].map((h) => (
                  <span key={h} className="mini-hour">
                    {h}
                  </span>
                ))}
                <div className="mini-block mini-fixed">Dentiste</div>
                <div className="mini-block mini-task">Réviser la compta</div>
              </div>
            </div>
            <h3>Ton agenda se recale tout seul</h3>
            <p>Un rendez-vous tombe pile sur ta révision ? Elio la déplace sur le prochain créneau libre, avant ta date limite. Tes cours et tes rendez-vous, eux, ne bougent jamais.</p>
          </article>

          <article className="benefit">
            <div className="benefit-visual benefit-visual-lock" aria-hidden>
              <p className="lock-time">7:00</p>
              <div className="notif">
                <div className="notif-head">
                  <span className="logo-dot" />
                  <strong>Elio</strong>
                  <span>maintenant</span>
                </div>
                <p>
                  <strong>Ta journée : 3 tâches</strong>
                  <br />
                  Cours de 8 h 15 à 12 h, puis la compta à 14 h. Ce soir : sport à 18 h.
                </p>
              </div>
            </div>
            <h3>Ta to-do t&apos;attend au réveil</h3>
            <p>À 7 h, ta journée tient en une notification. Le soir, Elio fait le bilan avec toi et reporte ce qui n&apos;a pas été fait.</p>
          </article>

          <article className="benefit">
            <div className="benefit-visual" aria-hidden>
              <div className="person mini-person">
                <div className="person-head">
                  <div className="avatar" style={{ background: "var(--school)" }}>
                    L
                  </div>
                  <div>
                    <div className="person-name">Léa</div>
                    <div className="person-meta">Amie · 24 ans samedi</div>
                  </div>
                  <span className="badge">dans 3 j</span>
                </div>
                <div className="chips">
                  <span className="chip">Escalade</span>
                  <span className="chip">Studio Ghibli</span>
                  <span className="chip gift">Idée : la BD qu&apos;elle voulait</span>
                </div>
              </div>
            </div>
            <h3>Il se souvient de tes proches</h3>
            <p>Leur anniversaire, ce qu&apos;ils aiment, ce que tu voulais leur offrir. Elio te prévient deux semaines avant, puis le jour J.</p>
          </article>
        </div>
      </section>

      <section className="section" id="etudiants" {...trackSection("etudiants")}>
        <div className="students">
          <div className="students-copy">
            <p className="eyebrow">Étudiants et apprentis</p>
            <h2 className="section-title">Ton horaire de cours, enfin dans ton agenda.</h2>
            <p>
              Colle ton lien HyperPlanning une seule fois. Tes cours s&apos;affichent avec le reste de ta vie, et Elio glisse tes révisions,
              ton boulot et tes sorties dans les vrais trous de ta semaine.
            </p>
            <ul className="ticks">
              <li>Jamais une révision posée pendant un cours</li>
              <li>Les examens et les rendus planifiés à l&apos;avance</li>
              <li>Un prix pensé pour un budget d&apos;étudiant</li>
            </ul>
          </div>
          <div className="week" aria-hidden>
            {WEEK.map(({ day, blocks }) => (
              <div key={day} className="week-col">
                <span className="week-day">{day}</span>
                <div className="week-track">
                  {blocks.map(([kind, top, hours], i) => (
                    <span
                      key={i}
                      className={`week-block week-${kind}`}
                      style={{ top: `${top * 12}%`, height: `${hours * 12 - 2}%`, animationDelay: `${0.2 + i * 0.15}s` }}
                    />
                  ))}
                </div>
              </div>
            ))}
            <div className="week-legend">
              <span className="lg-school">Cours</span>
              <span className="lg-task">Placé par Elio</span>
              <span className="lg-fixed">Rendez-vous</span>
            </div>
          </div>
        </div>
      </section>

      <section className="section section-narrow" {...trackSection("faq")}>
        <p className="eyebrow">Questions fréquentes</p>
        <h2 className="section-title">Tout ce que tu te demandes.</h2>
        <Faq items={FAQ} />
      </section>

      {waitlist && (
        <section className="section section-narrow center" id="liste-attente" {...trackSection("liste_attente")}>
          <p className="eyebrow">Liste d&apos;attente</p>
          <h2 className="section-title">Sois prévenu à l&apos;ouverture.</h2>
          <WaitlistForm placement="section" />
        </section>
      )}

      {!waitlist && (
        <section className="section" {...trackSection("cta_final")}>
          <div className="cta">
            <h2>Ta semaine, rangée en une phrase.</h2>
            <p>
              Essaie Elio {TRIAL_DAYS} jours, gratuitement. Ensuite {PRICING.monthly.amount} CHF par mois, sans engagement.
            </p>
            <Link href="/prix" className="btn btn-light" {...trackCta("cta_final")}>
              Commencer maintenant
            </Link>
          </div>
        </section>
      )}
    </>
  );
}
