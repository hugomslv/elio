// Photos, souvenirs et liens des fiches personnes (ELIO-27), côté base et Storage.
// Toute requête filtre sur owner ; chaque fonction vérifie d'abord que la fiche est à l'utilisateur
// et renvoie null sinon (la route répond alors 404). La logique pure est dans peopleMedia-core.ts.

import { randomUUID } from "node:crypto";
import { HttpError } from "./api";
import { db, unwrap } from "./db";
import { fetchPreview, type Fetcher } from "./linkPreview";
import {
  cleanUrl,
  isJpeg,
  listTree,
  MAX_PHOTOS_PER_PERSON,
  pathBelongsTo,
  PEOPLE_BUCKET,
  photoMetaOk,
  photoPath,
  READ_URL_TTL_S,
  REMOVE_BATCH,
  type LinkInput,
  type LinkKind,
  type MemoryInput,
  type PersonDetails,
  type PhotoInput,
} from "./peopleMedia-core";
import type { Ctx } from "./orchestrator";
import { MISSING_COLUMN } from "./relation";

type PhotoRow = {
  id: string;
  person_id: string;
  memory_id: string | null;
  kind: "avatar" | "gallery";
  path: string;
  status: "pending" | "ready";
  created_at: string;
};
type MemoryRow = { id: string; person_id: string; happened_on: string | null; text: string; created_at: string };
type LinkRow = {
  id: string;
  url: string;
  kind: LinkKind;
  title: string | null;
  image_url: string | null;
  site_name: string | null;
  note: string | null;
  created_at: string;
};

export type PhotoView = { id: string; kind: PhotoRow["kind"]; memoryId: string | null; url: string; createdAt: string };
export type MemoryView = { id: string; date: string | null; text: string; createdAt: string; photos: PhotoView[] };
export type LinkView = {
  id: string;
  url: string;
  kind: LinkKind;
  title: string | null;
  image: string | null;
  siteName: string | null;
  note: string | null;
  createdAt: string;
};
export type PhotosView = { avatar: PhotoView | null; gallery: PhotoView[] };
export type UploadTicket = { photoId: string; path: string; token: string; signedUrl: string };

/** Une photo restée « pending » plus longtemps que l'URL d'envoi (2 h) ne sera jamais confirmée. */
const PENDING_TTL_MS = 2 * 60 * 60 * 1000;

const bucket = () => db().storage.from(PEOPLE_BUCKET);

/** La fiche, si elle est à l'utilisateur. */
export async function ownedPerson(ctx: Ctx, personId: string): Promise<{ id: string; name: string } | null> {
  return unwrap(await db().from("people").select("id, name").eq("id", personId).eq("owner", ctx.userId).maybeSingle());
}

/** URL signées de courte durée ; les objets introuvables sont simplement omis. */
async function signed(rows: PhotoRow[]): Promise<PhotoView[]> {
  if (!rows.length) return [];
  const { data, error } = await bucket().createSignedUrls(
    rows.map((r) => r.path),
    READ_URL_TTL_S,
  );
  if (error) throw new Error(error.message);
  const byPath = new Map((data ?? []).filter((d) => d.signedUrl && !d.error).map((d) => [d.path, d.signedUrl]));
  return rows.flatMap((r) => {
    const url = byPath.get(r.path);
    return url ? [{ id: r.id, kind: r.kind, memoryId: r.memory_id, url, createdAt: r.created_at }] : [];
  });
}

async function readyPhotos(ctx: Ctx, personId: string): Promise<PhotoRow[]> {
  return unwrap(
    await db()
      .from("person_photos")
      .select("*")
      .eq("owner", ctx.userId)
      .eq("person_id", personId)
      .eq("status", "ready")
      .order("created_at", { ascending: false }),
  );
}

/** Lit l'objet (5 Mo au plus, déjà vérifié) et contrôle sa signature JPEG. */
async function objectIsJpeg(path: string): Promise<boolean> {
  const { data, error } = await bucket().download(path);
  if (error || !data) return false;
  return isJpeg(new Uint8Array(await data.slice(0, 3).arrayBuffer()));
}

