import { describe, expect, it } from "vitest";
import type { AgendaDay } from "@/lib/agenda";
import type { Graph } from "@/lib/links";
import { layoutGraph, MAX_GRAPH_NODES, nodeRadius, trimGraph } from "@/lib/tableau-graph";
import { parseInline, parseMarkdown, plainExcerpt, tableauResolver, type WikiResolver } from "@/lib/tableau-markdown";
import { birthdayLabel, dayLabel, weekColumns, weekFromParam, weekRange, weekStart } from "@/lib/tableau-dates";

describe("semaine", () => {
  it("trouve le lundi, y compris à cheval sur deux mois ou deux années", () => {
    expect(weekStart("2026-12-23")).toBe("2026-12-21"); // mercredi
    expect(weekStart("2026-12-21")).toBe("2026-12-21"); // lundi
    expect(weekStart("2026-12-27")).toBe("2026-12-21"); // dimanche
    expect(weekStart("2027-01-01")).toBe("2026-12-28");
  });

  it("écrit les jours et la plage de la semaine en français", () => {
    expect(dayLabel("2026-12-23")).toBe("Mer 23");
    expect(dayLabel("2026-12-27", true)).toBe("Dimanche 27 déc.");
    expect(weekRange("2026-12-21")).toBe("21 – 27 déc.");
    expect(weekRange("2026-12-28")).toBe("28 déc. – 3 janv.");
  });

  it("annonce le prochain anniversaire, avec l'âge quand l'année est connue", () => {
    expect(birthdayLabel("2004-03-14", "2026-12-23")).toBe("14 mars · 23 ans dans 81 jours");
    expect(birthdayLabel("12-23", "2026-12-23")).toBe("23 déc. · aujourd'hui");
    expect(birthdayLabel("12-24", "2026-12-23")).toBe("24 déc. · demain");
    expect(birthdayLabel(null, "2026-12-23")).toBeNull();
    expect(birthdayLabel("bientôt", "2026-12-23")).toBeNull();
  });

  it("lit ?semaine= et retombe sur la semaine du jour si la date est absente ou invalide", () => {
    expect(weekFromParam("2027-01-06", "2026-12-23")).toBe("2027-01-04");
    expect(weekFromParam(undefined, "2026-12-23")).toBe("2026-12-21");
    expect(weekFromParam("2026-02-31", "2026-12-23")).toBe("2026-12-21");
    expect(weekFromParam(["2027-01-06"], "2026-12-23")).toBe("2026-12-21");
    expect(weekFromParam("demain", "2026-12-23")).toBe("2026-12-21");
  });

  it("mêle rendez-vous, cours et tâches par heure et compte les tâches faites", () => {
    const days: AgendaDay[] = [
      {
        date: "2026-12-23",
        events: [
          { title: "Gym", time: "18:00", end: "20:00", kind: "fixed" },
          { title: "Réseaux", time: "08:15", end: "10:00", kind: "school" },
        ],
        tasks: [
          { id: "t1", title: "Dossier", time: "13:30", durationMin: 120, done: true, movedByElio: false, from: null },
          { id: "t2", title: "Révisions", time: "18:00", durationMin: 60, done: false, movedByElio: true, from: "17:00" },
        ],
      },
      { date: "2026-12-24", events: [], tasks: [] },
    ];
    const [mer, jeu] = weekColumns(days, "2026-12-23");
    expect(mer).toMatchObject({ date: "2026-12-23", label: "Mer 23", isToday: true, tasks: 2, done: 1 });
    expect(mer.items.map((i) => [i.time, i.title, i.tone, i.done])).toEqual([
      ["08:15", "Réseaux", "school", false],
      ["13:30", "Dossier", "task", true],
      ["18:00", "Gym", "event", false],
      ["18:00", "Révisions", "task", false],
    ]);
    expect(mer.items[1].key).toBe("t1");
    expect(jeu).toMatchObject({ isToday: false, items: [], tasks: 0, done: 0 });
  });
});

