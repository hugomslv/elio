import { describe, expect, it } from "vitest";
import type { Person } from "@/lib/db";
import {
  agendaText,
  buildMemory,
  frontMatter,
  memoryPaths,
  nextBirthday,
  safeFileName,
  searchMemory,
  uniqueFileNames,
  wikiLink,
  type MemorySource,
} from "@/lib/memory";
import type { NoteRow } from "@/lib/notes";
import { localToMs } from "@/lib/time";

const TZ = "Europe/Zurich";
const NOW = localToMs("2026-12-21", "08:00", TZ); // lundi
const at = (date: string, time: string) => new Date(localToMs(date, time, TZ)).toISOString();

const person = (p: Partial<Person> & { id: string; name: string }): Person => ({
  birthday: null,
  grp: null,
  facts: [],
  interests: [],
  gift_ideas: [],
  relations: [],
  ...p,
});

const note = (n: Partial<NoteRow> & { id: string; text: string }): NoteRow => ({
  title: null,
  tags: [],
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  ...n,
});

function source(over: Partial<MemorySource> = {}): MemorySource {
  return {
    now: NOW,
    tz: TZ,
    firstName: "Joe",
    tasks: [
      { id: "t1", title: "Réviser l'allemand", status: "todo", duration_min: 60, deadline: "2026-12-23", priority: 2, scheduled_start: at("2026-12-21", "14:00"), scheduled_end: at("2026-12-21", "15:00") },
      { id: "t2", title: "Acheter du pain", status: "done", duration_min: 15, deadline: null, priority: 1, scheduled_start: at("2026-12-21", "07:00"), scheduled_end: at("2026-12-21", "07:15"), done_at: at("2026-12-21", "07:20") },
      { id: "t3", title: "Rendre le dossier", status: "todo", duration_min: 120, deadline: "2026-12-24", priority: 3, scheduled_start: null, scheduled_end: null },
      { id: "t4", title: "Appeler maman", status: "todo", duration_min: 15, deadline: null, priority: 1, scheduled_start: null, scheduled_end: null, remind_at: at("2026-12-21", "18:00") },
      { id: "t5", title: "Ranger la cave", status: "todo", duration_min: 60, deadline: null, priority: 1, scheduled_start: at("2026-12-19", "10:00"), scheduled_end: at("2026-12-19", "11:00") },
    ],
    events: [
      { title: "Cours de maths", kind: "school", start: localToMs("2026-12-21", "09:00", TZ), end: localToMs("2026-12-21", "10:30", TZ) },
      { title: "Repas avec Neil", kind: "fixed", start: localToMs("2026-12-22", "12:00", TZ), end: localToMs("2026-12-22", "13:30", TZ) },
      // Une tâche d'Elio vue dans Google Agenda : déjà dans tasks, jamais en double.
      { title: "Réviser l'allemand", kind: "flexible", start: localToMs("2026-12-21", "14:00", TZ), end: localToMs("2026-12-21", "15:00", TZ) },
    ],
    agendaError: null,
    people: [
      person({ id: "p1", name: "Maya Rossi", birthday: "2002-12-24", grp: "Ami", facts: ["Commence un job à la Migros"], interests: ["escalade"], gift_ideas: ["chausson d'escalade"], relations: [{ name: "Neil", type: "en couple avec" }] }),
      person({ id: "p2", name: "Neil", birthday: "03-02", relations: [{ name: "Maya Rossi", type: "en couple avec" }] }),
    ],
    notes: [
      note({ id: "n1", title: "Vacances au Tessin", text: "Vacances au Tessin\nAvec [[Maya Rossi]] en juillet, voir [[Budget]]", tags: ["voyage"], updated_at: "2026-12-10T10:00:00Z" }),
      note({ id: "n2", title: "Budget", text: "" }),
    ],
    links: [
      { from_type: "note", from_id: "n1", to_type: "person", to_id: "p1" },
      { from_type: "note", from_id: "n1", to_type: "note", to_id: "n2" },
    ],
    parcels: [
      {
        id: "c1", dedupe_key: "t:99", merchant: "Galaxus", carrier: "poste_ch", tracking_number: "99.00.123456.12345678", order_ref: "A-1",
        description: "Casque", expected_date: "2026-12-21", status: "out_for_delivery", notified_eve_at: null, notified_day_at: null,
        received_at: null, created_at: "2026-12-18T10:00:00Z", updated_at: "2026-12-20T10:00:00Z",
      },
    ],
    mails: [
      { id: "m1", from_addr: "Léa Muller <lea@example.ch>", subject: "Soirée samedi", summary: "Léa t'invite samedi à 19 h.", category: "perso", received_at: "2026-12-20T18:00:00Z", important: true },
      { id: "m2", from_addr: "news@shop.ch", subject: "Promo", summary: "Soldes d'hiver.", category: "promo", received_at: "2026-12-19T09:00:00Z", important: false },
    ],
    ...over,
  };
}

