// Génère l'icône, le splash et les icônes Android d'Elio (trois barres blanches sur fond corail).
// Usage : node scripts/generate-icons.mjs   (les PNG produits sont commités dans assets/)

import sharp from "sharp";
import { fileURLToPath } from "node:url";

const out = (name) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));

/** Les trois créneaux de server/app/icon.tsx, mis à l'échelle `k` autour du centre. */
function bars(s, k = 1, color = "white") {
  const h = 0.1 * s * k;
  const gap = 0.07 * s * k;
  const total = 3 * h + 2 * gap;
  // Le groupe est calé à gauche dans l'icône d'origine (marge 24 %) ; on le centre visuellement.
  const x = s / 2 - 0.26 * s * k;
  const top = (s - total) / 2;
  const rows = [
    [0.34, 0.55],
    [0.52, 1],
    [0.26, 0.55],
  ];
  return rows
    .map(
      ([w, o], i) =>
        `<rect x="${x}" y="${top + i * (h + gap)}" width="${w * s * k}" height="${h}" rx="${h / 2}" fill="${color}" fill-opacity="${o}"/>`,
    )
    .join("");
}

const gradient = `<defs><linearGradient id="g" x1="0.15" y1="0" x2="0.85" y2="1">
  <stop offset="0" stop-color="#f0693f"/><stop offset="1" stop-color="#d9462a"/></linearGradient></defs>`;

const svg = (s, body, { bg = true, corner = 0 } = {}) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">${gradient}` +
      (bg ? `<rect width="${s}" height="${s}" rx="${corner}" fill="url(#g)"/>` : "") +
      body +
      `</svg>`,
  );

const jobs = [
  // iOS arrondit lui-même les coins : fond plein, sans transparence.
  ["icon.png", svg(1024, bars(1024))],
  // Splash : le logo seul, posé sur le fond corail défini dans app.json.
  ["splash-icon.png", svg(1024, bars(1024, 0.9), { bg: false })],
  // Android adaptatif : le motif doit tenir dans la zone sûre (66 %).
  ["android-icon-foreground.png", svg(1024, bars(1024, 0.62), { bg: false })],
  ["android-icon-background.png", svg(1024, "")],
  ["android-icon-monochrome.png", svg(1024, bars(1024, 0.62, "black"), { bg: false })],
  ["favicon.png", svg(48, bars(48), { corner: 12 })],
];

for (const [name, data] of jobs) {
  await sharp(data).png().toFile(out(name));
  console.log("écrit", name);
}
