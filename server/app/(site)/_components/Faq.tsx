import { trackFaq } from "@/lib/analytics-events";
import type { FaqItem } from "@/lib/site";
import { french } from "@/lib/typography";

/** Questions fréquentes. Passer la même liste à faqJsonLd() pour que les données structurées restent identiques. */
export function Faq({ items }: { items: readonly FaqItem[] }) {
  return (
    <div className="faq">
      {items.map((f) => (
        <details key={f.id} {...trackFaq(f.id)}>
          <summary>{french(f.q)}</summary>
          <p>{french(f.a)}</p>
        </details>
      ))}
    </div>
  );
}
