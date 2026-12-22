"use client";

import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import { appHref } from "@/lib/appPages";

const AppMode = createContext(false);

/** Entoure les pages ouvertes par l'app (?app=1). */
export function AppModeProvider({ children }: { children: ReactNode }) {
  return <AppMode.Provider value={true}>{children}</AppMode.Provider>;
}

/**
 * Lien interne des pages légales et d'aide. Ouvertes par l'app, elles gardent ?app=1 ; un lien vers une page qui n'existe
 * pas sans menu (Mon compte) devient du simple texte.
 */
export function SiteLink({ href, children }: { href: string; children: ReactNode }) {
  const inApp = useContext(AppMode);
  if (inApp) {
    const kept = appHref(href);
    return kept ? <a href={kept}>{children}</a> : <>{children}</>;
  }
  // Chargement complet exprès : la mesure d'audience ne suit jamais le visiteur dans son compte.
  return href.startsWith("/compte") ? <a href={href}>{children}</a> : <Link href={href}>{children}</Link>;
}
