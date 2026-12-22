// « Souvenirs et inspi » d'une fiche (maquette « Person v2 ») : une grille de cases carrées (souvenirs et photos),
// puis des cartes étiquetées (TIKTOK, INSTAGRAM, site… pour les liens, IDÉE pour les idées).
// Un seul « + » à droite du titre pour tout ajouter ; un appui long retire une photo, un lien ou une idée.

import { useEffect, useState } from "react";
import { ActionSheetIOS, ActivityIndicator, Alert, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError } from "../../lib/api";
import { localIsoDate } from "../../lib/format";
import { personMedia, type PersonLink, type PersonPhoto } from "../../lib/personMedia";
import { addIdea, linkTag, removeIdea, shortUrl } from "../../lib/personMediaLogic";
import { font, glass, type, useTheme } from "../../theme";
import { Icon } from "../Icon";
import { SectionLabel } from "../ui";
import { TagCard, Tile } from "./InspiTiles";
import { MemorySheet } from "./MemorySheet";
import { PhotoViewer } from "./PhotoViewer";
import type { PhotosState } from "./usePersonPhotos";
import { useInspi } from "./useInspi";

type Props = {
  personId: string;
  people: { id: string; name: string }[];
  photos: PhotosState;
  ideas: string[];
  onIdeasSaved: (ideas: string[]) => void;
};

type Composer = "memory" | "link" | "idea";

const GAP = 8;

