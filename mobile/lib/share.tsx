// Partage vers Elio depuis le bouton Partager d'iOS (ELIO-19).
// expo-share-intent a besoin d'un build de développement : dans Expo Go, le module n'est pas chargé
// et le partage est simplement inactif (le reste de l'app marche comme avant).

import Constants, { ExecutionEnvironment } from "expo-constants";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useRootNavigationState, useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Alert, Platform } from "react-native";
import { api } from "./api";
import { buildShareBody, JPEG_QUALITY, normalizeShare, resizeFor, type SharedContent, type SharedImage, type ShareResult } from "./shareLogic";

/** Le partage existe seulement dans un vrai build (développement ou App Store), pas dans Expo Go ni sur le web. */
export const SHARE_AVAILABLE = Platform.OS !== "web" && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

// Import protégé : dans Expo Go, on ne charge même pas le module natif.
const shareIntent: typeof import("expo-share-intent") | null = SHARE_AVAILABLE ? require("expo-share-intent") : null;

/** Fournisseur natif d'expo-share-intent, à placer tout en haut de l'app. Sans effet dans Expo Go. */
export function ShareIntentRoot({ children }: { children: ReactNode }) {
  if (!shareIntent) return <>{children}</>;
  const { ShareIntentProvider } = shareIntent;
  // resetOnBackground: false : un partage reçu avant la connexion attend qu'on soit connecté.
  return <ShareIntentProvider options={{ resetOnBackground: false }}>{children}</ShareIntentProvider>;
}

type PendingShare = { pending: SharedContent | null; setPending: (c: SharedContent | null) => void };
const PendingContext = createContext<PendingShare | null>(null);

/** Contenu partagé en attente d'être rangé, lu par l'écran /share. */
export function PendingShareProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<SharedContent | null>(null);
  const value = useMemo(() => ({ pending, setPending }), [pending]);
  return <PendingContext.Provider value={value}>{children}</PendingContext.Provider>;
}

export function usePendingShare(): PendingShare {
  const ctx = useContext(PendingContext);
  if (!ctx) throw new Error("usePendingShare doit être utilisé sous <PendingShareProvider>");
  return ctx;
}

// Contexte vide quand le module n'est pas chargé : le hook s'appelle toujours (SHARE_AVAILABLE ne change jamais).
const NO_SHARE = { hasShareIntent: false, shareIntent: { text: null, webUrl: null, files: null, type: null }, resetShareIntent: () => {} };
const useNativeShare = shareIntent ? shareIntent.useShareIntentContext : () => NO_SHARE;

/**
 * Quand un contenu arrive par le bouton Partager : on le garde, on vide la file native et on ouvre l'écran /share.
 * `enabled` vaut false tant que l'utilisateur n'est pas connecté ou fait l'introduction : le partage attend.
 */
export function useShareCapture(enabled: boolean) {
  const router = useRouter();
  const navReady = !!useRootNavigationState()?.key;
  const { hasShareIntent, shareIntent: intent, resetShareIntent } = useNativeShare();
  const { setPending } = usePendingShare();

  useEffect(() => {
    if (!enabled || !navReady || !hasShareIntent) return;
    const content = normalizeShare(intent);
    resetShareIntent();
    if (!content) {
      Alert.alert("Elio ne sait pas encore lire ça", "Partage-lui un message, une capture d'écran ou un lien.");
      return;
    }
    setPending(content);
    router.navigate("/share");
  }, [enabled, navReady, hasShareIntent, intent, resetShareIntent, setPending, router]);
}

/** Réduit une capture (HEIC compris) en JPEG léger et renvoie son base64. */
async function encodeImage(image: SharedImage): Promise<string> {
  const ctx = ImageManipulator.manipulate(image.uri);
  const size = resizeFor(image.width, image.height);
  if (size) ctx.resize(size);
  const rendered = await ctx.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY, base64: true });
  if (!saved.base64) throw new Error("Image illisible");
  return saved.base64;
}

/** Envoie le contenu partagé à Elio (POST /api/share). */
export function useSendShare() {
  return useCallback(async (content: SharedContent, note: string): Promise<ShareResult> => {
    const images = await Promise.all(content.images.map(encodeImage));
    return api.share(buildShareBody(content, note, images));
  }, []);
}
