// Réglages > Brief du matin (ELIO-55) : ce qu'Elio peut ajouter au brief avec la ville et le trajet saisis.

import type { BriefPlace } from "./types";

/** Phrase sous la carte : ce qui manque, ou ce que le brief contiendra. */
export function briefHint(b: BriefPlace | null): string {
  if (!b) return "La météo de ta ville et ton train, chaque matin dans ton brief.";
  if (b.homePlace && !b.located) return `Je n'ai pas encore pu situer ${b.homePlace} : la météo viendra dès que c'est fait.`;
  if (!!b.commuteFrom !== !!b.commuteTo) return "Indique les deux gares pour que je te donne ton train.";
  const parts = [b.homePlace ? "la météo" : "", b.commuteFrom ? "le train à prendre avant ton premier rendez-vous sur place" : ""].filter(Boolean);
  return parts.length ? `Chaque matin : ${parts.join(" et ")}.` : "La météo de ta ville et ton train, chaque matin dans ton brief.";
}
