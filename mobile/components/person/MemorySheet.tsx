// Un souvenir ouvert depuis la grille : sa date, son texte (les [[Noms]] ouvrent les fiches), ses photos,
// et les actions qui étaient sur la carte du souvenir (ajouter des photos, supprimer).

import { useState } from "react";
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PersonMemory, PersonPhoto } from "../../lib/personMedia";
import { memoryDateLabel } from "../../lib/personMediaLogic";
import { type, useTheme } from "../../theme";
import { Button, Eyebrow, IconButton } from "../ui";
import { MentionText } from "./MentionText";
import { PhotoViewer } from "./PhotoViewer";

type Props = {
  memory: PersonMemory | null;
  people: { id: string; name: string }[];
  today: string;
  uploading: boolean;
  onClose: () => void;
  onAddPhotos: (memory: PersonMemory) => void;
  onDelete: (memory: PersonMemory) => void;
  onDeletePhoto: (photo: PersonPhoto) => void;
};

export function MemorySheet({ memory, people, today, uploading, onClose, onAddPhotos, onDelete, onDeletePhoto }: Props) {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<PersonPhoto | null>(null);

  const confirmDelete = (m: PersonMemory) =>
    Alert.alert("Supprimer ce souvenir ?", m.photos.length ? "Ses photos seront supprimées aussi." : undefined, [
      { text: "Annuler", style: "cancel" },
      { text: "Supprimer", style: "destructive", onPress: () => onDelete(m) },
    ]);

  return (
    <Modal visible={!!memory} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {memory ? (
        <View style={[styles.sheet, { backgroundColor: p.bg }]}>
          <View style={styles.top}>
            <Eyebrow color={p.ink3}>{memory.date ? memoryDateLabel(memory.date, today) : "Souvenir"}</Eyebrow>
            <IconButton icon="x" label="Fermer" onPress={onClose} size={36} />
          </View>
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
            <MentionText text={memory.text} people={people} style={[type.body, { color: p.ink }]} />
            {memory.photos.length ? (
              <View style={styles.photos}>
                {memory.photos.map((photo) => (
                  <Pressable key={photo.id} onPress={() => setOpen(photo)} accessibilityRole="imagebutton" accessibilityLabel="Voir la photo">
                    <Image source={{ uri: photo.url }} style={styles.thumb} accessibilityIgnoresInvertColors />
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.actions}>
              <Button label="Ajouter des photos" kind="glass" icon="camera" busy={uploading} onPress={() => onAddPhotos(memory)} />
              <Pressable onPress={() => confirmDelete(memory)} hitSlop={8} accessibilityRole="button" style={styles.delete}>
                <Text style={[type.subhead, { color: p.danger }]}>Supprimer le souvenir</Text>
              </Pressable>
            </View>
          </ScrollView>
          <PhotoViewer
            url={open?.url ?? null}
            onClose={() => setOpen(null)}
            onDelete={
              open
                ? () => {
                    const photo = open;
                    setOpen(null);
                    onDeletePhoto(photo);
                  }
                : undefined
            }
          />
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  content: { paddingHorizontal: 20, gap: 20 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  thumb: { width: 104, height: 104, borderRadius: 16 },
  actions: { gap: 14, alignItems: "stretch" },
  delete: { alignSelf: "center", paddingVertical: 6 },
});
