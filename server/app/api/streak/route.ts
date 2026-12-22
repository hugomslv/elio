import { route } from "@/lib/api";
import { loadStreak } from "@/lib/streak";

/** La série de jours tenus, les jokers et le calendrier du mois (ELIO-42). */
export const GET = route((ctx) => loadStreak(ctx));
