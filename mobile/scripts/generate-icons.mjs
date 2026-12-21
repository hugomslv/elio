// Génère l'icône, le splash et les icônes Android d'Elio : l'orbe cyan → violet sur fond noir (DA v2).
// C'est un logo provisoire, en attendant le choix de joe (composant ElioMark côté app).
// Usage : node scripts/generate-icons.mjs   (les PNG produits sont commités dans assets/)

import sharp from "sharp";
import { fileURLToPath } from "node:url";

const out = (name) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));

const BG = "#050608";
/** Dégradé de l'orbe (theme.ts, orbStops ; lib.py, orb()). */
const STOPS = [
  [0, "#F2FEFF"],
  [0.16, "#7FF3FF"],
  [0.34, "#3BE8FF"],
  [0.72, "#6A5CFF"],
  [1, "#22125A"],
];

const defs = `<defs>
  <radialGradient id="o" cx="0.34" cy="0.28" r="0.98" fx="0.34" fy="0.28">${STOPS.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</radialGradient>
  <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.3" stop-color="#14083C" stop-opacity="0"/><stop offset="1" stop-color="#14083C" stop-opacity="0.5"/></linearGradient>
</defs>`;

/** L'orbe, de rayon k × s/2, au centre. `mono` : silhouette pleine (icône monochrome Android). */
function orb(s, k, mono = false) {
  const r = (s / 2) * k;
  if (mono) return `<circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="black"/>`;
  return (
    `<g transform="translate(${s / 2 - r} ${s / 2 - r})"><svg width="${2 * r}" height="${2 * r}" viewBox="0 0 100 100">${defs}` +
    `<circle cx="50" cy="50" r="50" fill="url(#o)"/><circle cx="50" cy="50" r="50" fill="url(#s)"/></svg></g>`
  );
}

const svg = (s, body, { bg = true, corner = 0 } = {}) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">` +
      (bg ? `<rect width="${s}" height="${s}" rx="${corner}" fill="${BG}"/>` : "") +
      body +
      `</svg>`,
  );

const jobs = [
  // iOS arrondit lui-même les coins : fond plein, sans transparence.
  ["icon.png", svg(1024, orb(1024, 0.56))],
  // Splash : l'orbe seule, posée sur le fond noir défini dans app.json.
  ["splash-icon.png", svg(1024, orb(1024, 0.8), { bg: false })],
  // Android adaptatif : le motif doit tenir dans la zone sûre (66 %).
  ["android-icon-foreground.png", svg(1024, orb(1024, 0.5), { bg: false })],
  ["android-icon-background.png", svg(1024, "")],
  ["android-icon-monochrome.png", svg(1024, orb(1024, 0.5, true), { bg: false })],
  ["favicon.png", svg(48, orb(48, 0.8), { corner: 12 })],
];

for (const [name, data] of jobs) {
  await sharp(data).png().toFile(out(name));
  console.log("écrit", name);
}
