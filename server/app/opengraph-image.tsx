import { ImageResponse } from "next/og";
import { Mark } from "./icon";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Elio : parle, Elio s'occupe du reste.";

/** Image d'aperçu quand on partage le site. Provisoire : à refaire avec le design validé. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 44, padding: 96, background: "#f5f2ec", color: "#1c1a17" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28, fontSize: 56 }}>
          <div style={{ width: 104, height: 104, display: "flex", borderRadius: 29, overflow: "hidden" }}>
            <Mark s={104} />
          </div>
          Elio
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 92, lineHeight: 1.1, letterSpacing: -3 }}>
          <span>Parle.</span>
          <span style={{ color: "#e8572f" }}>Elio s&apos;occupe du reste.</span>
        </div>
      </div>
    ),
    size,
  );
}
