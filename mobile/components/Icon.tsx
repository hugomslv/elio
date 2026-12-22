// Icônes au trait des maquettes v2 (elio-design/gen/lib.py), dessinées en SVG.

import { memo } from "react";
import { SvgXml } from "react-native-svg";

const PATHS = {
  sun: "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4\"/>",
  cal: "<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"3\"/><path d=\"M3 10h18M8 3v4M16 3v4\"/>",
  mic: "<rect x=\"9\" y=\"3\" width=\"6\" height=\"11\" rx=\"3\"/><path d=\"M5 11a7 7 0 0 0 14 0M12 18v3\"/>",
  people: "<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5\"/><circle cx=\"17\" cy=\"9\" r=\"2.5\"/><path d=\"M16.5 14.5c2.6.2 4.4 2 5 5\"/>",
  note: "<path d=\"M6 3h9l4 4v14H6z\"/><path d=\"M14 3v5h5M9 13h7M9 17h5\"/>",
  gear: "<circle cx=\"12\" cy=\"12\" r=\"3\"/><circle cx=\"12\" cy=\"12\" r=\"7\"/><path d=\"M12 2v3M12 19v3M2 12h3M19 12h3\"/>",
  check: "<path d=\"M5 12.5l4.5 4.5L19 7.5\"/>",
  mail: "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"3\"/><path d=\"M3.5 7l8.5 6 8.5-6\"/>",
  box: "<path d=\"M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z\"/><path d=\"M3 7.5l9 4.5 9-4.5M12 12v9\"/>",
  chev: "<path d=\"M9 6l6 6-6 6\"/>",
  back: "<path d=\"M15 6l-6 6 6 6\"/>",
  plus: "<path d=\"M12 5v14M5 12h14\"/>",
  search: "<circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"M20 20l-3.5-3.5\"/>",
  gift: "<rect x=\"3\" y=\"8\" width=\"18\" height=\"5\" rx=\"1\"/><path d=\"M5 13v8h14v-8M12 8v13M12 8c-2-4-6-4-6-1.5S10 8 12 8zM12 8c2-4 6-4 6-1.5S14 8 12 8z\"/>",
  graph: "<circle cx=\"6\" cy=\"6\" r=\"2.5\"/><circle cx=\"18\" cy=\"8\" r=\"2.5\"/><circle cx=\"10\" cy=\"18\" r=\"2.5\"/><path d=\"M8.4 6.4l7.1 1.2M6.9 8.4l2.2 7.2M16.5 10.1l-5 6\"/>",
  kbd: "<rect x=\"2\" y=\"6\" width=\"20\" height=\"13\" rx=\"3\"/><path d=\"M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 15h10\"/>",
  spark: "<path d=\"M12 3l1.8 5.4L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.6z\"/>",
  shift: "<path d=\"M4 12h14M13 6l6 6-6 6\"/>",
  bell: "<path d=\"M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0\"/>",
  link: "<path d=\"M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1\"/>",
  x: "<path d=\"M6 6l12 12M18 6L6 18\"/>",
  stop: "<rect x=\"7\" y=\"7\" width=\"10\" height=\"10\" rx=\"2\"/>",
  clock: "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>",
  moon: "<path d=\"M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z\"/>",
  send: "<path d=\"M4 12l16-8-6 16-2.5-6.5z\"/>",
  lock: "<rect x=\"5\" y=\"11\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 11V8a4 4 0 0 1 8 0v3\"/>",
  // Complément au même trait, pour les actions absentes des maquettes.
  trash: "<path d=\"M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3\"/>",
  copy: "<rect x=\"8\" y=\"8\" width=\"12\" height=\"12\" rx=\"2.5\"/><path d=\"M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2\"/>",
  up: "<path d=\"M12 19V5M6 11l6-6 6 6\"/>",
  down: "<path d=\"M6 9l6 6 6-6\"/>",
  scan: "<path d=\"M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4\"/>",
  logout: "<path d=\"M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10\"/>",
  alert: "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7.5v5.5M12 16.5h.01\"/>",
  share: "<path d=\"M12 15V4M8 7.5L12 3.5l4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7\"/>",
  minus: "<path d=\"M5 12h14\"/>",
  school: "<path d=\"M2 9l10-5 10 5-10 5z\"/><path d=\"M6 11v5c2 2 10 2 12 0v-5\"/>",
  camera: "<path d=\"M4 8h3l2-3h6l2 3h3v11H4z\"/><circle cx=\"12\" cy=\"13\" r=\"3.5\"/>",
  user: "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 21c1-4 4-6 8-6s7 2 8 6\"/>",
} as const;

export type IconName = keyof typeof PATHS;

/** Une icône au trait (24 × 24), à la couleur donnée. Décorative : la lecture d'écran l'ignore. */
export const Icon = memo(function Icon({
  name,
  size = 20,
  color,
  strokeWidth = 1.8,
  style,
}: {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
  style?: object;
}) {
  const xml =
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${strokeWidth}" ` +
    `stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
  return (
    <SvgXml
      xml={xml}
      width={size}
      height={size}
      style={style}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
});
