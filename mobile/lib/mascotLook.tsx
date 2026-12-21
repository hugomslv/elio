// Contexte global léger pour le regard d'Elio : le dernier toucher sur l'écran, gardé dans une valeur
// partagée Reanimated (lue sur le fil d'animation, sans rendu React). La racine de l'app écoute les
// touchers en phase de capture et renvoie toujours false : elle ne vole jamais le geste aux écrans.

import type { ReactNode } from "react";
import { StyleSheet, View, type GestureResponderEvent } from "react-native";
import { makeMutable } from "react-native-reanimated";

export type Touch = { x: number; y: number; active: boolean };

/** Dernier toucher, en coordonnées d'écran. `active` repasse à false peu après la fin du geste. */
export const lastTouch = makeMutable<Touch>({ x: 0, y: 0, active: false });

/** Après ce délai sans toucher, Elio arrête de suivre le doigt. */
const RELEASE_MS = 1800;
let release: ReturnType<typeof setTimeout> | undefined;

function record(e: GestureResponderEvent): false {
  const { pageX, pageY } = e.nativeEvent;
  lastTouch.value = { x: pageX, y: pageY, active: true };
  clearTimeout(release);
  release = setTimeout(() => {
    lastTouch.value = { ...lastTouch.value, active: false };
  }, RELEASE_MS);
  return false;
}

/** À poser une fois, autour de toute l'app. */
export function MascotLookRoot({ children }: { children: ReactNode }) {
  return (
    <View style={styles.fill} onStartShouldSetResponderCapture={record} onMoveShouldSetResponderCapture={record}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
