// Partager ma série (ELIO-42) : l'aperçu de l'image, le prénom au choix, puis la feuille de partage du téléphone
// (story, WhatsApp, photos…). L'image est fabriquée sur le téléphone : rien n'est publié par Elio.

import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import * as Sharing from "expo-sharing";
import { useRef, useState, type ComponentRef } from "react";
import { Alert, PixelRatio, Platform, StyleSheet, Switch, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { captureRef } from "react-native-view-shot";
import { Icon } from "../../components/Icon";
import { ShareCard } from "../../components/streak/ShareCard";
import { Button, IconButton } from "../../components/ui";
import { useProfile } from "../../lib/profile";
import { useToday } from "../../lib/today";
import { type, useTheme } from "../../theme";

/** Taille d'une story, en pixels. */
const STORY = { width: 1080, height: 1920 };
/** captureRef compte en points sur iPhone, en pixels sur Android. */
const UNIT = Platform.OS === "ios" ? PixelRatio.get() : 1;
/** Hauteur prise par le reste de l'écran : titre, réglage, note et bouton. */
const CHROME = 300;

export default function ShareStreakScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { streak } = useToday();
  const { profile } = useProfile();
  const [withName, setWithName] = useState(false);
  const [busy, setBusy] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  const width = Math.round(Math.min(window.width - 80, 300, ((window.height - insets.top - insets.bottom - CHROME) * 9) / 16));

  const share = async () => {
    setBusy(true);
    try {
      if (!(await Sharing.isAvailableAsync())) return Alert.alert("Partager", "Le partage n'est pas disponible sur cet appareil.");
      const uri = await captureRef(card, {
        format: "png",
        result: "tmpfile",
        fileName: "ma-serie-elio",
        width: STORY.width / UNIT,
        height: STORY.height / UNIT,
      });
      await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: "Partager ma série" });
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert("Partager", "L'image n'a pas pu être préparée. Réessaie.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: p.bg, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.top}>
        <IconButton icon="x" label="Fermer" onPress={() => router.back()} />
        <Text style={[type.headline, styles.title, { color: p.ink }]} accessibilityRole="header">Partager</Text>
        <View style={{ width: 44 }} />
      </View>
      <View style={styles.preview}>
        {/* L'arrondi est autour de l'aperçu seulement : l'image partagée remplit toute la story. */}
        <View style={[styles.frame, { borderColor: p.edge }]}>
          <View ref={card} collapsable={false}>
            <ShareCard width={width} current={streak?.current ?? 0} total={streak?.total ?? 0} firstName={withName ? (profile?.firstName ?? null) : null} />
          </View>
        </View>
      </View>
      {profile?.firstName ? (
        <View style={styles.option}>
          <Text style={[type.body, { color: p.ink, flex: 1 }]}>Afficher mon prénom</Text>
          <Switch value={withName} onValueChange={setWithName} trackColor={{ true: p.accent }} accessibilityLabel="Afficher mon prénom" />
        </View>
      ) : null}
      <View style={styles.note}>
        <Icon name="lock" size={16} color={p.ink3} />
        <Text style={[type.footnote, { color: p.ink3, flex: 1 }]}>Tes tâches et ton agenda n'apparaissent jamais.</Text>
      </View>
      <Button label="Envoyer en story ou à un ami" icon="share" onPress={share} busy={busy} disabled={!streak?.current} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20, paddingTop: 20, gap: 16 },
  top: { flexDirection: "row", alignItems: "center" },
  title: { flex: 1, textAlign: "center" },
  preview: { flex: 1, alignItems: "center", justifyContent: "center" },
  frame: { borderRadius: 28, borderWidth: 1, overflow: "hidden" },
  option: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  note: { flexDirection: "row", alignItems: "center", gap: 8 },
});