describe("rendu des notes", () => {
  const resolve: WikiResolver = (t) => (t === "Tom" ? "/tableau/personnes/p1" : null);

  it("rend les [[liens]] cliquables, avec alias et section, et signale les cibles absentes", () => {
    expect(parseInline("Avec [[Tom|mon pote]] et [[Tom#Cadeaux]], voir [[Inconnu]].", resolve)).toEqual([
      { type: "text", text: "Avec " },
      { type: "wiki", label: "mon pote", href: "/tableau/personnes/p1" },
      { type: "text", text: " et " },
      { type: "wiki", label: "Tom#Cadeaux", href: "/tableau/personnes/p1" },
      { type: "text", text: ", voir " },
      { type: "wiki", label: "Inconnu", href: null },
      { type: "text", text: "." },
    ]);
  });

  it("gère gras, italique, code et adresses, sans prendre les mots_avec_soulignés", () => {
    expect(parseInline("**gras [[Tom]]** *it* `x*y` nom_de_fichier https://elio.ch/a, fin", resolve)).toEqual([
      { type: "strong", children: [{ type: "text", text: "gras " }, { type: "wiki", label: "Tom", href: "/tableau/personnes/p1" }] },
      { type: "text", text: " " },
      { type: "em", children: [{ type: "text", text: "it" }] },
      { type: "text", text: " " },
      { type: "code", text: "x*y" },
      { type: "text", text: " nom_de_fichier " },
      { type: "url", label: "https://elio.ch/a", href: "https://elio.ch/a" },
      { type: "text", text: ", fin" },
    ]);
  });

  it("n'accepte que des liens http(s) dans [texte](adresse)", () => {
    expect(parseInline("[site](https://elio.ch) [piège](javascript:alert(1))", resolve)).toEqual([
      { type: "url", label: "site", href: "https://elio.ch" },
      { type: "text", text: " [piège](javascript:alert(1))" },
    ]);
  });

  it("découpe titres, paragraphes, listes, cases à cocher, citations et code", () => {
    const blocks = parseMarkdown(
      "# Examen\nLigne 1\nLigne 2\n\n- [x] fait\n- [ ] à faire\n- simple\n1. un\n2. deux\n> cité\n```\n**brut**\n```\n#### petit",
      resolve,
    );
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph", "list", "list", "quote", "code", "heading"]);
    expect(blocks[1]).toEqual({ type: "paragraph", lines: [[{ type: "text", text: "Ligne 1" }], [{ type: "text", text: "Ligne 2" }]] });
    expect(blocks[2]).toMatchObject({ ordered: false, items: [{ checked: true }, { checked: false }, { checked: null }] });
    expect(blocks[3]).toMatchObject({ ordered: true, items: [{ inline: [{ text: "un" }] }, { inline: [{ text: "deux" }] }] });
    expect(blocks[5]).toEqual({ type: "code", text: "**brut**" });
    expect(blocks[6]).toMatchObject({ type: "heading", level: 3 });
  });

  it("donne un aperçu en texte simple pour les listes", () => {
    expect(plainExcerpt("# Concert\nAvec [[Neil]] et [[Maya Rossi|Maya]], **vite** !\n- [x] billets\n> [site](https://paleo.ch)")).toBe(
      "Concert Avec Neil et Maya, vite ! billets site",
    );
    expect(plainExcerpt("a".repeat(200), 10)).toBe(`${"a".repeat(9)}…`);
  });

  it("résout les cibles comme les liens enregistrés : personne d'abord, puis note", () => {
    const r = tableauResolver([{ id: "p1", name: "Élodie Martin" }], [{ id: "n1", title: "Idées cadeaux" }]);
    expect(r("elodie")).toBe("/tableau/personnes/p1");
    expect(r("idées CADEAUX")).toBe("/tableau/notes/n1");
    expect(r("Personne")).toBeNull();
  });
});

describe("graphe", () => {
  const graph: Graph = {
    nodes: [
      { id: "a", type: "person", label: "Maya", weight: 2 },
      { id: "b", type: "note", label: "Concert", weight: 1 },
      { id: "c", type: "note", label: "Exam", weight: 1 },
      { id: "d", type: "note", label: "Seule", weight: 0 },
    ],
    edges: [
      { from: "b", to: "a", kind: "link" },
      { from: "c", to: "a", kind: "link" },
    ],
  };

  it("place chaque nœud dans le cadre, sans superposition, et toujours au même endroit", () => {
    const layout = layoutGraph(graph, { width: 600, height: 400 });
    expect(layout).toEqual(layoutGraph(graph, { width: 600, height: 400 }));
    for (const n of layout.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x).toBeLessThanOrEqual(600);
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.y).toBeLessThanOrEqual(400);
    }
    const [a, b] = layout.nodes;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
  });

  it("rapproche les nœuds reliés et accroche les arêtes à leurs extrémités", () => {
    const layout = layoutGraph(graph, { width: 600, height: 400 });
    const at = Object.fromEntries(layout.nodes.map((n) => [n.id, n]));
    const dist = (p: string, q: string) => Math.hypot(at[p].x - at[q].x, at[p].y - at[q].y);
    expect(dist("a", "b")).toBeLessThan(dist("d", "b"));
    expect(layout.edges[0]).toMatchObject({ from: "b", to: "a", x1: at.b.x, y1: at.b.y, x2: at.a.x, y2: at.a.y });
  });

  it("gère le graphe vide et le nœud seul", () => {
    expect(layoutGraph({ nodes: [], edges: [] })).toMatchObject({ nodes: [], edges: [] });
    const [only] = layoutGraph({ nodes: [graph.nodes[3]], edges: [] }, { width: 600, height: 400 }).nodes;
    expect(only).toMatchObject({ x: 300, y: 200 });
  });

  it("garde les nœuds les plus reliés quand il y en a trop", () => {
    const many: Graph = {
      nodes: Array.from({ length: MAX_GRAPH_NODES + 5 }, (_, i) => ({ id: `n${i}`, type: "note" as const, label: `${i}`, weight: i === 0 ? 0 : 1 })),
      edges: [{ from: "n0", to: "n1", kind: "link" }],
    };
    const trimmed = trimGraph(many);
    expect(trimmed.nodes).toHaveLength(MAX_GRAPH_NODES);
    expect(trimmed.nodes.some((n) => n.id === "n0")).toBe(false);
    expect(trimmed.edges).toEqual([]);
    expect(nodeRadius(50)).toBe(nodeRadius(10));
  });
});
