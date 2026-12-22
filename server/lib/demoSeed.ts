// Contenu du compte de démonstration confié à l'examinateur d'Apple (règle 2.1a), et sa mise en place.
// Lancé par scripts/seed-demo.ts, seul avec node : imports relatifs avec leur extension, client Supabase reçu en paramètre.
// Prénoms inventés : jamais de vraie personne ici.

import { randomUUID } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { DEMO_FLAG, normalizeEmail, type DemoConfig } from "./demoAccess-core.ts";
import { addDays, localToMs, MIN } from "./time.ts";

const TZ = "Europe/Zurich";
/** Jours tenus avant aujourd'hui, pour la série. */
const STREAK_DAYS = 12;
const PEOPLE_BUCKET = "people";

type Row = Record<string, unknown>;
export type DemoData = Record<"people" | "notes" | "links" | "tasks" | "elio_events" | "person_memories", Row[]>;

/** Tout le contenu, daté par rapport à `today`. Pur : les identifiants relient les lignes entre elles. */
export function demoData(owner: string, today: string, now: number): DemoData {
  const at = (day: number, time: string) => localToMs(addDays(today, day), time, TZ);
  const iso = (ms: number) => new Date(ms).toISOString();
  /** Anniversaire dans `days` jours, pour quelqu'un qui aura `age` ans. */
  const birthday = (days: number, age: number) => {
    const date = addDays(today, days);
    const year = Number(date.slice(0, 4)) - age;
    // Un 29 février n'existe pas toutes les années.
    return date.endsWith("02-29") ? `${year}-02-28` : `${year}${date.slice(4)}`;
  };

  const person = (name: string, days: number, age: number, more: Row): Row & { id: string; name: string } => ({
    id: randomUUID(), owner, name, birthday: birthday(days, age), facts: [], interests: [], gift_ideas: [], relations: [], ...more,
  });
  const people = [
    person("Léa", 5, 24, {
      grp: "Famille", relation_to_me: "Sœur",
      facts: ["Végétarienne", "Habite à Lausanne", "Cherche un nouvel appartement"],
      interests: ["Escalade", "Romans policiers"], gift_ideas: ["Un cours de poterie", "Le dernier roman de sa série"],
      relations: [{ name: "Karim", type: "en couple avec" }],
    }),
    person("Karim", 40, 26, {
      grp: "Ami", relation_to_me: "Beau-frère", facts: ["Allergique aux noix", "Fait du vélo tous les dimanches"],
      interests: ["Vélo", "Cuisine"], gift_ideas: ["Un éclairage pour son vélo"], relations: [{ name: "Léa", type: "en couple avec" }],
    }),
    person("Zoé", 12, 22, {
      grp: "Études", relation_to_me: "Amie", facts: ["Présente l'exposé de biologie avec moi", "Boit son café sans sucre"],
      interests: ["Photo", "Concerts"], gift_ideas: ["Une pellicule argentique"],
    }),
    person("Théo", 75, 23, {
      grp: "Ami", relation_to_me: "Ami", facts: ["Vient d'adopter un chat, Pixel", "Joue au basket"], interests: ["Basket", "Jeux de société"],
    }),
    person("Lina", 120, 21, { grp: "Études", relation_to_me: "Collègue de groupe", facts: ["Préfère les messages aux appels"], interests: ["Dessin"] }),
  ];

  const note = (title: string, days: number, tags: string[], text: string) => {
    const when = iso(Math.min(at(days, "18:20"), now));
    return { id: randomUUID(), owner, title, text, tags, created_at: when, updated_at: when };
  };
  const notes = [
    note("Week-end à Lausanne", -1, ["sortie"], "Dormir chez [[Léa]] et [[Karim]].\n\nÀ faire :\n- marché du samedi\n- balade au bord du lac\n- demander à [[Léa]] pour l'appartement"),
    note("Exposé de biologie", -2, ["études"], "Avec [[Zoé]] et [[Lina]].\n\n1. Introduction : [[Zoé]]\n2. Expérience : moi\n3. Conclusion : [[Lina]]\n\nRelire les sources avant la répétition."),
    note("Idées cadeaux", -4, ["cadeaux"], "Pour [[Léa]] : un cours de poterie.\nPour [[Zoé]] : une pellicule argentique."),
    note("Recette du curry", -8, ["cuisine"], "Lait de coco, pois chiches, épinards, curry doux.\n\nSans noix quand [[Karim]] est là. 25 minutes en tout."),
  ];
  const idOf = new Map(people.map((p) => [p.name, p.id]));
  const links = notes.flatMap((n) =>
    [...new Set([...n.text.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1]))].map((name) => ({
      owner, from_type: "note", from_id: n.id, to_type: "person", to_id: idOf.get(name)!,
    })),
  );

  const tasks: Row[] = [];
  const events: Row[] = [];
  // Une tâche placée a son événement dans l'agenda, comme quand Elio la place lui-même.
  const task = (title: string, day: number, time: string, duration: number, done = false) => {
    const id = randomUUID();
    const eventId = randomUUID();
    const start = at(day, time);
    const slot = { start: iso(start), end: iso(start + duration * MIN) };
    tasks.push({
      id, owner, title, duration_min: duration, deadline: null, priority: 1, status: done ? "done" : "todo", school_ok: false,
      scheduled_start: slot.start, scheduled_end: slot.end, gcal_event_id: eventId, calendar_provider: "iphone",
      done_at: done ? iso(Math.min(start + duration * MIN, now)) : null,
    });
    events.push({ id: eventId, owner, task_id: id, title, starts_at: slot.start, ends_at: slot.end });
  };
  const toPlace = (title: string, duration: number, deadline: number | null) =>
    tasks.push({
      id: randomUUID(), owner, title, duration_min: duration, deadline: deadline === null ? null : addDays(today, deadline), priority: 1, status: "todo",
      school_ok: false, scheduled_start: null, scheduled_end: null, gcal_event_id: null, calendar_provider: null, done_at: null,
    });
  const meeting = (title: string, day: number, from: string, to: string) =>
    events.push({ id: randomUUID(), owner, task_id: null, title, starts_at: iso(at(day, from)), ends_at: iso(at(day, to)) });

  const habits = ["Réviser la biologie", "Ranger le bureau", "Courir 5 km", "Lire 20 pages", "Préparer le repas de demain"];
  for (let d = STREAK_DAYS; d >= 1; d--) task(habits[d % habits.length], -d, "17:30", 30, true);

  task("Arroser les plantes", 0, "07:15", 10, true);
  task("Relire l'exposé de biologie", 0, "13:30", 45);
  task("Acheter le cadeau de Léa", 0, "17:15", 40);
  task("Réserver le train pour Lausanne", 0, "20:15", 15);
  meeting("Cours de biologie", 0, "09:00", "11:00");
  meeting("Déjeuner avec Théo", 0, "12:00", "13:00");
  meeting("Dentiste", 0, "16:00", "16:45");
  task("Faire les courses", 1, "17:30", 45);
  meeting("Répétition de l'exposé avec Zoé et Lina", 1, "14:00", "15:30");
  meeting("Basket avec Théo", 2, "18:30", "20:00");
  task("Appeler l'assurance", 2, "10:00", 20);
  meeting("Exposé de biologie", 3, "10:00", "11:00");
  meeting("Anniversaire de Léa", 5, "19:00", "22:00");
  toPlace("Trier les photos de vacances", 60, null);
  toPlace("Renouveler l'abonnement de train", 20, 9);

  return {
    people,
    notes,
    links,
    tasks,
    elio_events: events,
    person_memories: [
      { owner, person_id: idOf.get("Léa")!, happened_on: addDays(today, -20), text: "Soirée raclette sans viande, elle a gagné toutes les parties de cartes." },
      { owner, person_id: idOf.get("Théo")!, happened_on: addDays(today, -9), text: "Première rencontre avec Pixel, le chat." },
    ],
  };
}

