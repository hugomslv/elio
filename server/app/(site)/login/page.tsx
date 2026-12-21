import type { Metadata } from "next";
import { LoginForm } from "../_components/LoginForm";
import { Logo } from "../_components/Logo";

export const metadata: Metadata = { title: "Connexion · Elio", robots: { index: false } };

/** N'accepte qu'un chemin interne comme destination après connexion (« /\site.com » vaut « //site.com » pour le navigateur). */
function safeNext(raw: string | string[] | undefined): string {
  const next = Array.isArray(raw) ? raw[0] : raw;
  return next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/compte";
}

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const next = safeNext((await searchParams).next);
  return (
    <section className="section section-narrow center auth">
      <Logo size={56} />
      <h1 className="section-title">Content de te voir.</h1>
      <p className="section-lead">Entre ton e-mail : on t&apos;envoie un code à 6 chiffres. Pas de mot de passe à retenir.</p>
      <LoginForm next={next} />
    </section>
  );
}