const byPath = (files: { path: string; content: string }[]) => new Map(files.map((f) => [f.path, f.content]));

describe("noms de fichiers", () => {
  it("retire les caractères interdits et garde les accents", () => {
    expect(safeFileName("Léa / Müller: «projet» #1 [draft]?")).toBe("Léa Müller «projet» 1 draft");
    expect(safeFileName("  ..caché.. ")).toBe("caché");
    expect(safeFileName("a\nb\tc")).toBe("a b c");
  });
  it("ne renvoie jamais un nom vide ou réservé, et coupe à 80 caractères", () => {
    expect(safeFileName("???")).toBe("Sans titre");
    expect(safeFileName("CON")).toBe("CON-");
    expect([...safeFileName("é".repeat(120))]).toHaveLength(80);
  });
  it("dédoublonne sans tenir compte de la casse ni des accents", () => {
    const names = uniqueFileNames([
      { id: "a", name: "Léa" },
      { id: "b", name: "lea" },
      { id: "c", name: "Léa" },
    ]);
    expect([...names.values()]).toEqual(["Léa", "lea (2)", "Léa (3)"]);
  });
  it("écrit des liens avec le chemin complet", () => {
    expect(wikiLink("Personnes/Maya.md", "Maya")).toBe("[[Personnes/Maya|Maya]]");
    expect(wikiLink("Rappels")).toBe("[[Rappels]]");
    expect(wikiLink("Notes/A.md", "a|b]")).toBe("[[Notes/A|a b]]");
  });
});

describe("frontMatter", () => {
  it("échappe tout ce qui vient de l'utilisateur", () => {
    const fm = frontMatter({ titre: 'Note: "x"\n# y', tags: ["a", "b:c"], nombre: 2, vide: null, absent: undefined });
    expect(fm).toBe('---\ntitre: "Note: \\"x\\"\\n# y"\ntags: ["a", "b:c"]\nnombre: 2\nvide: null\n---\n');
  });
});

describe("nextBirthday", () => {
  it("cette année ou l'an prochain, avec l'âge si l'année est connue", () => {
    expect(nextBirthday("2002-12-24", "2026-12-21")).toEqual({ date: "2026-12-24", age: 24 });
    expect(nextBirthday("03-02", "2026-12-21")).toEqual({ date: "2027-03-02", age: null });
    expect(nextBirthday("12-21", "2026-12-21")).toEqual({ date: "2026-12-21", age: null });
  });
  it("29 février fêté le 28 hors année bissextile ; date invalide ignorée", () => {
    expect(nextBirthday("2004-02-29", "2026-12-21")).toEqual({ date: "2027-02-28", age: 23 });
    expect(nextBirthday("2004-02-29", "2027-12-21")).toEqual({ date: "2028-02-29", age: 24 });
    expect(nextBirthday("bientôt", "2026-12-21")).toBeNull();
    expect(nextBirthday("13-40", "2026-12-21")).toBeNull();
  });
});

