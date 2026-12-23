// Photos, souvenirs, liens et idées d'une fiche (ELIO-27) : appels à l'API et envoi des photos.
// Les photos sont réduites en JPEG ici, envoyées directement à Supabase Storage par l'URL signée
// que le serveur crée après avoir vérifié la fiche, puis confirmées auprès du serveur.

import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { request } from "./api";
import { base64ToBytes, type LinkKind } from "./personMediaLogic";
import { JPEG_QUALITY, resizeFor } from "./shareLogic";
import { supabase } from "./supabase";

export type PersonPhoto = { id: string; kind: "avatar" | "gallery"; memoryId: string | null; url: string; createdAt: string };
export type PersonPhotos = { avatar: PersonPhoto | null; gallery: PersonPhoto[] };
export type PersonMemory = { id: string; date: string | null; text: string; createdAt: string; photos: PersonPhoto[] };
export type PersonLink = {
  id: string;
  url: string;
  kind: LinkKind;
  title: string | null;
  image: string | null;
  siteName: string | null;
  note: string | null;
  createdAt: string;
};
type UploadTicket = { photoId: string; path: string; token: string; signedUrl: string };

const BUCKET = "people";
/** Côté le plus long d'une photo envoyée : assez pour un plein écran d'iPhone, ~300 Ko. */
const PHOTO_SIDE = 1600;
const MAX_PICK = 6;

const base = (personId: string) => `/api/people/${encodeURIComponent(personId)}`;

export const personMedia = {
  photos: (personId: string) => request<PersonPhotos>(`${base(personId)}/photos`),
  deletePhoto: (personId: string, photoId: string) =>
    request<{ ok: true }>(`${base(personId)}/photos/${encodeURIComponent(photoId)}`, { method: "DELETE" }),
  memories: (personId: string) => request<PersonMemory[]>(`${base(personId)}/memories`),
  addMemory: (personId: string, body: { text: string; date?: string | null }) =>
    request<PersonMemory>(`${base(personId)}/memories`, { method: "POST", body }),
  deleteMemory: (personId: string, memoryId: string) =>
    request<{ ok: true }>(`${base(personId)}/memories/${encodeURIComponent(memoryId)}`, { method: "DELETE" }),
  links: (personId: string) => request<PersonLink[]>(`${base(personId)}/links`),
  addLink: (personId: string, body: { url: string; note?: string | null }) =>
    request<PersonLink>(`${base(personId)}/links`, { method: "POST", body }),
  deleteLink: (personId: string, linkId: string) =>
    request<{ ok: true }>(`${base(personId)}/links/${encodeURIComponent(linkId)}`, { method: "DELETE" }),
  setIdeas: (personId: string, ideas: string[]) =>
    request<{ gift_ideas: string[] }>(base(personId), { method: "PATCH", body: { ideas } }),
  /** Ce que la personne est pour l'utilisateur (ELIO-49) ; vide efface. Renvoie la forme enregistrée. */
  setRelation: (personId: string, relationToMe: string | null) =>
    request<{ relationToMe: string | null }>(base(personId), { method: "PATCH", body: { relationToMe } }),
  /** « Compléter la fiche » : seuls les champs donnés changent, une liste remplace l'ancienne. */
  saveDetails: (
    personId: string,
    body: { birthday?: string | null; relationToMe?: string | null; grp?: string | null; facts?: string[]; interests?: string[] },
  ) => request<object>(base(personId), { method: "PATCH", body }),
};

/** Réduit une image (HEIC compris) en JPEG et renvoie ses octets. */
async function toJpeg(asset: ImagePicker.ImagePickerAsset): Promise<Uint8Array> {
  const ctx = ImageManipulator.manipulate(asset.uri);
  const size = resizeFor(asset.width, asset.height, PHOTO_SIDE);
  if (size) ctx.resize(size);
  const rendered = await ctx.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY, base64: true });
  if (!saved.base64) throw new Error("Image illisible");
  return base64ToBytes(saved.base64);
}

async function uploadOne(personId: string, asset: ImagePicker.ImagePickerAsset, kind: PersonPhoto["kind"], memoryId: string | null) {
  const bytes = await toJpeg(asset);
  const ticket = await request<UploadTicket>(`${base(personId)}/photos`, { method: "POST", body: { kind, memoryId } });
  const { error } = await supabase.storage.from(BUCKET).uploadToSignedUrl(ticket.path, ticket.token, bytes, { contentType: "image/jpeg" });
  if (error) throw new Error("L'envoi de la photo a échoué. Réessaie.");
  return request<PersonPhoto>(`${base(personId)}/photos/${encodeURIComponent(ticket.photoId)}`, { method: "POST" });
}

/**
 * Ouvre la photothèque (aucune autorisation à demander sur iOS) et envoie les photos choisies.
 * Photo de profil : une seule, recadrée au carré. Renvoie les photos ajoutées ([] si annulé).
 */
export async function pickAndUploadPhotos(
  personId: string,
  kind: PersonPhoto["kind"],
  memoryId: string | null = null,
): Promise<PersonPhoto[]> {
  const avatar = kind === "avatar";
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: avatar,
    aspect: avatar ? [1, 1] : undefined,
    allowsMultipleSelection: !avatar,
    selectionLimit: avatar ? 1 : MAX_PICK,
    quality: 1,
  });
  if (result.canceled) return [];
  const added: PersonPhoto[] = [];
  // Une par une : moins de mémoire, et une photo ratée n'efface pas les précédentes.
  for (const asset of result.assets.slice(0, avatar ? 1 : MAX_PICK)) {
    added.push(await uploadOne(personId, asset, kind, memoryId));
  }
  return added;
}
