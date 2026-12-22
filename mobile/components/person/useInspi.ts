// Souvenirs et liens d'une fiche (ELIO-27), relus à chaque retour sur la fiche, avec leurs ajouts et suppressions.
// Les erreurs s'affichent ici ; l'écran ne s'occupe que de la présentation.

import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { ApiError } from "../../lib/api";
import { personMedia, pickAndUploadPhotos, type PersonLink, type PersonMemory, type PersonPhoto } from "../../lib/personMedia";

const message = (err: unknown) => (err instanceof ApiError || err instanceof Error ? err.message : "Réessaie dans un instant.");

export function useInspi(personId: string) {
  const [memories, setMemories] = useState<PersonMemory[]>([]);
  const [links, setLinks] = useState<PersonLink[]>([]);
  /** Souvenir dont les photos sont en cours d'envoi. */
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);

  const loadMemories = useCallback(() => personMedia.memories(personId).then(setMemories), [personId]);
  useFocusEffect(
    useCallback(() => {
      loadMemories().catch(() => {});
      personMedia.links(personId).then(setLinks).catch(() => {});
    }, [personId, loadMemories]),
  );

  const addMemoryPhotos = useCallback(
    async (memoryId: string) => {
      setUploadingFor(memoryId);
      try {
        const added = await pickAndUploadPhotos(personId, "gallery", memoryId);
        if (added.length) await loadMemories();
      } catch (err) {
        Alert.alert("Photo non ajoutée", message(err));
      } finally {
        setUploadingFor(null);
      }
    },
    [personId, loadMemories],
  );

  /** Garde un souvenir ; renvoie false si l'envoi a échoué (le brouillon reste alors affiché). */
  const addMemory = useCallback(
    async (text: string, date: string | null): Promise<boolean> => {
      try {
        const memory = await personMedia.addMemory(personId, { text, date });
        setMemories((m) => [memory, ...m]);
        Alert.alert("Souvenir gardé", "Tu veux y ajouter des photos ?", [
          { text: "Plus tard", style: "cancel" },
          { text: "Ajouter des photos", onPress: () => void addMemoryPhotos(memory.id) },
        ]);
        return true;
      } catch (err) {
        Alert.alert("Souvenir non enregistré", message(err));
        return false;
      }
    },
    [personId, addMemoryPhotos],
  );

  const deleteMemory = useCallback(
    async (memory: PersonMemory): Promise<boolean> => {
      try {
        await personMedia.deleteMemory(personId, memory.id);
        setMemories((m) => m.filter((x) => x.id !== memory.id));
        return true;
      } catch (err) {
        Alert.alert("Souvenir non supprimé", message(err));
        return false;
      }
    },
    [personId],
  );

  const deleteMemoryPhoto = useCallback(
    async (photo: PersonPhoto) => {
      try {
        await personMedia.deletePhoto(personId, photo.id);
        await loadMemories();
      } catch (err) {
        Alert.alert("Photo non supprimée", message(err));
      }
    },
    [personId, loadMemories],
  );

  const addLink = useCallback(
    async (url: string): Promise<boolean> => {
      try {
        const link = await personMedia.addLink(personId, { url });
        setLinks((l) => [link, ...l.filter((x) => x.id !== link.id)]);
        return true;
      } catch (err) {
        Alert.alert("Lien non ajouté", message(err));
        return false;
      }
    },
    [personId],
  );

  const deleteLink = useCallback(
    async (link: PersonLink) => {
      try {
        await personMedia.deleteLink(personId, link.id);
        setLinks((l) => l.filter((x) => x.id !== link.id));
      } catch (err) {
        Alert.alert("Lien non retiré", message(err));
      }
    },
    [personId],
  );

  return { memories, links, uploadingFor, addMemory, addMemoryPhotos, deleteMemory, deleteMemoryPhoto, addLink, deleteLink };
}

export type InspiState = ReturnType<typeof useInspi>;