/** Supprime les objets Storage puis les lignes (seulement des chemins qui appartiennent à ce compte et cette fiche). */
async function removePhotos(ctx: Ctx, personId: string, rows: PhotoRow[]): Promise<void> {
  if (!rows.length) return;
  const paths = rows.map((r) => r.path).filter((p) => pathBelongsTo(p, ctx.userId, personId));
  if (paths.length) {
    const { error } = await bucket().remove(paths);
    if (error) throw new Error(error.message);
  }
  unwrap(
    await db()
      .from("person_photos")
      .delete()
      .eq("owner", ctx.userId)
      .eq("person_id", personId)
      .in(
        "id",
        rows.map((r) => r.id),
      )
      .select("id"),
  );
}

// ---------- Fiche ----------

/**
 * Supprime la fiche. Les fichiers d'abord (tout le dossier <owner>/<person>, envois jamais confirmés compris) : si le
 * Storage échoue, la fiche reste et on peut réessayer. Souvenirs, photos et liens d'inspi partent avec elle (cascade).
 * Les notes gardent leur texte, sans lien. false si la fiche n'est pas à l'utilisateur.
 */
export async function deletePerson(ctx: Ctx, personId: string): Promise<boolean> {
  if (!(await ownedPerson(ctx, personId))) return false;
  const files = await listTree(`${ctx.userId}/${personId}`, async (path, offset) => {
    const { data, error } = await bucket().list(path, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(error.message);
    return data ?? [];
  });
  for (let i = 0; i < files.length; i += REMOVE_BATCH) {
    const { error } = await bucket().remove(files.slice(i, i + REMOVE_BATCH));
    if (error) throw new Error(error.message);
  }
  unwrap(await db().from("links").delete().eq("owner", ctx.userId).eq("from_type", "person").eq("from_id", personId).select("id"));
  unwrap(await db().from("links").delete().eq("owner", ctx.userId).eq("to_type", "person").eq("to_id", personId).select("id"));
  unwrap(await db().from("people").delete().eq("owner", ctx.userId).eq("id", personId).select("id"));
  return true;
}

// ---------- Souvenirs ----------

const memoryView = (m: MemoryRow, photos: PhotoView[]): MemoryView => ({
  id: m.id,
  date: m.happened_on,
  text: m.text,
  createdAt: m.created_at,
  photos: photos.filter((p) => p.memoryId === m.id),
});

/** Souvenirs du plus récent au plus ancien, chacun avec ses photos. */
export async function listMemories(ctx: Ctx, personId: string): Promise<MemoryView[] | null> {
  if (!(await ownedPerson(ctx, personId))) return null;
  const [memories, photos] = await Promise.all([
    db()
      .from("person_memories")
      .select("*")
      .eq("owner", ctx.userId)
      .eq("person_id", personId)
      .order("created_at", { ascending: false })
      .then(unwrap<MemoryRow[]>),
    readyPhotos(ctx, personId),
  ]);
  const views = await signed(photos.filter((p) => p.memory_id));
  const day = (m: MemoryRow) => m.happened_on ?? m.created_at.slice(0, 10);
  return [...memories].sort((a, b) => day(b).localeCompare(day(a))).map((m) => memoryView(m, views));
}

export async function addMemory(ctx: Ctx, personId: string, input: MemoryInput): Promise<MemoryView | null> {
  if (!(await ownedPerson(ctx, personId))) return null;
  const row = unwrap<MemoryRow>(
    await db()
      .from("person_memories")
      .insert({ owner: ctx.userId, person_id: personId, happened_on: input.date ?? null, text: input.text })
      .select()
      .single(),
  );
  return memoryView(row, []);
}

/** Supprime un souvenir et ses photos (objets Storage compris) ; false s'il n'existe pas. */
export async function deleteMemory(ctx: Ctx, personId: string, memoryId: string): Promise<boolean> {
  const photos = unwrap<PhotoRow[]>(
    await db().from("person_photos").select("*").eq("owner", ctx.userId).eq("person_id", personId).eq("memory_id", memoryId),
  );
  const deleted = unwrap<{ id: string }[]>(
    await db().from("person_memories").delete().eq("id", memoryId).eq("owner", ctx.userId).eq("person_id", personId).select("id"),
  );
  if (!deleted.length) return false;
  await removePhotos(ctx, personId, photos);
  return true;
}

// ---------- Liens / inspi ----------

const linkView = (l: LinkRow): LinkView => ({
  id: l.id,
  url: l.url,
  kind: l.kind,
  title: l.title,
  image: l.image_url,
  siteName: l.site_name,
  note: l.note,
  createdAt: l.created_at,
});

export async function listLinks(ctx: Ctx, personId: string): Promise<LinkView[] | null> {
  if (!(await ownedPerson(ctx, personId))) return null;
  const rows = unwrap<LinkRow[]>(
    await db()
      .from("person_links")
      .select("*")
      .eq("owner", ctx.userId)
      .eq("person_id", personId)
      .order("created_at", { ascending: false }),
  );
  return rows.map(linkView);
}

export class BadLink extends Error {}

/**
 * Ajoute un lien et son aperçu. Le même lien ajouté deux fois met à jour l'aperçu (et la note si elle est donnée).
 * null si la fiche n'est pas à l'utilisateur ; BadLink si ce n'est pas une adresse web.
 */
export async function addLink(ctx: Ctx, personId: string, input: LinkInput, fetcher?: Fetcher): Promise<LinkView | null> {
  const url = cleanUrl(input.url);
  if (!url) throw new BadLink("Ce lien n'est pas une adresse web.");
  if (!(await ownedPerson(ctx, personId))) return null;
  const preview = await fetchPreview(url, fetcher);
  const row = {
    owner: ctx.userId,
    person_id: personId,
    url,
    kind: preview.kind,
    title: preview.title,
    image_url: preview.image,
    site_name: preview.siteName,
    ...(input.note !== undefined ? { note: input.note || null } : {}),
  };
  const saved = unwrap<LinkRow[]>(await db().from("person_links").upsert(row, { onConflict: "owner,person_id,url" }).select());
  return linkView(saved[0]);
}

export async function deleteLink(ctx: Ctx, personId: string, linkId: string): Promise<boolean> {
  const deleted = unwrap<{ id: string }[]>(
    await db().from("person_links").delete().eq("id", linkId).eq("owner", ctx.userId).eq("person_id", personId).select("id"),
  );
  return deleted.length > 0;
}

// ---------- Photos ----------

export async function listPhotos(ctx: Ctx, personId: string): Promise<PhotosView | null> {
  if (!(await ownedPerson(ctx, personId))) return null;
  const views = await signed(await readyPhotos(ctx, personId));
  return { avatar: views.find((v) => v.kind === "avatar") ?? null, gallery: views.filter((v) => v.kind === "gallery") };
}

export class PhotoRefused extends Error {}

/**
 * Prépare l'envoi d'une photo : ligne « pending » et URL d'envoi signée (valable 2 h) vers
 * <owner>/<person>/<uuid>.jpg. L'app envoie le JPEG puis appelle confirmPhoto.
 */
export async function startPhotoUpload(ctx: Ctx, personId: string, input: PhotoInput): Promise<UploadTicket | null> {
  if (!(await ownedPerson(ctx, personId))) return null;
  if (input.memoryId) {
    const memory = unwrap(
      await db()
        .from("person_memories")
        .select("id")
        .eq("id", input.memoryId)
        .eq("owner", ctx.userId)
        .eq("person_id", personId)
        .maybeSingle(),
    );
    if (!memory) throw new PhotoRefused("Ce souvenir n'existe plus.");
  }

  // Ménage : les envois jamais confirmés de cette fiche.
  const all = unwrap<PhotoRow[]>(await db().from("person_photos").select("*").eq("owner", ctx.userId).eq("person_id", personId));
  const stale = all.filter((p) => p.status === "pending" && Date.now() - Date.parse(p.created_at) > PENDING_TTL_MS);
  await removePhotos(ctx, personId, stale);
  if (all.length - stale.length >= MAX_PHOTOS_PER_PERSON) throw new PhotoRefused("Cette fiche a déjà beaucoup de photos : supprimes-en avant d'en ajouter.");

  const id = randomUUID();
  const path = photoPath(ctx.userId, personId, id);
  const { data, error } = await bucket().createSignedUploadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "URL d'envoi indisponible");
  unwrap(
    await db()
      .from("person_photos")
      .insert({ id, owner: ctx.userId, person_id: personId, memory_id: input.memoryId ?? null, kind: input.kind, path, status: "pending" })
      .select("id"),
  );
  return { photoId: id, path, token: data.token, signedUrl: data.signedUrl };
}

