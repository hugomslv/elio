import { describe, expect, it } from "vitest";
import {
  filedLines,
  keepDictationRaw,
  keptRawNotice,
  filterGraphByGroup,
  frenchList,
  graphCountLabel,
  graphFilterOptions,
  graphGroups,
  groupTitlePositions,
  matchesNoteFilter,
  mentionsPerson,
  noteFilterOptions,
  noteGroup,
  noteLinks,
  nodeStats,
  nodeStatsLabel,
  NOTES_ALL,
  NOTES_PEOPLE,
  tagLabel,
} from "../lib/notesView";

const people = [
  { id: "p1", name: "Maya Rossi" },
  { id: "p2", name: "Neil" },
];
const notes = [{ id: "n1", title: "Exam maths", text: "" }];

describe("noteLinks", () => {
  it("liste les liens dans l'ordre, sans doublon, résolus quand la cible existe", () => {
    const links = noteLinks("Chez [[Neil]] avec [[Maya]], puis [[neil]] et [[Exam maths|l'exam]] et [[Inconnu]].", people, notes);
    expect(links.map((l) => l.label)).toEqual(["Neil", "Maya", "l'exam", "Inconnu"]);
    expect(links.map((l) => l.item?.type ?? null)).toEqual(["person", "person", "note", null]);
    expect(links[1].item).toEqual({ type: "person", id: "p1", label: "Maya Rossi" });
  });
  it("repère une note qui cite quelqu'un", () => {
    expect(mentionsPerson("Vu [[Maya]]", people)).toBe(true);
    expect(mentionsPerson("Vu [[Exam maths]]", people)).toBe(false);
  });
});

describe("filtres de la liste", () => {
  it("Toutes, Personnes si besoin, puis les tags avec une capitale", () => {
    expect(noteFilterOptions(true, ["idée"]).map((o) => o.label)).toEqual(["Toutes", "Personnes", "Idée"]);
    expect(noteFilterOptions(false, []).map((o) => o.value)).toEqual([NOTES_ALL]);
    expect(tagLabel("")).toBe("");
  });
  it("filtre par personne citée ou par tag", () => {
    const n = { text: "Avec [[Neil]]", tags: ["soirée"] };
    expect(matchesNoteFilter(n, NOTES_ALL, people)).toBe(true);
    expect(matchesNoteFilter(n, NOTES_PEOPLE, people)).toBe(true);
    expect(matchesNoteFilter({ text: "Rien", tags: [] }, NOTES_PEOPLE, people)).toBe(false);
    expect(matchesNoteFilter(n, "soirée", people)).toBe(true);
    expect(matchesNoteFilter(n, "cours", people)).toBe(false);
  });
});

describe("Rangé tout seul", () => {
  it("écrit une liste en français", () => {
    expect(frenchList([])).toBe("");
    expect(frenchList(["Maya"])).toBe("Maya");
    expect(frenchList(["Maya", "Neil"])).toBe("Maya et Neil");
    expect(frenchList(["Maya", "Neil", "Leyla"])).toBe("Maya, Neil et Leyla");
  });
  it("regroupe les personnes, puis chaque note, puis les tags", () => {
    const out = [
      { type: "note" as const, id: "n1", label: "Exam" },
      { type: "person" as const, id: "p1", label: "Maya" },
      { type: "person" as const, id: "p2", label: "Neil" },
    ];
    expect(filedLines(out, ["idée"]).map((l) => l.kind)).toEqual(["people", "note", "tags"]);
    expect(filedLines([], [])).toEqual([]);
  });
});

