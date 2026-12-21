// Génère l'icône, le splash et les icônes Android d'Elio : la mascotte (logo C « En orbite », choisi par joe)
// sur fond noir (DA v2). Mêmes formes que components/ElioMascot.tsx et buddy() de elio-design/gen/lib.py.
// Usage : node scripts/generate-icons.mjs   (les PNG produits sont commités dans assets/)

import sharp from "sharp";
import { fileURLToPath } from "node:url";

const out = (name) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));

const BG = "#050608";
const CYAN = "#3BE8FF";
const EYE = "#06121C";

const defs = `<defs>
  <radialGradient id="b" cx="32" cy="26" r="100.5" fx="32" fy="26" gradientUnits="userSpaceOnUse">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset="0.1" stop-color="#B9F8FF"/><stop offset="0.32" stop-color="${CYAN}"/>
    <stop offset="0.62" stop-color="#4F7BFF"/><stop offset="1" stop-color="#2A1A7A"/>
  </radialGradient>
  <radialGradient id="s" cx="42" cy="40" r="62" fx="42" fy="40" gradientUnits="userSpaceOnUse">
    <stop offset="0.7" stop-color="#1E0A5A" stop-opacity="0"/><stop offset="1" stop-color="#1E0A5A" stop-opacity="0.55"/>
  </radialGradient>
  <radialGradient id="h" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff" stop-opacity="0.75"/><stop offset="0.7" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <radialGradient id="g" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="${CYAN}" stop-opacity="0.24"/><stop offset="0.45" stop-color="${CYAN}" stop-opacity="0.16"/><stop offset="0.8" stop-color="${CYAN}" stop-opacity="0"/>
  </radialGradient>
</defs>`;

/** Yeux « repos » (lib.py, buddy(), pote), dans le repère 100 de la bille. */
const EYES =
  `<rect x="33" y="36" width="9" height="20" rx="4.5" fill="${EYE}"/><rect x="55" y="36" width="9" height="20" rx="4.5" fill="${EYE}"/>` +
  `<circle cx="36" cy="40" r="2" fill="#fff" opacity=".9"/><circle cx="58" cy="40" r="2" fill="#fff" opacity=".9"/>`;

/** L'anneau occupe 156 % de la bille, incliné de -18° ; on le dessine dans le repère 100 de la bille. */
const ring = (front, color) => {
  const k = 1.56;
  const o = 50 - 50 * k;
  const inner = front
    ? `<path d="M3 50 A47 13 0 0 0 97 50" fill="none" stroke="${color}" stroke-width="1.6"/><circle cx="88" cy="57" r="2.6" fill="${color}"/>`
    : `<ellipse cx="50" cy="50" rx="47" ry="13" fill="none" stroke="${color}" stroke-width="1.2"/>`;
  return `<g transform="rotate(-18 50 50) translate(${o} ${o}) scale(${k})">${inner}</g>`;
};

/** La mascotte, bille de diamètre k × s, centrée. `mono` : silhouette pleine (icône monochrome Android). */
function mascot(s, k, { mono = false, halo = true } = {}) {
  const d = s * k;
  const body = mono
    ? `<mask id="m"><rect x="-50" y="-50" width="200" height="200" fill="white"/>${EYES.replaceAll(EYE, "black").replaceAll("#fff", "white").replace(/<circle[^>]*>/g, "")}</mask>` +
      `${ring(false, "black")}<circle cx="50" cy="50" r="50" fill="black" mask="url(#m)"/>${ring(true, "black")}`
    : (halo ? `<circle cx="50" cy="62" r="100" fill="url(#g)"/>` : "") +
      `${ring(false, "rgba(59,232,255,0.35)")}` +
      `<circle cx="50" cy="50" r="50" fill="url(#b)"/><circle cx="50" cy="50" r="50" fill="url(#s)"/>` +
      `<circle cx="50" cy="50" r="49.6" fill="none" stroke="#fff" stroke-opacity="0.22" stroke-width="0.5"/>` +
      `<ellipse cx="35" cy="20" rx="17" ry="10" fill="url(#h)" transform="rotate(-24 35 20)"/>` +
      EYES +
      ring(true, CYAN);
  return `<g transform="translate(${(s - d) / 2} ${(s - d) / 2}) scale(${d / 100})">${body}</g>`;
}

const svg = (s, body, { bg = true, corner = 0 } = {}) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">${defs}` +
      (bg ? `<rect width="${s}" height="${s}" rx="${corner}" fill="${BG}"/>` : "") +
      body +
      `</svg>`,
  );

const jobs = [
  // iOS arrondit lui-même les coins : fond plein, sans transparence. L'anneau (156 %) tient dans le carré.
  ["icon.png", svg(1024, mascot(1024, 0.5))],
  // Splash : la mascotte seule, posée sur le fond noir défini dans app.json.
  ["splash-icon.png", svg(1024, mascot(1024, 0.6), { bg: false })],
  // Android adaptatif : le motif, anneau compris, doit tenir dans la zone sûre (66 %).
  ["android-icon-foreground.png", svg(1024, mascot(1024, 0.4, { halo: false }), { bg: false })],
  ["android-icon-background.png", svg(1024, "")],
  ["android-icon-monochrome.png", svg(1024, mascot(1024, 0.4, { mono: true }), { bg: false })],
  // Favicon minuscule : sans anneau, comme sur la planche en petite taille.
  ["favicon.png", Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">${defs}<rect width="48" height="48" rx="12" fill="${BG}"/>` +
      `<g transform="translate(6 6) scale(0.36)"><circle cx="50" cy="50" r="50" fill="url(#b)"/><circle cx="50" cy="50" r="50" fill="url(#s)"/>${EYES}</g></svg>`,
  )],
];

for (const [name, data] of jobs) {
  await sharp(data).png().toFile(out(name));
  console.log("écrit", name);
}
