import { Text, View } from "react-native";
import { initials } from "../lib/format";
import { font, useTheme } from "../theme";

/** Rond au contour fin avec les initiales (Unbounded). Gris par défaut, cyan pour mettre quelqu'un en avant. */
export function Avatar({ name, size = 44, highlight = false }: { name: string; size?: number; highlight?: boolean }) {
  const p = useTheme();
  const c = highlight ? p.accent : p.neutral;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1.5,
        borderColor: c,
        backgroundColor: highlight ? p.accentSoft : p.neutralSoft,
        alignItems: "center",
        justifyContent: "center",
      }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Text style={{ color: c, fontFamily: font.display, fontSize: size * 0.36 }} maxFontSizeMultiplier={1}>
        {initials(name)}
      </Text>
    </View>
  );
}