describe("groupes du graphe", () => {
  it("range une note à l'école ou dans les projets, d'après ses tags puis son titre", () => {
    expect(noteGroup({ title: "Réseaux · chapitre 4", tags: [] })).toBe("school");
    expect(noteGroup({ title: "Soirée", tags: ["Cours"] })).toBe("school");
    expect(noteGroup({ title: "Idée d'app : Elio", tags: [] })).toBe("projects");
    expect(noteGroup({ title: "Truc", tags: ["idée"] })).toBe("projects");
    expect(noteGroup({ title: "Soirée chez Neil", tags: ["soirée"] })).toBe("other");
  });

  const graph = {
    nodes: [
      { id: "p1", type: "person" as const, label: "Maya" },
      { id: "n1", type: "note" as const, label: "Exam maths" },
      { id: "n2", type: "note" as const, label: "Révisions" },
      { id: "n3", type: "note" as const, label: "Concert" },
    ],
    edges: [
      { from: "n1", to: "p1" },
      { from: "n1", to: "n2" },
      { from: "n3", to: "p1" },
    ],
  };
  const groups = graphGroups(graph.nodes, new Map([["n2", ["examen"]]]));

  it("donne un groupe à chaque nœud et des puces pour les groupes présents", () => {
    expect([...groups.values()]).toEqual(["people", "school", "school", "other"]);
    expect(graphFilterOptions(groups).map((o) => o.label)).toEqual(["Tout", "Personnes", "École"]);
  });
  it("filtre par groupe", () => {
    expect(filterGraphByGroup(graph, groups, "all")).toBe(graph);
    const school = filterGraphByGroup(graph, groups, "school");
    expect(school.nodes.map((n) => n.id)).toEqual(["n1", "n2"]);
    expect(school.edges).toEqual([{ from: "n1", to: "n2" }]);
  });
  it("place un titre au-dessus des groupes assez grands", () => {
    const pos = new Map([
      ["p1", { x: 0, y: 0 }],
      ["n1", { x: 100, y: 50 }],
      ["n2", { x: 80, y: 90 }],
      ["n3", { x: 0, y: 100 }],
    ]);
    expect(groupTitlePositions(graph.nodes, pos, groups)).toEqual([{ group: "school", x: 68, y: 20 }]);
  });
  it("compte les liens et les notes voisines", () => {
    expect(nodeStats(graph, "p1")).toEqual({ links: 2, notes: 2 });
    expect(nodeStatsLabel({ links: 2, notes: 2 })).toBe("2 liens · 2 notes");
    expect(nodeStatsLabel({ links: 1, notes: 0 })).toBe("1 lien");
    expect(nodeStatsLabel({ links: 0, notes: 0 })).toBe("Aucun lien");
    expect(graphCountLabel(graph)).toBe("3 notes · 3 liens");
  });
});

describe("dictée gardée telle quelle", () => {
  it("garde la dictée brute seulement quand Elio ne peut pas la ranger", () => {
    expect([402, 429, 500, 502, 504].map(keepDictationRaw)).toEqual([true, true, true, true, true]);
    // Hors ligne, session expirée, requête refusée : pas d'enregistrement brut, la dictée reste dans le champ.
    expect([0, 400, 401, 403, 404].map(keepDictationRaw)).toEqual([false, false, false, false, false]);
  });

  it("explique pourquoi la note n'a pas été rangée", () => {
    expect(keptRawNotice(402)).toMatch(/essai est terminé.*telle quelle/);
    expect(keptRawNotice(429)).toMatch(/Limite.*telle quelle/);
    expect(keptRawNotice(503)).toBe("Elio n'a pas pu ranger cette note. Elle est enregistrée telle quelle.");
    expect(keptRawNotice(Number.NaN)).toMatch(/telle quelle/);
  });
});

describe("noteLinks sur un texte bizarre", () => {
  it("ne plante pas et ignore les liens vides ou mal fermés", () => {
    const weird = "[[]] [[ ]] [[|alias]] [[#Section]] [[a|b|c]] [[[[Neil]]]] ]] [[Maya\n]] [[<script>]] 🙂[[🙂]]";
    const links = noteLinks(weird, people, notes);
    expect(links.map((l) => l.target)).toEqual(["a", "Neil", "<script>", "🙂"]);
    expect(links.find((l) => l.target === "Neil")?.item).toEqual({ type: "person", id: "p2", label: "Neil" });
    expect(links.find((l) => l.target === "<script>")?.item).toBeNull();
  });
});
