// Photo de profil d'une fiche, cerclée de cyan comme sur la planche : la photo si elle existe, sinon les initiales.
// Un tap pour la changer (ELIO-27) ; pas de pastille appareil photo, seulement un indicateur pendant l'envoi.

import { ActionSheetIOS, ActivityIndicator, Alert, Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../../theme";
import { Avatar } from "../Avatar";
import type { PhotosState } from "./usePersonPhotos";

type Props = { name: string; size?: number; state: PhotosState };

export function PersonAvatar({ name, size = 88, state }: Props) {
  const p = useTheme();
  const { avatar } = state.photos;

  const choose = () => {
    const change = () => void state.add("avatar");
    if (!avatar) return change();
    const remove = () => void state.remove(avatar);
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ["Changer la photo", "Retirer la photo", "Annuler"], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
        (i) => (i === 0 ? change() : i === 1 ? remove() : undefined),
      );
    } else {
      Alert.alert("Photo de profil", undefined, [
        { text: "Changer la photo", onPress: change },
        { text: "Retirer la photo", style: "destructive", onPress: remove },
        { text: "Annuler", style: "cancel" },
      ]);
    }
  };

  return (
    <Pressable onPress={choose} accessibilityRole="button" accessibilityLabel={avatar ? "Changer la photo de profil" : "Ajouter une photo de profil"}>
      {avatar ? (
        <Image
          source={{ uri: avatar.url }}
          style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: p.accent }}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Avatar name={name} size={size} highlight />
      )}
      {state.uploading === "avatar" ? (
        <View style={[styles.busy, { borderRadius: size / 2 }]}>
          <ActivityIndicator size="small" color={p.accent} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  busy: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(5, 6, 8, 0.6)" },
});
