// Photos d'une fiche (profil + galerie), relues à chaque retour sur la fiche : les URL signées expirent en 1 h.

import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { ApiError } from "../../lib/api";
import { personMedia, pickAndUploadPhotos, type PersonPhoto, type PersonPhotos } from "../../lib/personMedia";

export type PhotosState = {
  photos: PersonPhotos;
  uploading: PersonPhoto["kind"] | null;
  add: (kind: PersonPhoto["kind"]) => Promise<void>;
  remove: (photo: PersonPhoto) => Promise<void>;
};

const EMPTY: PersonPhotos = { avatar: null, gallery: [] };
const message = (err: unknown) => (err instanceof ApiError || err instanceof Error ? err.message : "Réessaie dans un instant.");

export function usePersonPhotos(personId: string): PhotosState {
  const [photos, setPhotos] = useState<PersonPhotos>(EMPTY);
  const [uploading, setUploading] = useState<PersonPhoto["kind"] | null>(null);

  const load = useCallback(() => personMedia.photos(personId).then(setPhotos), [personId]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => {});
    }, [load]),
  );

  const add = useCallback(
    async (kind: PersonPhoto["kind"]) => {
      setUploading(kind);
      try {
        const added = await pickAndUploadPhotos(personId, kind);
        if (added.length) await load();
      } catch (err) {
        Alert.alert("Photo non ajoutée", message(err));
        await load().catch(() => {});
      } finally {
        setUploading(null);
      }
    },
    [personId, load],
  );

  const remove = useCallback(
    async (photo: PersonPhoto) => {
      try {
        await personMedia.deletePhoto(personId, photo.id);
        setPhotos((s) => ({
          avatar: s.avatar?.id === photo.id ? null : s.avatar,
          gallery: s.gallery.filter((g) => g.id !== photo.id),
        }));
      } catch (err) {
        Alert.alert("Photo non supprimée", message(err));
      }
    },
    [personId],
  );

  return { photos, uploading, add, remove };
}
