"use client";

import { useEffect, useRef, useState } from "react";
import { getChoice, signupContext } from "@/lib/analytics";
import { REASONS, type PriceAnswerBody, type Reason } from "@/lib/price-test";
import { WaitlistForm } from "./WaitlistForm";

const FEATURES = [
  "Tu lui parles en vrac, à l'écrit ou à la voix",
  "Il met tes rendez-vous dans ton agenda",
  "Il décale tes tâches quand ta journée change",
  "Ta to-do le matin, ton bilan le soir",
  "Les anniversaires de tes proches, rappelés à temps",
];

/** La question et ses suites. `preview` (?apercu) : rien n'est compté, pour regarder la page sans fausser le test. */
export function PriceQuestion({ price, preview }: { price: number; preview: boolean }) {
  const [step, setStep] = useState<"question" | "oui" | "non" | "merci">("question");
  const counted = useRef(false);
  const next = useRef<HTMLDivElement>(null);

  function send(body: Omit<PriceAnswerBody, "price" | "source">) {
    if (preview) return;
    const payload: PriceAnswerBody = { ...body, price, source: signupContext().attribution.source };
    // Une réponse perdue ne doit rien bloquer pour la personne.
    void fetch("/api/offre", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }).catch(() => {});
  }

  useEffect(() => {
    if (counted.current || getChoice() === "refuse") return;
    counted.current = true;
    send({ answer: "vue" });
    // Une seule fois, à l'affichage.
  }, []);

  // Le bouton touché disparaît : le focus suit la suite de la question.
  useEffect(() => {
    if (step !== "question") next.current?.focus();
  }, [step]);

  function reply(answer: "oui" | "non") {
    send({ answer });
    setStep(answer);
  }

  function explain(reason: Reason) {
    send({ answer: "raison", reason });
    setStep("merci");
  }

  if (step === "question") {
    return (
      <div className="plan offer-card">
        <p className="plan-price">
          <strong>{price}</strong> CHF <span>/ mois</span>
        </p>
        <p className="plan-note">Résiliable à tout moment.</p>
        <ul className="ticks">
          {FEATURES.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <div className="offer-actions">
          <button type="button" className="btn btn-primary btn-block" onClick={() => reply("oui")}>
            Oui, à ce prix
          </button>
          <button type="button" className="btn btn-soft btn-block" onClick={() => reply("non")}>
            Non
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="offer-next" ref={next} tabIndex={-1}>
      {step === "oui" && (
        <>
          <h2>Merci. On te prévient ?</h2>
          <p>Laisse ton e-mail et on t&apos;écrit quand tu peux essayer Elio. Tu ne paies rien et tu ne t&apos;engages à rien.</p>
          {preview ? <p className="fine">Aperçu : le formulaire est caché, rien n&apos;est enregistré.</p> : <WaitlistForm placement="offre" price={price} />}
        </>
      )}
      {step === "non" && (
        <>
          <h2>Merci, ça nous aide. Pourquoi ?</h2>
          <div className="offer-actions">
            {(Object.keys(REASONS) as Reason[]).map((r) => (
              <button key={r} type="button" className="btn btn-soft btn-block" onClick={() => explain(r)}>
                {REASONS[r]}
              </button>
            ))}
          </div>
        </>
      )}
      {step === "merci" && (
        <>
          <h2>C&apos;est noté, merci.</h2>
          <p>Ta réponse est anonyme.</p>
        </>
      )}
    </div>
  );
}
