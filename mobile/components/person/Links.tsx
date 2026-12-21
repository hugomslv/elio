// Liens / inspi d'une fiche : TikTok, Instagram, YouTube ou n'importe quel site, avec aperçu (ELIO-27).
// Un tap ouvre le lien (dans l'app TikTok/Instagram si elle est installée), un appui long le supprime.

import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { ApiError } from "../../lib/api";
import { personMedia, type PersonLink } from "../../lib/personMedia";
import { linkIcon, shortUrl } from "../../lib/personMediaLogic";
import { type, useTheme } from "../../theme";
import { Card } from "../ui";
import { SectionHeader } from "./SectionHeader";

const message = (err: unknown) => (err instanceof ApiError || err instanceof Error ? err.message : "Réessaie dans un instant.");

export function Links({ personId }: { personId: string }) {
  const p = useTheme();
  const [links, setLinks] = useState<PersonLink[]>([]);
  const [composing, setComposing] = useState(false);
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => personMedia.links(personId).then(setLinks), [personId]);
  useFocusEffect(
    useCallback(() => {
      load().catch(() => {});
    }, [load]),
  );

  const save = async () => {
    if (!url.trim()) return;
    setSaving(true);
    try {
      const link = await personMedia.addLink(personId, { url: url.trim() });
      setLinks((l) => [link, ...l.filter((x) => x.id !== link.id)]);
      setUrl("");
      setComposing(false);
    } catch (err) {
      Alert.alert("Lien non ajouté", message(err));
    } finally {
      setSaving(false);
    }
  };

  const open = (link: PersonLink) => Linking.openURL(link.url).catch(() => Alert.alert("Impossible d'ouvrir ce lien"));

  const remove = (link: PersonLink) =>
    Alert.alert("Retirer ce lien ?", link.title ?? shortUrl(link.url), [
      { text: "Annuler", style: "cancel" },
      {
        text: "Retirer",
        style: "destructive",
        onPress: async () => {
          try {
            await personMedia.deleteLink(personId, link.id);
            setLinks((l) => l.filter((x) => x.id !== link.id));
          } catch (err) {
            Alert.alert("Lien non retiré", message(err));
          }
        },
      },
    ]);

  return (
    <View style={styles.section}>
      <SectionHeader label="Liens et inspi" actionLabel="Ajouter" icon="link-outline" onAction={() => setComposing((c) => !c)} />

      {composing ? (
        <View style={[styles.composer, { backgroundColor: p.surface2 }]}>
          <TextInput
            autoFocus
            value={url}
            onChangeText={setUrl}
            onSubmitEditing={save}
            placeholder="Colle un lien TikTok, Insta, un site…"
            placeholderTextColor={p.ink3}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="done"
            style={[type.callout, styles.input, { color: p.ink }]}
          />
          <Pressable onPress={save} disabled={saving || !url.trim()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Ajouter le lien">
            {saving ? <ActivityIndicator size="small" color={p.accent} /> : <Ionicons name="arrow-up-circle" size={28} color={url.trim() ? p.accent : p.ink3} />}
          </Pressable>
        </View>
      ) : null}

      {links.map((link) => (
        <Card key={link.id} style={styles.card}>
          <Pressable onPress={() => void open(link)} onLongPress={() => remove(link)} delayLongPress={400} style={styles.row} accessibilityRole="link">
            {link.image ? (
              <Image source={{ uri: link.image }} style={styles.thumb} accessibilityIgnoresInvertColors />
            ) : (
              <View style={[styles.thumb, styles.icon, { backgroundColor: p.surface2 }]}>
                <Ionicons name={linkIcon(link.kind)} size={22} color={p.ink2} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={[type.subhead, { color: p.ink }]} numberOfLines={2}>
                {link.title ?? shortUrl(link.url)}
              </Text>
              <View style={styles.meta}>
                <Ionicons name={linkIcon(link.kind)} size={12} color={p.ink3} />
                <Text style={[type.footnote, { color: p.ink3 }]} numberOfLines={1}>
                  {[link.siteName ?? shortUrl(link.url), link.note].filter(Boolean).join(" · ")}
                </Text>
              </View>
            </View>
          </Pressable>
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 24 },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 14, paddingLeft: 14, paddingRight: 8, marginBottom: 10 },
  input: { flex: 1, paddingVertical: 10 },
  card: { marginBottom: 10, padding: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: { width: 56, height: 56, borderRadius: 12 },
  icon: { alignItems: "center", justifyContent: "center" },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
});
