// Logique pure : le mail prérempli de « Signaler cette réponse ». La personne le relit et l'envoie elle-même.

/** Une adresse mailto: trop longue peut être refusée ou coupée. */
export const REPORT_MAX = 1200;

/** null si le serveur ne donne pas d'adresse : l'app ouvre alors la page d'aide. */
export function reportMailUrl(address: string | null | undefined, reply: string): string | null {
  const to = address?.trim();
  if (!to || !/^[^\s@?&#]+@[^\s@?&#]+$/.test(to)) return null;
  const chars = Array.from(reply.trim()); // par caractère : ne jamais couper un emoji en deux
  const quote = chars.length > REPORT_MAX ? `${chars.slice(0, REPORT_MAX).join("")}…` : chars.join("");
  const body = `Ce qui ne va pas :\n\n\nLa réponse d'Elio (efface ce qui est privé) :\n« ${quote} »`;
  return `mailto:${to}?subject=${encodeURIComponent("Signaler une réponse d'Elio")}&body=${encodeURIComponent(body)}`;
}
