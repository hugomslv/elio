import { Text, View } from "react-native";
import { avatarColor, initials } from "../lib/format";

/** Rond coloré avec les initiales ; la couleur dépend du nom. */
export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: avatarColor(name),
        alignItems: "center",
        justifyContent: "center",
      }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Text style={{ color: "white", fontWeight: "700", fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
  );
}