export function Inspi({ personId, people, photos, ideas: initialIdeas, onIdeasSaved }: Props) {
  const p = useTheme();
  const inspi = useInspi(personId);
  const [width, setWidth] = useState(0);
  const [composer, setComposer] = useState<Composer | null>(null);
  const [draft, setDraft] = useState("");
  const [dated, setDated] = useState(true);
  const [saving, setSaving] = useState(false);
  const [ideas, setIdeas] = useState(initialIdeas);
  const [openPhoto, setOpenPhoto] = useState<PersonPhoto | null>(null);
  const [openMemoryId, setOpenMemoryId] = useState<string | null>(null);
  const today = localIsoDate();

  useEffect(() => setIdeas(initialIdeas), [initialIdeas]);

  const { gallery } = photos.photos;
  const openMemory = inspi.memories.find((m) => m.id === openMemoryId) ?? null;
  const tile = width ? Math.floor((width - GAP * 2) / 3) : 0;
  const half = width ? Math.floor((width - GAP) / 2) : 0;
  const empty = !inspi.memories.length && !gallery.length && !inspi.links.length && !ideas.length;

  const compose = (c: Composer) => {
    setDraft("");
    setDated(true);
    setComposer(c);
  };

  const addMenu = () => {
    const actions: [string, () => void][] = [
      ["Ajouter des photos", () => void photos.add("gallery")],
      ["Écrire un souvenir", () => compose("memory")],
      ["Coller un lien (TikTok, Insta…)", () => compose("link")],
      ["Noter une idée", () => compose("idea")],
    ];
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...actions.map(([l]) => l), "Annuler"], cancelButtonIndex: actions.length },
        (i) => actions[i]?.[1](),
      );
    } else {
      Alert.alert("Ajouter", undefined, [...actions.map(([text, onPress]) => ({ text, onPress })), { text: "Annuler", style: "cancel" }]);
    }
  };

  const saveIdeas = async (next: string[]) => {
    const before = ideas;
    setIdeas(next);
    try {
      const { gift_ideas } = await personMedia.setIdeas(personId, next);
      setIdeas(gift_ideas);
      onIdeasSaved(gift_ideas);
    } catch (err) {
      setIdeas(before);
      Alert.alert("Idée non enregistrée", err instanceof ApiError ? err.message : "Réessaie dans un instant.");
    }
  };

  const submit = async () => {
    const text = draft.trim();
    if (!text || !composer) return;
    if (composer === "idea") {
      const next = addIdea(ideas, text);
      setComposer(null);
      if (next !== ideas) void saveIdeas(next);
      return;
    }
    setSaving(true);
    const ok = composer === "memory" ? await inspi.addMemory(text, dated ? today : null) : await inspi.addLink(text);
    setSaving(false);
    if (ok) setComposer(null);
  };

  const confirm = (title: string, body: string | undefined, action: string, run: () => void) =>
    Alert.alert(title, body, [
      { text: "Annuler", style: "cancel" },
      { text: action, style: "destructive", onPress: run },
    ]);

  const deleteGalleryPhoto = (photo: PersonPhoto) =>
    confirm("Supprimer cette photo ?", "Elle sera effacée pour de bon.", "Supprimer", () => {
      setOpenPhoto(null);
      void photos.remove(photo);
    });

  const removeIdeaPrompt = (idea: string) =>
    confirm("Retirer cette idée ?", idea, "Retirer", () => void saveIdeas(removeIdea(ideas, idea)));

  const openLink = (link: PersonLink) => Linking.openURL(link.url).catch(() => Alert.alert("Impossible d'ouvrir ce lien"));

  return (
    <View style={styles.section}>
      <SectionLabel
        right={
          <Pressable onPress={addMenu} hitSlop={10} accessibilityRole="button" accessibilityLabel="Ajouter un souvenir, une photo, un lien ou une idée">
            <Icon name="plus" size={18} color={p.accent} />
          </Pressable>
        }
      >
        Souvenirs et inspi
      </SectionLabel>

      {composer ? (
        <View style={[styles.composer, glass(p)]}>
          <TextInput
            autoFocus
            multiline={composer === "memory"}
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={composer === "memory" ? undefined : submit}
            placeholder={
              composer === "memory"
                ? "Un moment avec elle ou lui…"
                : composer === "link"
                  ? "Colle un lien TikTok, Insta, un site…"
                  : "Une idée : resto thaï, place de concert…"
            }
            placeholderTextColor={p.ink3}
            autoCapitalize={composer === "link" ? "none" : "sentences"}
            autoCorrect={composer !== "link"}
            keyboardType={composer === "link" ? "url" : "default"}
            keyboardAppearance="dark"
            selectionColor={p.accent}
            returnKeyType="done"
            maxLength={composer === "memory" ? 2000 : composer === "idea" ? 200 : undefined}
            style={[type.callout, styles.input, composer === "memory" && styles.inputTall, { color: p.ink }]}
          />
          <View style={styles.composerRow}>
            {composer === "memory" ? (
              <Pressable onPress={() => setDated((d) => !d)} hitSlop={8} style={styles.dateToggle} accessibilityRole="switch" accessibilityState={{ checked: dated }}>
                <Icon name="cal" size={15} color={dated ? p.accent : p.ink3} />
                <Text style={[type.footnote, { color: dated ? p.accent : p.ink3 }]}>{dated ? "Aujourd'hui" : "Sans date"}</Text>
              </Pressable>
            ) : (
              <View />
            )}
            <View style={styles.composerButtons}>
              <Pressable onPress={() => setComposer(null)} hitSlop={8} accessibilityRole="button">
                <Text style={[type.subhead, { color: p.ink2 }]}>Annuler</Text>
              </Pressable>
              <Pressable
                onPress={submit}
                disabled={saving || !draft.trim()}
                style={[styles.save, { backgroundColor: p.accent, opacity: saving || !draft.trim() ? 0.5 : 1 }]}
                accessibilityRole="button"
              >
                {saving ? <ActivityIndicator size="small" color={p.onAccent} /> : <Text style={[type.subhead, { color: p.onAccent }]}>Garder</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      <View style={styles.grid} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {tile ? (
          empty ? (
            <>
              <Tile size={tile} label="Photo" onPress={() => void photos.add("gallery")} busy={photos.uploading === "gallery"} accessibilityLabel="Ajouter des photos" />
              <Tile size={tile} label="Souvenir" onPress={() => compose("memory")} accessibilityLabel="Écrire un souvenir" />
              <Tile size={tile} label="Lien ou idée" onPress={addMenu} accessibilityLabel="Ajouter un lien ou une idée" />
            </>
          ) : (
            <>
              {photos.uploading === "gallery" ? <Tile size={tile} busy accessibilityLabel="Photo en cours d'envoi" /> : null}
              {inspi.memories.map((m) => (
                <Tile
                  key={m.id}
                  size={tile}
                  url={m.photos[0]?.url}
                  label={m.text}
                  busy={inspi.uploadingFor === m.id}
                  onPress={() => setOpenMemoryId(m.id)}
                  accessibilityLabel={`Souvenir : ${m.text}`}
                />
              ))}
              {gallery.map((photo) => (
                <Tile
                  key={photo.id}
                  size={tile}
                  url={photo.url}
                  onPress={() => setOpenPhoto(photo)}
                  onLongPress={() => deleteGalleryPhoto(photo)}
                  accessibilityLabel="Photo"
                />
              ))}
            </>
          )
        ) : null}
      </View>

      {half && (inspi.links.length || ideas.length) ? (
        <View style={[styles.grid, styles.cards]}>
          {inspi.links.map((link) => (
            <TagCard
              key={link.id}
              tag={linkTag(link)}
              width={half}
              link
              onPress={() => void openLink(link)}
              onLongPress={() => confirm("Retirer ce lien ?", link.title ?? shortUrl(link.url), "Retirer", () => void inspi.deleteLink(link))}
              accessibilityLabel={`${linkTag(link)} : ${link.title ?? shortUrl(link.url)}`}
            >
              {link.title ?? shortUrl(link.url)}
            </TagCard>
          ))}
          {ideas.map((idea) => (
            <TagCard
              key={idea}
              tag="IDÉE"
              width={half}
              // Avant la planche, chaque idée avait sa croix : un tap propose de la retirer, pour que ça reste trouvable.
              onPress={() => removeIdeaPrompt(idea)}
              onLongPress={() => removeIdeaPrompt(idea)}
              accessibilityLabel={`Idée : ${idea}`}
            >
              {idea}
            </TagCard>
          ))}
        </View>
      ) : null}

      <PhotoViewer url={openPhoto?.url ?? null} onClose={() => setOpenPhoto(null)} onDelete={openPhoto ? () => deleteGalleryPhoto(openPhoto) : undefined} />
      <MemorySheet
        memory={openMemory}
        people={people}
        today={today}
        uploading={!!openMemory && inspi.uploadingFor === openMemory.id}
        onClose={() => setOpenMemoryId(null)}
        onAddPhotos={(m) => void inspi.addMemoryPhotos(m.id)}
        onDelete={async (m) => {
          if (await inspi.deleteMemory(m)) setOpenMemoryId(null);
        }}
        onDeletePhoto={(photo) => void inspi.deleteMemoryPhoto(photo)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 22 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  cards: { marginTop: GAP, alignItems: "stretch" },
  composer: { borderRadius: 16, padding: 12, marginBottom: 10 },
  input: { paddingVertical: 4, fontFamily: font.regular },
  inputTall: { minHeight: 60, textAlignVertical: "top" },
  composerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  composerButtons: { flexDirection: "row", alignItems: "center", gap: 16 },
  dateToggle: { flexDirection: "row", alignItems: "center", gap: 6 },
  save: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 99, minWidth: 80, alignItems: "center" },
});