/** Retrouve un compte par son adresse (l'API admin de Supabase n'a pas de recherche). */
async function findUser(client: SupabaseClient, email: string): Promise<User | null> {
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`Supabase : ${error.message}`);
    const found = data.users.find((u) => normalizeEmail(u.email ?? "") === email);
    if (found) return found;
    if (data.users.length < perPage) return null;
  }
}

export type DemoAccount = { kind: "à créer" } | { kind: "prêt" | "jamais utilisé"; id: string };

/**
 * Le seul compte que le script a le droit de toucher : absent, déjà marqué démo, ou créé par une demande de code
 * restée sans suite (jamais confirmé ni ouvert, donc vide). Tout autre compte appartient à quelqu'un : erreur.
 */
export async function demoAccount(client: SupabaseClient, config: DemoConfig): Promise<DemoAccount> {
  const user = await findUser(client, config.email);
  if (!user) return { kind: "à créer" };
  if (user.app_metadata?.[DEMO_FLAG] === true) return { kind: "prêt", id: user.id };
  if (!user.email_confirmed_at && !user.last_sign_in_at) return { kind: "jamais utilisé", id: user.id };
  throw new Error("DEMO_ACCOUNT_EMAIL désigne un compte déjà utilisé par quelqu'un. Rien n'a été modifié : choisis une autre adresse.");
}

