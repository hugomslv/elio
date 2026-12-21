// Souvenirs d'une fiche : un moment, sa date et ses photos (ELIO-27).
// Ajout en deux temps : le texte (et la date), puis des photos si on veut.

import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError } from "../../lib/api";
import { localIsoDate } from "../../lib/format";
import { personMedia, pickAndUploadPhotos, type PersonMemory, type PersonPhoto } from "../../lib/personMedia";
import { memoryDateLabel } from "../../lib/personMediaLogic";
import { type, useTheme } from "../../theme";
import { Card } from "../ui";
import { MentionText } from "./MentionText";
import { PhotoViewer } from "./PhotoViewer";
import { SectionHeader } from "./SectionHeader";

type Props = { personId: string; people: { id: string; name: string }[] };

const message = (err: unknown) => (err instanceof ApiError || err instanceof Error ? err.message : "Réessaie dans un instant.");

export function Memories({ personId, people }: Props) {
  const p = useTheme();
  const [memories, setMemories] = useState<PersonMemory[]>([]);
  const [composing, setComposing] = useState(false);
  const [text, setText] = useState("");
  const [dated, setDated] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);
  const [open, setOpen] = useState<PersonPhoto | null>(null);
  const today = localIsoDate();

  const load = useCallback(() => personMedia.memories(personId).then(setMemories), [personId]);
  useFocusEffect(
    useCallback(() => {
      load().catch(() => {});
    }, [load]),
  );

  const addPhotos = async (memoryId: string) => {
    setUploadingFor(memoryId);
    try {
      const added = await pickAndUploadPhotos(personId, "gallery", memoryId);
      if (added.length) await load();
    } catch (err) {
      Alert.alert("Photo non ajoutée", message(err));
    } finally {
      setUploadingFor(null);
    }
  };

  const save = async () => {
    if (!text.trim()) return;
    setSaving(true);
    try {
      const memory = await personMedia.addMemory(personId, { text: text.trim(), date: dated ? today : null });
      setMemories((m) => [memory, ...m]);
      setText("");
      setComposing(false);
      Alert.alert("Souvenir gardé", "Tu veux y ajouter des photos ?", [
        { text: "Plus tard", style: "cancel" },
        { text: "Ajouter des photos", onPress: () => void addPhotos(memory.id) },
      ]);
    } catch (err) {
      Alert.alert("Souvenir non enregistré", message(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = (memory: PersonMemory) =>
    Alert.alert("Supprimer ce souvenir ?", memory.photos.length ? "Ses photos seront supprimées aussi." : undefined, [
      { text: "Annuler", style: "cancel" },
      {
        text: "Supprimer",
        style: "destructive",
        onPress: async () => {
          try {
            await personMedia.deleteMemory(personId, memory.id);
            setMemories((m) => m.filter((x) => x.id !== memory.id));
          } catch (err) {
            Alert.alert("Souvenir non supprimé", message(err));
          }
        },
      },
    ]);

  return (
    <View style={styles.section}>
      <SectionHeader label="Souvenirs" actionLabel="Ajouter" onAction={() => setComposing((c) => !c)} />

      {composing ? (
        <Card style={styles.composer}>
          <TextInput
            autoFocus
            multiline
            value={text}
            onChangeText={setText}
            placeholder="Un moment avec elle ou lui…"
            placeholderTextColor={p.ink3}
            maxLength={2000}
            style={[type.callout, styles.input, { color: p.ink }]}
          />
          <View style={styles.composerRow}>
            <Pressable onPress={() => setDated((d) => !d)} hitSlop={8} style={styles.dateToggle} accessibilityRole="switch" accessibilityState={{ checked: dated }}>
              <Ionicons name={dated ? "calendar" : "calendar-outline"} size={15} color={dated ? p.accent : p.ink3} />
              <Text style={[type.footnote, { color: dated ? p.accent : p.ink3 }]}>{dated ? "Aujourd'hui" : "Sans date"}</Text>
            </Pressable>
            <Pressable
              onPress={save}
              disabled={saving || !text.trim()}
              style={[styles.saveButton, { backgroundColor: p.accent, opacity: saving || !text.trim() ? 0.5 : 1 }]}
              accessibilityRole="button"
            >
              {saving ? <ActivityIndicator size="small" color="white" /> : <Text style={[type.subhead, { color: "white" }]}>Garder</Text>}
            </Pressable>
          </View>
        </Card>
      ) : null}

      {memories.map((m) => (
        <Card key={m.id} style={styles.card}>
          <Pressable onLongPress={() => remove(m)} delayLongPress={400}>
            <View style={styles.head}>
              {m.date ? <Text style={[type.caption, { color: p.ink3 }]}>{memoryDateLabel(m.date, today)}</Text> : <View />}
              <Pressable
                onPress={() => void addPhotos(m.id)}
                hitSlop={10}
                disabled={uploadingFor === m.id}
                accessibilityRole="button"
                accessibilityLabel="Ajouter des photos à ce souvenir"
              >
                {uploadingFor === m.id ? (
                  <ActivityIndicator size="small" color={p.accent} />
                ) : (
                  <Ionicons name="camera-outline" size={18} color={p.ink3} />
                )}
              </Pressable>
            </View>
            <MentionText text={m.text} people={people} style={[type.callout, { color: p.ink }]} />
          </Pressable>
          {m.photos.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
              {m.photos.map((photo) => (
                <Pressable key={photo.id} onPress={() => setOpen(photo)} accessibilityRole="imagebutton">
                  <Image source={{ uri: photo.url }} style={styles.thumb} accessibilityIgnoresInvertColors />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </Card>
      ))}

      <PhotoViewer
        url={open?.url ?? null}
        onClose={() => setOpen(null)}
        onDelete={
          open
            ? async () => {
                const photo = open;
                setOpen(null);
                try {
                  await personMedia.deletePhoto(personId, photo.id);
                  await load();
                } catch (err) {
                  Alert.alert("Photo non supprimée", message(err));
                }
              }
            : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 24 },
  composer: { marginBottom: 10 },
  input: { minHeight: 60, textAlignVertical: "top" },
  composerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  dateToggle: { flexDirection: "row", alignItems: "center", gap: 6 },
  saveButton: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 99, minWidth: 80, alignItems: "center" },
  card: { marginBottom: 10 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  photos: { gap: 8, marginTop: 10 },
  thumb: { width: 72, height: 72, borderRadius: 12 },
});
