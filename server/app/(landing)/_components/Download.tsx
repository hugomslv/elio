import QRCode from "qrcode";
import { trackCta, type CtaId } from "@/lib/analytics-events";
import type { AppLink } from "@/lib/app-link";

/** Bouton d'installation. Sur ordinateur, un QR code s'ajoute pour continuer sur l'iPhone (landing.css, « Téléchargement »). */
export async function Download({ app, cta }: { app: AppLink; cta: CtaId }) {
  // Dessiné par le serveur : ni script ni service externe pour le visiteur.
  const qr = await QRCode.toString(app.url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#050608", light: "#0000" } });
  return (
    <div className="download">
      <div className="download-main">
        <a href={app.url} className="lp-btn" {...trackCta(cta)}>
          {app.kind === "store" ? "Télécharger sur l'App Store" : "Installer la bêta"}
        </a>
        <p className="lp-note">
          {app.kind === "store" ? "Pour iPhone." : "Pour iPhone. Apple te fait d'abord installer TestFlight, son app pour les versions de test."}
        </p>
      </div>
      <div className="download-qr">
        <span role="img" aria-label="QR code vers la page d'installation" dangerouslySetInnerHTML={{ __html: qr }} />
        <p>Scanne avec ton iPhone</p>
      </div>
    </div>
  );
}
