import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Elio, une petite planète bleue avec des yeux : dis ta semaine, Elio la range.";

const eye = { position: "absolute", top: 137, width: 34, height: 76, borderRadius: 17, background: "#06121c", display: "flex" } as const;
const glint = { position: "absolute", left: 5, top: 9, width: 15, height: 15, borderRadius: 8, background: "white" } as const;

/** Image d'aperçu quand on partage le site : Elio et sa promesse. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 90, padding: "0 90px 0 110px", background: "#050608", color: "#f2f5fa" }}>
        <div
          style={{
            position: "relative", display: "flex", flexShrink: 0, width: 380, height: 380, borderRadius: 190,
            background: "radial-gradient(circle at 32% 26%, #ffffff 0%, #b9f8ff 10%, #3be8ff 32%, #4f7bff 62%, #2a1a7a 100%)",
          }}
        >
          <div style={{ ...eye, left: 125 }}>
            <div style={glint} />
          </div>
          <div style={{ ...eye, left: 209 }}>
            <div style={glint} />
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 78, lineHeight: 1.1, letterSpacing: -3 }}>
            <span>Dis ta semaine.</span>
            <span style={{ color: "#3be8ff" }}>Elio la range.</span>
          </div>
          <div style={{ fontSize: 32, color: "#a3abba" }}>L&apos;assistant agenda sur iPhone</div>
        </div>
      </div>
    ),
    size,
  );
}
