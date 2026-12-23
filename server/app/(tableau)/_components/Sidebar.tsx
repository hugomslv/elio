"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const SECTIONS = [
  { href: "/tableau", label: "Aujourd'hui", icon: "M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" },
  { href: "/tableau/agenda", label: "Agenda", icon: "M5 6h14v13H5zM5 10h14M9 4v4M15 4v4" },
  { href: "/tableau/personnes", label: "Personnes", icon: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.5 19a5.5 5.5 0 0 1 11 0M16 11a2.5 2.5 0 1 0 0-5M17.5 14.5A4.5 4.5 0 0 1 20.5 19" },
  { href: "/tableau/notes", label: "Notes", icon: "M7 4h7l4 4v12H7zM14 4v4h4M10 12h5M10 16h5" },
];

/** Section active : la plus longue adresse qui préfixe la page (« /tableau » seul pour Aujourd'hui). */
function active(pathname: string): string {
  const match = SECTIONS.filter((s) => (s.href === "/tableau" ? pathname === s.href : pathname.startsWith(s.href)));
  return match.at(-1)?.href ?? "";
}

export function Sidebar({ firstName }: { firstName: string | null }) {
  const current = active(usePathname());
  return (
    <aside className="tb-side">
      <Link href="/tableau" className="tb-brand" aria-label="Elio, aujourd'hui">
        <span className="tb-orb" aria-hidden />
        <span>elio</span>
      </Link>
      <nav className="tb-nav" aria-label="Sections">
        {SECTIONS.map((s) => (
          <Link key={s.href} href={s.href} className="tb-nav-link" aria-current={current === s.href ? "page" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d={s.icon} />
            </svg>
            {s.label}
          </Link>
        ))}
      </nav>
      {/* Chargement complet : /compte appartient au site, avec son propre habillage. */}
      <a href="/compte" className="tb-account">
        <span className="tb-avatar" aria-hidden>
          {(firstName?.trim()[0] ?? "?").toUpperCase()}
        </span>
        <span>
          {firstName?.trim() || "Mon compte"}
          <small>Mon compte</small>
        </span>
      </a>
    </aside>
  );
}
