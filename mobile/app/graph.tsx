// Graphe (maquette v2) : personnes et notes reliées, rassemblées en groupes titrés (Personnes, École, Projets)
// avec des filtres. Glisser pour se déplacer, pincer pour zoomer ; toucher un nœud le choisit,
// et la carte du bas l'ouvre.

import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, G, Line, Text as SvgText } from "react-native-svg";
import { Avatar } from "../components/Avatar";
import { Icon } from "../components/Icon";
import { openLinked } from "../components/LinkedList";
import { Button, Card, EmptyState, ErrorBanner, Eyebrow, FilterChips, IconButton, Title } from "../components/ui";
import { ElioMascot } from "../components/ElioMascot";
import { ApiError, api } from "../lib/api";
import { fitTransform, graphBounds, hitTest, LABEL_DROP, LABEL_SIZE, labelWidth, layoutGraph, nodeRadius, zoomAt, type Point, type Transform } from "../lib/graphLayout";
import { useNotes } from "../lib/notes";
import {
  filterGraphByGroup,
  graphCountLabel,
  graphFilterOptions,
  graphGroups,
  groupAnchor,
  groupTitlePositions,
  GROUP_TITLES,
  nodeStats,
  nodeStatsLabel,
  type GraphGroup,
  type GraphGroupFilter,
} from "../lib/notesView";
import type { Graph, GraphNode } from "../lib/types";
import { font, type, useTheme, type Palette } from "../theme";

/** À partir de ce zoom, toutes les notes affichent leur titre (avant : seulement les plus reliées). */
const NOTE_LABEL_ZOOM = 1.2;

/** Marge autour du graphe cadré, noms compris. */
const FIT_MARGIN = 24;

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Nom écrit sous un nœud ; null pour une note peu reliée tant qu'on n'a pas zoomé. */
function nodeLabel(n: GraphNode, allNotes: boolean): string | null {
  if (n.type === "person") return clip(n.label, 22);
  return allNotes || n.weight >= 2 ? clip(n.label, 26) : null;
}

/** Couleur d'un nœud : cyan pour les projets, violet pour l'école, gris pour les personnes et le reste. */
function groupColor(group: GraphGroup | undefined, p: Palette): string {
  return group === "school" ? p.school : group === "projects" ? p.accent : p.neutral;
}

/** Le dessin du graphe, mémorisé : seul le cadrage (transform) change pendant les gestes. */
const GraphDrawing = memo(function GraphDrawing({
  graph,
  positions,
  groups,
  selected,
  p,
  noteLabels,
  left,
}: {
  graph: Graph;
  positions: Map<string, Point>;
  groups: Map<string, GraphGroup>;
  selected: string | null;
  p: Palette;
  noteLabels: boolean;
  /** Bord gauche du graphe cadré. */
  left: number;
}) {
  const edges = graph.edges.map((e, i) => {
    const a = positions.get(e.from);
    const b = positions.get(e.to);
    if (!a || !b) return null;
    const lit = selected !== null && (e.from === selected || e.to === selected);
    return (
      <Line
        key={i}
        x1={a.x}
        y1={a.y}
        x2={b.x}
        y2={b.y}
        stroke={lit ? p.accent : "#FFFFFF"}
        strokeOpacity={lit ? 0.5 : 0.14}
        strokeWidth={1.2}
        strokeLinecap="round"
      />
    );
  });

  const nodes = graph.nodes.map((n) => {
    const pos = positions.get(n.id);
    if (!pos) return null;
    const r = nodeRadius(n);
    return (
      <G key={n.id}>
        {n.id === selected ? <Circle cx={pos.x} cy={pos.y} r={r + 7} fill="none" stroke={p.accent} strokeWidth={1.5} /> : null}
        <Circle cx={pos.x} cy={pos.y} r={r} fill={groupColor(groups.get(n.id), p)} />
      </G>
    );
  });

  const labels = graph.nodes.map((n) => {
    const pos = positions.get(n.id);
    if (!pos) return null;
    const sel = n.id === selected;
    const label = nodeLabel(n, noteLabels || sel);
    if (!label) return null;
    const r = nodeRadius(n);
    // Trop près du bord gauche du graphe, le nom du nœud choisi passe à droite de l'anneau.
    const right = sel && pos.x - r - 14 - labelWidth(label) < left;
    return (
      <SvgText
        key={n.id}
        // Le nœud choisi a son nom à gauche de l'anneau, les autres sous le point (maquette).
        x={sel ? (right ? pos.x + r + 14 : pos.x - r - 14) : pos.x}
        y={sel ? pos.y + 4 : pos.y + r + LABEL_DROP}
        fontSize={LABEL_SIZE}
        fontFamily={sel ? font.semibold : font.medium}
        fill={sel ? p.ink : p.ink2}
        textAnchor={sel ? (right ? "start" : "end") : "middle"}
      >
        {label}
      </SvgText>
    );
  });

  const titles = groupTitlePositions(graph.nodes, positions, groups).map((t) => (
    <SvgText key={t.group} x={t.x} y={t.y} fontSize={10.5} fontFamily={font.mono} fill={p.ink3} letterSpacing={1.5}>
      {GROUP_TITLES[t.group].toLocaleUpperCase("fr")}
    </SvgText>
  ));

  return (
    <>
      {titles}
      {edges}
      {nodes}
      {labels}
    </>
  );
});