/** Tables vidées avant d'être remplies : ce qu'un examen précédent y a laissé disparaît, et relancer ne crée aucun doublon. */
const EMPTIED = [
  "messages", "pending_moves", "elio_events", "tasks", "links", "notes", "people", "streak_days",
  "device_calendars", "calendar_accounts", "telegram_links", "mcp_tokens",
];

const check = (what: string, res: { error: { message: string } | null }) => {
  if (res.error) throw new Error(`${what} : ${res.error.message}`);
};

/** Crée ou remet à neuf le compte de démonstration. Renvoie le nombre de lignes écrites par table. */
export async function seedDemo(client: SupabaseClient, config: DemoConfig, now = Date.now()): Promise<Record<string, number>> {
  const account = await demoAccount(client, config);
  const flags = { email_confirm: true, app_metadata: { [DEMO_FLAG]: true } };
  let owner: string;
  if (account.kind === "à créer") {
    const { data, error } = await client.auth.admin.createUser({ email: config.email, ...flags });
    if (error || !data.user) throw new Error(`création du compte : ${error?.message ?? "réponse vide"}`);
    owner = data.user.id;
  } else {
    owner = account.id;
    if (account.kind === "jamais utilisé") check("marque du compte", await client.auth.admin.updateUserById(owner, flags));
  }

  const photos = await client.from("person_photos").select("path").eq("owner", owner);
  check("person_photos", photos);
  const paths = (photos.data as { path: string }[]).map((p) => p.path);
  if (paths.length) check("photos", await client.storage.from(PEOPLE_BUCKET).remove(paths));
  for (const table of EMPTIED) check(table, await client.from(table).delete().eq("owner", owner));

  check(
    "profiles",
    await client.from("profiles").upsert(
      {
        user_id: owner, first_name: "Inès", timezone: TZ, settings: {}, onboarded_at: new Date(now).toISOString(),
        google_refresh_token: null, gmail_enabled: false, hyperplanning_url: null,
      },
      { onConflict: "user_id" },
    ),
  );
  // Sans agenda relié, Elio ne pourrait rien placer. Celui de l'iPhone ne demande aucun secret.
  check("calendar_accounts", await client.from("calendar_accounts").insert({ owner, provider: "iphone" }));

  // « AAAA-MM-JJ » en heure suisse.
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }).format(new Date(now));
  const data = demoData(owner, today, now);
  const written: Record<string, number> = {};
  // Dans l'ordre des clés étrangères : une fiche avant ses souvenirs, une tâche avant son événement.
  for (const table of ["people", "notes", "links", "tasks", "elio_events", "person_memories"] as const) {
    check(table, await client.from(table).insert(data[table]));
    written[table] = data[table].length;
  }
  return written;
}
