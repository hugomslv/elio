// Briques visuelles de « Souvenirs et inspi » (maquette « Person v2 ») : la case carrée de la grille
// et la carte étiquetée (TIKTOK, IDÉE…).

import type { ReactNode } from "react";
import { type AccessibilityActionEvent, ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { plainMentions } from "../../lib/personMediaLogic";
import { font, glass, useTheme } from "../../theme";

/**
 * Le retrait par appui long, rendu aussi accessible à VoiceOver : une action « Retirer » (balayage vertical)
 * et l'appui long (double tap maintenu) annoncé dans l'indice.
 */
function removeAction(run: (() => void) | undefined, label: string) {
  if (!run) return {};
  return {
    accessibilityHint: `Appui long pour ${label.toLowerCase()}`,
    accessibilityActions: [{ name: "longpress", label }],
    onAccessibilityAction: (e: AccessibilityActionEvent) => {
      if (e.nativeEvent.actionName === "longpress") run();
    },
  };
}

/** Case carrée de la grille : une photo (ou rien) et une petite légende en bas à gauche. */
export function Tile({
  size,
  url,
  label,
  busy,
  onPress,
  onLongPress,
  accessibilityLabel,
}: {
  size: number;
  url?: string | null;
  label?: string | null;
  busy?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel: string;
}) {
  const p = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={400}
      disabled={!onPress && !onLongPress}
      style={({ pressed }) => [styles.tile, { width: size, height: size }, pressed && { opacity: 0.7 }]}
      accessibilityRole={url ? "imagebutton" : "button"}
      accessibilityLabel={accessibilityLabel}
      {...removeAction(onLongPress, "Supprimer")}
    >
      {url ? <Image source={{ uri: url }} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors /> : null}
      {busy ? <ActivityIndicator style={styles.busy} size="small" color={p.accent} /> : null}
      {label ? (
        <View style={url ? styles.band : null}>
          <Text style={[styles.label, { color: url ? p.ink : p.ink3 }]} numberOfLines={2}>
            {plainMentions(label)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Carte d'inspi : une étiquette cyan en capitales (TIKTOK, IDÉE…) et une ligne de texte. */
export function TagCard({
  tag,
  width,
  link,
  onPress,
  onLongPress,
  accessibilityLabel,
  children,
}: {
  tag: string;
  width: number;
  /** La carte ouvre une adresse (annoncée comme lien) ; sinon c'est un bouton. */
  link?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel: string;
  children: ReactNode;
}) {
  const p = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={400}
      style={({ pressed }) => [styles.card, glass(p), { width }, pressed && { opacity: 0.7 }]}
      accessibilityRole={link ? "link" : "button"}
      accessibilityLabel={accessibilityLabel}
      {...removeAction(onLongPress, "Retirer")}
    >
      <Text style={[styles.tag, { color: p.accent }]} numberOfLines={1}>
        {tag}
      </Text>
      <Text style={[styles.cardText, { color: p.ink }]} numberOfLines={3}>
        {children}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    justifyContent: "flex-end",
  },
  busy: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  band: { backgroundColor: "rgba(5, 6, 8, 0.55)" },
  label: { fontFamily: font.medium, fontSize: 11, lineHeight: 13, padding: 8 },
  card: { gap: 6, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16 },
  tag: { fontFamily: font.mono, fontSize: 10.5, letterSpacing: 1.05 },
  cardText: { fontFamily: font.medium, fontSize: 13.5, lineHeight: 17.5 },
});