/**
 * Confirme l'envoi : l'objet doit exister, être un JPEG et ne pas dépasser 5 Mo (sinon il est supprimé).
 * Une nouvelle photo de profil remplace l'ancienne (objet compris). null si la photo est introuvable.
 */
export async function confirmPhoto(ctx: Ctx, personId: string, photoId: string): Promise<PhotoView | null> {
  const photo = unwrap<PhotoRow | null>(
    await db().from("person_photos").select("*").eq("id", photoId).eq("owner", ctx.userId).eq("person_id", personId).maybeSingle(),
  );
  if (!photo) return null;
  if (photo.status === "pending") {
    const { data: info, error } = await bucket().info(photo.path);
    if (error || !info) throw new PhotoRefused("La photo n'est pas encore arrivée : réessaie l'envoi.");
    // Type déclaré, taille, puis vraie signature JPEG lue dans l'objet (le type déclaré vient de l'app).
    if (!photoMetaOk(info) || !(await objectIsJpeg(photo.path))) {
      await removePhotos(ctx, personId, [photo]);
      throw new PhotoRefused("Photo refusée : JPEG de 5 Mo au plus.");
    }
    unwrap(
      await db().from("person_photos").update({ status: "ready" }).eq("id", photo.id).eq("owner", ctx.userId).select("id"),
    );
    if (photo.kind === "avatar") {
      const older = unwrap<PhotoRow[]>(
        await db().from("person_photos").select("*").eq("owner", ctx.userId).eq("person_id", personId).eq("kind", "avatar"),
      ).filter((p) => p.id !== photo.id);
      await removePhotos(ctx, personId, older);
    }
  }
  return (await signed([{ ...photo, status: "ready" }]))[0] ?? null;
}