export default function GraphScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { notes, refresh: refreshNotes } = useNotes();
  const [graph, setGraph] = useState<Graph | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [t, setT] = useState<Transform | null>(null);
  const [filter, setFilter] = useState<GraphGroupFilter>("all");
  const [selected, setSelected] = useState<string | null>(null);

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
    // Les tags des notes rangent les nœuds dans les groupes École et Projets.
    if (!notes) refreshNotes();
  }, [load]);

  const groups = useMemo(() => {
    const tags = new Map((notes ?? []).map((n) => [n.id, n.tags]));
    return graph ? graphGroups(graph.nodes, tags) : new Map<string, GraphGroup>();
  }, [graph, notes]);
  // La disposition ne se refait que si un nœud change vraiment de groupe (pas à chaque mise à jour des notes).
  const groupsKey = [...groups.values()].join(",");

  // La disposition est calculée juste après l'affichage (le chargement reste visible pendant le calcul),
  // et pas pendant le rendu : sur un gros graphe elle prend quelques centaines de millisecondes.
  // Chaque groupe est attiré vers son coin, comme sur la maquette.
  const [positions, setPositions] = useState<Map<string, Point> | null>(null);
  useEffect(() => {
    if (!graph) return;
    const timer = setTimeout(() => {
      const spread = 60 + Math.sqrt(graph.nodes.length) * 22;
      const anchors = new Map(graph.nodes.map((n) => [n.id, groupAnchor(groups.get(n.id) ?? "other", spread)]));
      setPositions(layoutGraph(graph.nodes, graph.edges, { anchors }));
    }, 16);
    return () => clearTimeout(timer);
    // groups est lu via groupsKey : même répartition, même disposition.
  }, [graph, groupsKey]);

  // Place pour l'en-tête et les filtres en haut, et pour la carte du nœud choisi en bas.
  const top = insets.top + 150;
  const bottom = insets.bottom + 110;
  const fit = useCallback(() => {
    if (!graph || !positions || !size) return;
    // Le cadre compte les noms, sinon ceux du bord sont coupés ; ceux de toutes les notes si le zoom obtenu les affiche.
    const frame = (allNotes: boolean) =>
      fitTransform(graphBounds(graph.nodes, positions, (n) => nodeLabel(n, allNotes)), size.width, size.height - top - bottom, FIT_MARGIN);
    const f = frame(false);
    const fitted = f.k >= NOTE_LABEL_ZOOM ? frame(true) : f;
    setT({ ...fitted, y: fitted.y + top });
  }, [graph, positions, size, top, bottom]);
  const left = useMemo(
    () => (graph && positions ? graphBounds(graph.nodes, positions, (n) => nodeLabel(n, false)).minX : 0),
    [graph, positions],
  );

  // Recadre quand la disposition change (premier calcul, ou groupes connus après le chargement des notes).
  useEffect(() => {
    fit();
  }, [fit]);

  // Filtre par groupe : la disposition reste celle du graphe entier, rien ne bouge.
  const shown = useMemo(() => (graph ? filterGraphByGroup(graph, groups, filter) : null), [graph, groups, filter]);
  const choose = (f: GraphGroupFilter) => {
    setFilter(f);
    setSelected(null);
  };

  // Les gestes lisent les dernières valeurs par référence (leurs callbacks ne sont pas recréés à chaque image).
  const live = useRef({ graph: shown, positions, t });
  live.current = { graph: shown, positions, t };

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
    // Un glissement qui commence sur un nœud déplace la vue, il ne le choisit pas.
    maxDistance: 10,
    onActivate: (e) => {
      const { graph: g, positions: pos, t: tr } = live.current;
      if (!g || !pos || !tr) return;
      const id = hitTest(g.nodes, pos, tr, { x: e.x, y: e.y });
      if (id) Haptics.selectionAsync();
      setSelected(id);
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch, tap);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((s) => (s && s.width === width && s.height === height ? s : { width, height }));
  };

  const empty = graph && !graph.nodes.length;
  const node = selected && shown ? shown.nodes.find((n) => n.id === selected) : undefined;

  return (
    <View style={[styles.screen, { backgroundColor: p.bg }]}>
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} onLayout={onLayout} accessibilityLabel="Graphe de tes notes et de tes proches, groupé par personnes, école et projets">
          {size ? (
            <Svg width={size.width} height={size.height}>
              {shown && positions && t ? (
                <G transform={`translate(${t.x} ${t.y}) scale(${t.k})`}>
                  <GraphDrawing graph={shown} positions={positions} groups={groups} selected={selected} p={p} noteLabels={t.k >= NOTE_LABEL_ZOOM} left={left} />
                </G>
              ) : null}
            </Svg>
          ) : null}
        </View>
      </GestureDetector>

      <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <View style={styles.header} pointerEvents="box-none">
          <IconButton icon="back" label="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace("/notes"))} />
          <View style={styles.headerText} pointerEvents="none">
            {graph && !empty ? <Eyebrow>{graphCountLabel(graph)}</Eyebrow> : null}
            <Title size={26}>Graphe</Title>
          </View>
          {graph && !empty ? <IconButton icon="scan" label="Recentrer" onPress={fit} /> : null}
        </View>
        {graph && !empty ? (
          <View style={styles.filters} pointerEvents="box-none">
            <FilterChips options={graphFilterOptions(groups)} value={filter} onChange={choose} />
          </View>
        ) : null}
      </View>

      {!error && (!graph || (!positions && graph.nodes.length > 0)) ? (
        <View style={[styles.center, { alignItems: "center" }]} pointerEvents="none">
          <ElioMascot size={64} mood="reflechit" />
        </View>
      ) : null}

      {error || empty ? (
        <View style={[styles.center, { paddingHorizontal: 24 }]} pointerEvents="box-none">
          {error ? <ErrorBanner message={error} onRetry={load} /> : null}
          {empty ? (
            <EmptyState
              icon="graph"
              title="Ton graphe est vide"
              body="Dicte des notes qui parlent de tes proches : Elio les relie, et elles apparaissent ici."
            />
          ) : null}
        </View>
      ) : null}

      {node && shown ? (
        <View style={[styles.bottom, { bottom: insets.bottom + 16 }]} pointerEvents="box-none">
          <Card style={styles.selection}>
            {node.type === "person" ? (
              <Avatar name={node.label} size={44} highlight />
            ) : (
              <View style={[styles.noteIcon, { borderColor: groupColor(groups.get(node.id), p) }]}>
                <Icon name="note" size={20} color={groupColor(groups.get(node.id), p)} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={[type.headline, { color: p.ink }]} numberOfLines={1}>
                {node.label}
              </Text>
              <Text style={[type.footnote, { color: p.ink3, fontSize: 12.5 }]}>{nodeStatsLabel(nodeStats(graph ?? shown, node.id))}</Text>
            </View>
            <Button
              label="Ouvrir"
              kind="glass"
              small
              onPress={() => openLinked(node)}
              accessibilityLabel={node.type === "person" ? `Ouvrir la fiche de ${node.label}` : `Ouvrir la note ${node.label}`}
            />
          </Card>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { position: "absolute", left: 20, right: 20, top: 0, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 14 },
  headerText: { flex: 1, gap: 8 },
  filters: { alignItems: "flex-start" },
  center: { ...StyleSheet.absoluteFill, justifyContent: "center" },
  bottom: { position: "absolute", left: 20, right: 20 },
  selection: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  noteIcon: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});
