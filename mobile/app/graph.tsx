// Graphe plein écran : personnes et notes reliées, façon Obsidian.
// Glisser pour se déplacer, pincer pour zoomer, toucher un nœud pour l'ouvrir.

import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, G, Line, RadialGradient, Rect, Stop, Text as SvgText } from "react-native-svg";
import { openLinked } from "../components/LinkedList";
import { EmptyState, ErrorBanner } from "../components/ui";
import { ApiError, api } from "../lib/api";
import { avatarColor, initials } from "../lib/format";
import { fitTransform, graphBounds, hitTest, layoutGraph, nodeRadius, zoomAt, type Transform } from "../lib/graphLayout";
import type { Graph } from "../lib/types";
import { raised, type, useTheme, type Palette } from "../theme";

/** À partir de ce zoom, toutes les notes affichent leur titre (avant : seulement les plus reliées). */
const NOTE_LABEL_ZOOM = 1.2;

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

function FloatingButton({ icon, label, onPress }: { icon: ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void }) {
  const p = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.fab, { backgroundColor: p.surface }, raised(p), pressed && { transform: [{ scale: 0.94 }] }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={20} color={p.ink} />
    </Pressable>
  );
}

/** Le dessin du graphe, mémorisé : seul le cadrage (transform) change pendant les gestes. */
const GraphDrawing = memo(function GraphDrawing({
  graph,
  positions,
  p,
  noteLabels,
}: {
  graph: Graph;
  positions: ReturnType<typeof layoutGraph>;
  p: Palette;
  noteLabels: boolean;
}) {
  const edges = useMemo(
    () =>
      graph.edges.map((e, i) => {
        const a = positions.get(e.from);
        const b = positions.get(e.to);
        if (!a || !b) return null;
        const relation = e.kind === "relation";
        return (
          <Line
            key={i}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke={relation ? p.accent : p.ink3}
            strokeOpacity={relation ? 0.4 : 0.35}
            strokeWidth={relation ? 1.2 : 0.9}
            strokeDasharray={relation ? "3 4" : undefined}
            strokeLinecap="round"
          />
        );
      }),
    [graph, positions, p],
  );

  const nodes = useMemo(
    () =>
      graph.nodes.map((n) => {
        const pos = positions.get(n.id);
        if (!pos) return null;
        const r = nodeRadius(n);
        if (n.type === "person") {
          return (
            <G key={n.id}>
              <Circle cx={pos.x} cy={pos.y} r={r + 4} fill={avatarColor(n.label)} fillOpacity={0.14} />
              <Circle cx={pos.x} cy={pos.y} r={r} fill={avatarColor(n.label)} />
              <SvgText
                x={pos.x}
                y={pos.y + r * 0.27}
                fontSize={r * 0.75}
                fontWeight="700"
                fill="white"
                textAnchor="middle"
              >
                {initials(n.label)}
              </SvgText>
            </G>
          );
        }
        return (
          <Circle
            key={n.id}
            cx={pos.x}
            cy={pos.y}
            r={r}
            fill={n.weight ? p.school : p.ink3}
            fillOpacity={n.weight ? 0.85 : 0.6}
          />
        );
      }),
    [graph, positions, p],
  );

  const labels = useMemo(
    () =>
      graph.nodes.map((n) => {
        const pos = positions.get(n.id);
        if (!pos) return null;
        const person = n.type === "person";
        if (!person && !noteLabels && n.weight < 3) return null;
        return (
          <SvgText
            key={n.id}
            x={pos.x}
            y={pos.y + nodeRadius(n) + (person ? 14 : 11)}
            fontSize={person ? 11 : 9}
            fontWeight={person ? "600" : "400"}
            fill={person ? p.ink : p.ink2}
            textAnchor="middle"
          >
            {clip(n.label, person ? 22 : 28)}
          </SvgText>
        );
      }),
    [graph, positions, p, noteLabels],
  );

  return (
    <>
      {edges}
      {nodes}
      {labels}
    </>
  );
});