describe("buildMemory", () => {
  const files = buildMemory(source());
  const f = byPath(files);

  it("produit les fichiers attendus, triés", () => {
    expect([...f.keys()]).toEqual([
      "Agenda/2026-12-19.md",
      "Agenda/2026-12-21.md",
      "Agenda/2026-12-22.md",
      "Agenda/2026-12-23.md",
      "Agenda/2026-12-24.md",
      "Aujourd'hui.md",
      "Colis.md",
      "Courrier.md",
      "Index.md",
      "Notes/Budget.md",
      "Notes/Vacances au Tessin.md",
      "Personnes/Maya Rossi.md",
      "Personnes/Neil.md",
      "Rappels.md",
    ]);
    for (const file of files) expect(file.content.startsWith("---\n")).toBe(true);
  });

  it("Aujourd'hui : to-do, rendez-vous, retard, à planifier, rappels, colis, courrier", () => {
    const today = f.get("Aujourd'hui.md")!;
    expect(today).toContain('type: "aujourdhui"\ndate: "2026-12-21"');
    expect(today).toContain("# Aujourd'hui, lundi 21 décembre 2026");
    expect(today).toContain("- [x] 07:00–07:15 Acheter du pain");
    expect(today).toContain("- [ ] 14:00–15:00 Réviser l'allemand (échéance 23.12, important)");
    expect(today).toContain("- 09:00–10:30 Cours de maths (cours)");
    expect(today).toContain("## En retard\n\n- [ ] 10:00–11:00 Ranger la cave");
    expect(today).toContain("## À planifier\n\n- [ ] Rendre le dossier (échéance 24.12, urgent)\n- [ ] Appeler maman");
    expect(today).toContain("- 21.12 18:00 · rappel : Appeler maman");
    expect(today).toContain("- 24.12 · anniversaire de [[Personnes/Maya Rossi|Maya Rossi]] (24 ans), dans 3 jours");
    expect(today).toContain("## Colis du jour\n\n- Galaxus (La Poste) — en cours de livraison");
    expect(today).toContain("- 20.12 · Léa Muller — « Soirée samedi » : Léa t'invite samedi à 19 h.");
    expect(today).not.toContain("Promo");
    expect(today).toContain("[[Agenda/2026-12-21|agenda du jour]]");
    // La tâche vue aussi dans Google Agenda n'apparaît qu'une fois.
    expect(today.match(/Réviser l'allemand/g)).toHaveLength(1);
  });

  it("Agenda : un fichier par jour qui a quelque chose", () => {
    expect(f.get("Agenda/2026-12-22.md")).toContain("# Mardi 22 décembre 2026\n\n## Rendez-vous et cours\n\n- 12:00–13:30 Repas avec Neil");
    expect(f.get("Agenda/2026-12-23.md")).toContain("## Échéances\n\n- [ ] 14:00–15:00 Réviser l'allemand");
    const d24 = f.get("Agenda/2026-12-24.md")!;
    expect(d24).toContain("## Échéances\n\n- [ ] Rendre le dossier");
    expect(d24).toContain("## Anniversaires\n\n- [[Personnes/Maya Rossi|Maya Rossi]] (24 ans)");
    expect(f.get("Agenda/2026-12-21.md")).toContain("## Colis attendus\n\n- Galaxus (La Poste) — en cours de livraison");
  });

  it("aujourd'hui a toujours son fichier d'agenda, même vide", () => {
    const empty = byPath(buildMemory(source({ tasks: [], events: [], people: [], parcels: [] })));
    expect(empty.get("Agenda/2026-12-21.md")).toContain("Rien de prévu.");
    expect(empty.get("Aujourd'hui.md")).toContain("## To-do\n\nRien de prévu aujourd'hui.");
  });

  it("Personnes : infos, relations en liens, notes qui en parlent", () => {
    const maya = f.get("Personnes/Maya Rossi.md")!;
    expect(maya).toContain('type: "personne"\nnom: "Maya Rossi"\ngroupe: "Ami"\nanniversaire: "2002-12-24"\nprochain_anniversaire: "2026-12-24"\ntags: ["personne", "ami"]');
    expect(maya).toContain("Groupe : Ami · Anniversaire : 24.12 (24 ans le 24.12.2026)");
    expect(maya).toContain("## À savoir\n\n- Commence un job à la Migros");
    expect(maya).toContain("## Idées cadeaux\n\n- chausson d'escalade");
    expect(maya).toContain("## Relations\n\n- en couple avec [[Personnes/Neil|Neil]]");
    expect(maya).toContain("## Notes qui en parlent\n\n- [[Notes/Vacances au Tessin|Vacances au Tessin]]");
    expect(f.get("Personnes/Neil.md")).toContain("- en couple avec [[Personnes/Maya Rossi|Maya Rossi]]");
  });

  it("Personnes : ce que la personne est pour moi (ELIO-49)", () => {
    const files = byPath(buildMemory(source({ people: [person({ id: "p9", name: "Léa", grp: "Gym", relation_to_me: "Amie" })] })));
    const lea = files.get("Personnes/Léa.md")!;
    expect(lea).toContain('nom: "Léa"\npour_moi: "Amie"\ngroupe: "Gym"');
    expect(lea).toContain("Pour moi : Amie · Groupe : Gym");
  });

  it("Notes : texte tel quel, liens et rétroliens", () => {
    const trip = f.get("Notes/Vacances au Tessin.md")!;
    expect(trip).toContain('titre: "Vacances au Tessin"\ntags: ["voyage"]');
    expect(trip).toContain("Avec [[Maya Rossi]] en juillet, voir [[Budget]]");
    expect(trip).toContain("## Liens\n\n- [[Personnes/Maya Rossi|Maya Rossi]]\n- [[Notes/Budget|Budget]]");
    const budget = f.get("Notes/Budget.md")!;
    expect(budget).toContain("_Note vide, créée par un lien._");
    expect(budget).toContain("## Rétroliens\n\n- [[Notes/Vacances au Tessin|Vacances au Tessin]]");
  });

  it("Rappels, Colis et Courrier", () => {
    const reminders = f.get("Rappels.md")!;
    expect(reminders).toContain("- 24.12 · échéance : Rendre le dossier");
    expect(reminders).toContain("## Tous les anniversaires\n\n- 24.12 · [[Personnes/Maya Rossi|Maya Rossi]] (24 ans)\n- 02.03 · [[Personnes/Neil|Neil]]");
    const parcels = f.get("Colis.md")!;
    expect(parcels).toContain("nombre: 1");
    expect(parcels).toContain("## Galaxus (La Poste)\n\n- Statut : en cours de livraison\n- Livraison prévue : lundi 21 décembre 2026 ([[Agenda/2026-12-21|21.12]])");
    expect(parcels).toContain("- Transporteur : La Poste");
    expect(parcels).toMatch(/- Suivi : \[99\.00\.123456\.12345678\]\(https:\/\//);
    const mail = f.get("Courrier.md")!;
    expect(mail).toContain("## Importants\n\n- 20.12 · Léa Muller — « Soirée samedi » : Léa t'invite samedi à 19 h.");
    expect(mail).toContain("## Autres\n\n- 19.12 · news — « Promo » : Soldes d'hiver.");
    expect(mail).not.toContain("lea@example.ch");
  });

  it("Index : prénom, fichiers et compte", () => {
    const index = f.get("Index.md")!;
    expect(index).toContain("Mémoire d'Elio de Joe, générée le 21.12.2026 à 08:00 (Europe/Zurich).");
    expect(index).toContain("- Personnes/ : une fiche par personne (2)");
    expect(index).toContain("- Agenda/ : un fichier par jour (5), du 14.12 au 20.01");
  });

  it("deux notes au même titre ont deux fichiers et des liens justes", () => {
    const twins = buildMemory(
      source({
        notes: [note({ id: "a", title: "Idées", text: "Idées 1" }), note({ id: "b", title: "idées", text: "Idées 2" })],
        links: [{ from_type: "note", from_id: "b", to_type: "note", to_id: "a" }],
      }),
    );
    const paths = byPath(twins);
    expect(paths.has("Notes/Idées.md") && paths.has("Notes/idées (2).md")).toBe(true);
    expect(paths.get("Notes/idées (2).md")).toContain("[[Notes/Idées|Idées]]");
  });

  it("signale un agenda incomplet", () => {
    const today = byPath(buildMemory(source({ agendaError: "Attention : Google Agenda n'a pas répondu, l'agenda est incomplet." }))).get("Aujourd'hui.md");
    expect(today).toContain("> Attention : Google Agenda n'a pas répondu");
  });
});

describe("agendaText", () => {
  it("assemble les jours de la période", () => {
    const out = agendaText(source(), "2026-12-22", "2026-12-24");
    expect(out).toContain("## Mardi 22 décembre 2026\n\n### Rendez-vous et cours\n\n- 12:00–13:30 Repas avec Neil");
    expect(out).toContain("## Jeudi 24 décembre 2026");
    expect(out).not.toContain("---");
  });
  it("dit quand il n'y a rien", () => {
    expect(agendaText(source(), "2027-01-10", "2027-01-12")).toBe("Rien de prévu du 10.01 au 12.01.");
  });
});

describe("searchMemory", () => {
  const src = source();
  const paths = memoryPaths(src.people, src.notes);
  it("trouve notes, fiches et tâches sans accents ni casse, tous les mots requis", () => {
    expect(searchMemory("ESCALADE", src, paths).map((h) => [h.type, h.titre, h.chemin])).toEqual([["personne", "Maya Rossi", "Personnes/Maya Rossi.md"]]);
    expect(searchMemory("maya juillet", src, paths)[0]).toMatchObject({ type: "note", chemin: "Notes/Vacances au Tessin.md", extrait: "Avec [[Maya Rossi]] en juillet, voir [[Budget]]" });
    expect(searchMemory("reviser allemand", src, paths)[0]).toMatchObject({ type: "tâche", chemin: "Agenda/2026-12-21.md", extrait: "à faire, prévue le 21.12 à 14:00, échéance 23.12" });
    expect(searchMemory("tessin hiver", src, paths)).toEqual([]);
    expect(searchMemory("a", src, paths)).toEqual([]);
  });
  it("met en premier ce dont le titre contient les mots", () => {
    const hits = searchMemory("maya", src, paths);
    expect(hits[0].titre).toBe("Maya Rossi");
    expect(hits.map((h) => h.type)).toContain("note");
  });
});
