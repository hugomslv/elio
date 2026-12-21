import { route } from "@/lib/api";
import { graph } from "@/lib/notes";

/** Le graphe des notes et des personnes, pour la vue « à la Obsidian ». */
export const GET = route((ctx) => graph(ctx));
