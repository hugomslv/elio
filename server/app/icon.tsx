import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

/** Icône : trois créneaux qui se rangent, sur fond corail. */
export function Mark({ s }: { s: number }) {
  const bar = (w: number, o: number) => (
    <div style={{ width: w * s, height: 0.1 * s, borderRadius: 0.05 * s, background: "white", opacity: o }} />
  );
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: "linear-gradient(145deg, #f0693f 0%, #d9462a 100%)",
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "center",
        gap: 0.07 * s,
        paddingLeft: 0.24 * s,
      }}
    >
      {bar(0.34, 0.55)}
      {bar(0.52, 1)}
      {bar(0.26, 0.55)}
    </div>
  );
}

export default function Icon() {
  return new ImageResponse(<Mark s={512} />, size);
}
