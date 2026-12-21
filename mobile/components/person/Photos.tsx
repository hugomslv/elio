// Galerie de souvenirs d'une fiche : vignettes, ajout depuis la photothèque, plein écran (ELIO-27).

import { useState } from "react";
import { Alert, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { PersonPhoto } from "../../lib/personMedia";
import { PhotoViewer } from "./PhotoViewer";
import { SectionHeader } from "./SectionHeader";
import type { PhotosState } from "./usePersonPhotos";

const THUMB = 96;

export function Photos({ state }: { state: PhotosState }) {
  const [open, setOpen] = useState<PersonPhoto | null>(null);
  const { gallery } = state.photos;

  const confirmDelete = (photo: PersonPhoto) =>
    Alert.alert("Supprimer cette photo ?", "Elle sera effacée pour de bon.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer",
        style: "destructive",
        onPress: () => {
          setOpen(null);
          void state.remove(photo);
        },
      },
    ]);

  return (
    <View style={styles.section}>
      <SectionHeader
        label="Photos"
        actionLabel="Ajouter"
        icon="images-outline"
        busy={state.uploading === "gallery"}
        onAction={() => void state.add("gallery")}
      />
      {gallery.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.scroll}>
          {gallery.map((photo) => (
            <Pressable key={photo.id} onPress={() => setOpen(photo)} onLongPress={() => confirmDelete(photo)} accessibilityRole="imagebutton">
              <Image source={{ uri: photo.url }} style={styles.thumb} accessibilityIgnoresInvertColors />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <PhotoViewer url={open?.url ?? null} onClose={() => setOpen(null)} onDelete={open ? () => confirmDelete(open) : undefined} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 24 },
  scroll: { marginHorizontal: -20 },
  row: { gap: 8, paddingHorizontal: 20 },
  thumb: { width: THUMB, height: THUMB, borderRadius: 14 },
});