/** Supprime une photo et son objet Storage ; false si elle n'existe pas. */
export async function deletePhoto(ctx: Ctx, personId: string, photoId: string): Promise<boolean> {
  const photo = unwrap<PhotoRow | null>(
    await db().from("person_photos").select("*").eq("id", photoId).eq("owner", ctx.userId).eq("person_id", personId).maybeSingle(),
  );
  if (!photo) return false;
  await removePhotos(ctx, personId, [photo]);
  return true;
}

// ---------- Idées ----------

/** Remplace la liste d'idées libres (colonne gift_ideas, compatible avec les anciennes idées cadeaux). */
export async function setIdeas(ctx: Ctx, personId: string, ideas: string[]): Promise<string[] | null> {
  const unique = ideas.filter((idea, i) => ideas.findIndex((o) => o.toLowerCase() === idea.toLowerCase()) === i);
  const row = unwrap<{ gift_ideas: string[] } | null>(
    await db()
      .from("people")
      .update({ gift_ideas: unique, updated_at: new Date().toISOString() })
      .eq("id", personId)
      .eq("owner", ctx.userId)
      .select("gift_ideas")
      .maybeSingle(),
  );
  return row ? row.gift_ideas : null;
}

/** Enregistre anniversaire, groupe, faits et centres d'intérêt (seuls les champs donnés changent) ; false si la fiche n'existe pas. */
export async function setDetails(ctx: Ctx, personId: string, details: PersonDetails): Promise<boolean> {
  const row = unwrap<{ id: string } | null>(
    await db()
      .from("people")
      .update({ ...details, updated_at: new Date().toISOString() })
      .eq("id", personId)
      .eq("owner", ctx.userId)
      .select("id")
      .maybeSingle(),
  );
  return !!row;
}

/**
 * Change ce que la personne est pour l'utilisateur (ELIO-49), déjà nettoyé par relationInput ; null efface.
 * Renvoie la valeur enregistrée, ou undefined si la fiche n'est pas à l'utilisateur.
 */
export async function setRelation(ctx: Ctx, personId: string, relation: string | null): Promise<string | null | undefined> {
  const res = await db()
    .from("people")
    .update({ relation_to_me: relation, updated_at: new Date().toISOString() })
    .eq("id", personId)
    .eq("owner", ctx.userId)
    .select("id")
    .maybeSingle();
  if (res.error?.code === MISSING_COLUMN) throw new HttpError(503, "relation indisponible : migration 018 à appliquer");
  return unwrap<{ id: string } | null>(res) ? relation : undefined;
}
