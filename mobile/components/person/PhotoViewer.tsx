// Photo en plein écran, avec suppression (ELIO-27).

import { Ionicons } from "@expo/vector-icons";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type } from "../../theme";

type Props = { url: string | null; onClose: () => void; onDelete?: () => void };

export function PhotoViewer({ url, onClose, onDelete }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!url} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        {url ? <Image source={{ uri: url }} style={styles.image} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
        <View style={[styles.bar, { top: insets.top + 8 }]}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Fermer" style={styles.button}>
            <Ionicons name="close" size={22} color="white" />
          </Pressable>
          {onDelete ? (
            <Pressable onPress={onDelete} hitSlop={12} accessibilityRole="button" style={[styles.button, styles.delete]}>
              <Ionicons name="trash-outline" size={18} color="#FF6B6B" />
              <Text style={[type.footnote, { color: "#FF6B6B", fontWeight: "600" }]}>Supprimer</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.94)", justifyContent: "center" },
  image: { width: "100%", height: "80%" },
  bar: { position: "absolute", left: 16, right: 16, flexDirection: "row", justifyContent: "space-between" },
  button: { flexDirection: "row", alignItems: "center", gap: 6, padding: 8, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.12)" },
  delete: { paddingHorizontal: 12 },
});
