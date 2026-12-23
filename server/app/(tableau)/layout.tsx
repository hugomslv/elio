import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Unbounded } from "next/font/google";
import { AI_CONSENT_VERSION, webConsent } from "@/lib/aiConsent-core";
import { Sidebar } from "./_components/Sidebar";
import { Talk } from "./_components/Talk";
import { tableauCtx } from "./_components/ctx";
import "./tableau.css";

const display = Unbounded({ subsets: ["latin"], weight: "600", variable: "--font-display" });
const text = Geist({ subsets: ["latin"], variable: "--font-text" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = { title: "Tableau de bord · Elio", robots: { index: false } };
export const viewport: Viewport = { themeColor: "#050608" };

/** Tableau de bord sur ordinateur (ELIO-32), « Verre de nuit » : sidebar, contenu, champ « Parle à Elio ». Ni mesure d'audience, ni bandeau. */
export default async function TableauLayout({ children }: { children: React.ReactNode }) {
  const ctx = await tableauCtx();
  return (
    <div className={`tb ${display.variable} ${text.variable} ${mono.variable}`}>
      <Sidebar firstName={ctx.profile.first_name} />
      <div className="tb-main">
        <main className="tb-content">{children}</main>
        <Talk consent={webConsent(ctx.profile.settings) !== null} version={AI_CONSENT_VERSION} />
      </div>
    </div>
  );
}