export default function GraphScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const [graph, setGraph] = useState<Graph | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [t, setT] = useState<Transform | null>(null);

  const load = useCallback(async () => {
    try {
      setGraph(await api.graph());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger le graphe.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // La disposition est calculée juste après l'affichage (le chargement reste visible pendant le calcul),
  // et pas pendant le rendu : sur un gros graphe elle prend quelques centaines de millisecondes.
  const [positions, setPositions] = useState<ReturnType<typeof layoutGraph> | null>(null);
  useEffect(() => {
    if (!graph) return;
    const timer = setTimeout(() => setPositions(layoutGraph(graph.nodes, graph.edges)), 16);
    return () => clearTimeout(timer);
  }, [graph]);

  const fit = useCallback(() => {
    if (!graph || !positions || !size) return;
    // Place pour les boutons en haut et la légende en bas.
    const top = insets.top + 64;
    const bottom = insets.bottom + 80;
    const f = fitTransform(graphBounds(graph.nodes, positions), size.width, size.height - top - bottom, 32);
    setT({ ...f, y: f.y + top });
  }, [graph, positions, size, insets.top, insets.bottom]);

  useEffect(() => {
    if (!t) fit();
  }, [fit, t]);

  // Les gestes lisent les dernières valeurs par référence (leurs callbacks ne sont pas recréés à chaque image).
  const live = useRef({ graph, positions, t });
  live.current = { graph, positions, t };

  const pan = usePanGesture({
    runOnJS: true,
    onUpdate: (e) => setT((v) => v && { ...v, x: v.x + e.changeX, y: v.y + e.changeY }),
  });
  const pinch = usePinchGesture({
    runOnJS: true,
    onUpdate: (e) => setT((v) => v && zoomAt(v, e.scaleChange, { x: e.focalX, y: e.focalY })),
  });
  const tap = useTapGesture({
    runOnJS: true,
    // Un glissement qui commence sur un nœud déplace la vue, il ne l'ouvre pas.
    maxDistance: 10,
    onActivate: (e) => {
      const { graph: g, positions: pos, t: tr } = live.current;
      if (!g || !pos || !tr) return;
      const id = hitTest(g.nodes, pos, tr, { x: e.x, y: e.y });
      const node = id ? g.nodes.find((n) => n.id === id) : undefined;
      if (!node) return;
      Haptics.selectionAsync();
      openLinked(node);
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch, tap);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((s) => (s && s.width === width && s.height === height ? s : { width, height }));
  };

  const people = graph?.nodes.filter((n) => n.type === "person").length ?? 0;
  const notes = (graph?.nodes.length ?? 0) - people;
  const empty = graph && !graph.nodes.length;

  return (
    <View style={[styles.screen, { backgroundColor: p.bg }]}>
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} onLayout={onLayout} accessibilityLabel="Graphe de tes notes et de tes proches">
          {size ? (
            <Svg width={size.width} height={size.height}>
              <Defs>
                <RadialGradient id="halo" cx="50%" cy="45%" r="60%">
                  <Stop offset="0" stopColor={p.accent} stopOpacity={0.08} />
                  <Stop offset="1" stopColor={p.bg} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect width={size.width} height={size.height} fill="url(#halo)" />
              {graph && positions && t ? (
                <G transform={`translate(${t.x} ${t.y}) scale(${t.k})`}>
                  <GraphDrawing graph={graph} positions={positions} p={p} noteLabels={t.k >= NOTE_LABEL_ZOOM} />
                </G>
              ) : null}
            </Svg>
          ) : null}
        </View>
      </GestureDetector>

      <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <FloatingButton icon="chevron-back" label="Retour" onPress={() => router.back()} />
        <View style={[styles.titlePill, { backgroundColor: p.surface }, raised(p)]}>
          <Text style={[type.subhead, { color: p.ink }]}>Graphe</Text>
        </View>
        <FloatingButton icon="scan-outline" label="Recentrer" onPress={fit} />
      </View>

      {!error && (!graph || (!positions && graph.nodes.length > 0)) ? (
        <View style={[styles.center, { alignItems: "center" }]} pointerEvents="none">
          <ActivityIndicator color={p.ink3} />
        </View>
      ) : null}

      {error || empty ? (
        <View style={[styles.center, { paddingHorizontal: 24 }]} pointerEvents="box-none">
          {error ? <ErrorBanner message={error} onRetry={load} /> : null}
          {empty ? (
            <EmptyState
              icon="git-network-outline"
              title="Ton graphe est vide"
              body="Écris des notes et relie-les avec [[crochets]] : elles apparaîtront ici avec tes proches."
            />
          ) : null}
        </View>
      ) : null}

      {graph && !empty ? (
        <View style={[styles.legend, { bottom: insets.bottom + 16, backgroundColor: p.surface }, raised(p)]} pointerEvents="none">
          <View style={[styles.dot, { backgroundColor: p.accent }]} />
          <Text style={[type.footnote, { color: p.ink2 }]}>
            {people} personne{people > 1 ? "s" : ""}
          </Text>
          <View style={[styles.dot, styles.small, { backgroundColor: p.school }]} />
          <Text style={[type.footnote, { color: p.ink2 }]}>
            {notes} note{notes > 1 ? "s" : ""}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  fab: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  titlePill: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 99 },
  center: { ...StyleSheet.absoluteFill, justifyContent: "center" },
  legend: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
  },
  dot: { width: 10, height: 10, borderRadius: 5, marginLeft: 4 },
  small: { width: 7, height: 7, borderRadius: 3.5, marginLeft: 10 },
});
