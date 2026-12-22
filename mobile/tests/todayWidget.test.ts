import { describe, expect, it, vi } from "vitest";
import type { WidgetEnvironment } from "expo-widgets";
import { buildWidgetProps, EMPTY_WIDGET, type WidgetProps } from "../lib/widgetData";
import type { TodayPlan } from "../lib/types";

// Le rendu natif n'existe pas ici : composants et modificateurs deviennent de simples marqueurs,
// et createWidget renvoie la fonction du widget pour l'appeler comme le fait l'extension.
vi.mock("@expo/ui/swift-ui", () => ({ Button: "Button", Capsule: "Capsule", HStack: "HStack", Image: "Image", Spacer: "Spacer", Text: "Text", VStack: "VStack" }));
vi.mock("@expo/ui/swift-ui/modifiers", () => {
  const mod = (name: string) => (...args: unknown[]) => ({ name, args });
  return Object.fromEntries(
    ["buttonStyle", "containerBackground", "font", "foregroundStyle", "frame", "kerning", "lineLimit", "opacity", "padding", "strikethrough", "textCase", "widgetURL"].map((n) => [n, mod(n)]),
  );
});
vi.mock("expo-widgets", () => ({ createWidget: (_name: string, layout: unknown) => layout }));

type Node = { type: unknown; props: Record<string, unknown> };
type Layout = (props: WidgetProps, env: WidgetEnvironment) => Node;

const { default: layout } = (await import("../widgets/TodayWidget")) as unknown as { default: Layout };

/** Tous les éléments de l'arbre rendu. */
function walk(node: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (node && typeof node === "object" && "props" in node) {
    out.push(node as Node);
    walk((node as Node).props.children, out);
  }
  return out;
}
const texts = (root: Node) => walk(root).filter((n) => n.type === "Text").map((n) => [n.props.children].flat().join(""));
const env = (widgetFamily: WidgetEnvironment["widgetFamily"]) => ({ widgetFamily, configuration: undefined }) as WidgetEnvironment;

const plan: TodayPlan = {
  date: "2026-12-21",
  googleConnected: true,
  events: [
    { title: "Maths", time: "08:15", end: "10:00", kind: "school" },
    { title: "Dentiste", time: "14:00", end: "14:30", kind: "fixed" },
  ],
  tasks: [
    { id: "a", title: "Réviser", time: "10:30", durationMin: 60, done: false },
    { id: "c", title: "Courses", time: "07:30", durationMin: 30, done: false },
    { id: "b", title: "Appeler Léa", time: "16:00", durationMin: 15, done: true },
  ],
};

describe("widget moyen et grand : la to-do", () => {
  it("affiche « Ta to-do », le compteur faites / total et ouvre Elio au toucher", () => {
    const root = layout(buildWidgetProps(plan, [], "09:00"), env("systemMedium"));
    expect(texts(root)).toEqual(expect.arrayContaining(["Ta to-do", "1 / 3", "Courses", "Réviser", "Appeler Léa", "07:30"]));
    expect(texts(root)).not.toContain("Maths"); // les cours vont dans le petit widget
    expect(root.props.modifiers).toContainEqual({ name: "widgetURL", args: ["elio://"] });
  });

  it("barre les tâches faites", () => {
    const done = walk(layout(buildWidgetProps(plan, [], "09:00"), env("systemMedium"))).find((n) => n.type === "Text" && n.props.children === "Appeler Léa")!;
    expect(done.props.modifiers).toContainEqual({ name: "strikethrough", args: [{ isActive: true, pattern: "solid" }] });
  });

  it("cocher une tâche la marque faite et la met en file pour le serveur", () => {
    const props = buildWidgetProps(plan, [], "09:00");
    const button = walk(layout(props, env("systemMedium"))).find((n) => n.type === "Button" && n.props.target === "a")!;
    const next = (button.props.onPress as () => Pick<WidgetProps, "tasks" | "pending">)();
    expect(next.tasks.find((t) => t.id === "a")?.done).toBe(true);
    expect(next.pending).toEqual([{ id: "a", done: true }]);
    // Décocher ensuite remplace l'entrée en file au lieu d'en ajouter une.
    const again = walk(layout({ ...props, ...next }, env("systemMedium"))).find((n) => n.type === "Button" && n.props.target === "a")!;
    expect((again.props.onPress as () => Pick<WidgetProps, "pending">)().pending).toEqual([{ id: "a", done: false }]);
    expect(texts(layout({ ...props, ...next }, env("systemMedium")))).toContain("2 / 3");
  });

  it("4 cases en moyen, 8 en grand avec le reste compté, d'abord celles à faire", () => {
    const many = { ...plan, events: [], tasks: Array.from({ length: 10 }, (_, i) => ({ id: `t${i}`, title: `T${i}`, time: `1${i}:00`, durationMin: 5, done: i === 0 })) };
    const props = buildWidgetProps(many, [], "09:00");
    const medium = walk(layout(props, env("systemMedium"))).filter((n) => n.type === "Button");
    expect(medium.map((b) => b.props.target)).toEqual(["t1", "t2", "t3", "t4"]);
    const large = layout(props, env("systemLarge"));
    expect(walk(large).filter((n) => n.type === "Button")).toHaveLength(8);
    expect(texts(large)).toEqual(expect.arrayContaining(["+ 2 autres", "1 / 10"]));
  });

  it("dit quand il n'y a rien à cocher, et invite à ouvrir Elio sans données", () => {
    expect(texts(layout(buildWidgetProps({ ...plan, tasks: [] }, [], "09:00"), env("systemMedium")))).toContain("Rien à cocher aujourd'hui");
    expect(texts(layout(EMPTY_WIDGET, env("systemLarge")))).toContain("Ouvre Elio pour voir ta journée.");
  });

  it("supporte les données d'une ancienne version (sans tasks)", () => {
    const old = { date: "2026-12-21", items: [], more: 0, parcels: [], pending: [] } as unknown as WidgetProps;
    expect(texts(layout(old, env("systemMedium")))).toContain("Rien à cocher aujourd'hui");
    expect(texts(layout(old, env("systemSmall")))).toContain("Journée libre");
  });

  it("montre encore les cases et le prochain élément stockés par une ancienne version", () => {
    const old = {
      date: "2026-12-21",
      items: [
        { id: "ev", title: "Maths", time: "08:15", kind: "school", done: false },
        { id: "a", title: "Réviser", time: "10:30", kind: "task", done: false },
      ],
      more: 0,
      parcels: [],
      pending: [],
    } as unknown as WidgetProps;
    const medium = texts(layout(old, env("systemMedium")));
    expect(medium).toEqual(expect.arrayContaining(["Ta to-do", "0 / 1", "Réviser"]));
    expect(medium).not.toContain("Maths");
    expect(texts(layout(old, env("systemSmall")))).toEqual(expect.arrayContaining(["Maths", "08:15", "10:30 Réviser"]));
  });
});

describe("petit widget : le prochain rendez-vous", () => {
  it("montre le prochain élément et le suivant", () => {
    const root = layout(buildWidgetProps({ ...plan, tasks: [] }, [], "09:00"), env("systemSmall"));
    expect(texts(root)).toEqual(expect.arrayContaining(["Prochain", "Maths", "08:15 – 10:00", "14:00 Dentiste"]));
    expect(walk(root).some((n) => n.type === "Button")).toBe(false);
  });

  it("dit que la journée est libre quand il ne reste rien", () => {
    expect(texts(layout(buildWidgetProps({ ...plan, tasks: [] }, [], "15:00"), env("systemSmall")))).toContain("Journée libre");
  });
});

describe("écran verrouillé", () => {
  it("liste les cases qui restent, sans bouton", () => {
    const root = layout(buildWidgetProps(plan, [], "09:00"), env("accessoryRectangular"));
    expect(texts(root)).toEqual(["07:30", "Courses", "10:30", "Réviser"]);
    expect(walk(root).some((n) => n.type === "Button")).toBe(false);
  });

  it("dit « Tout est fait ✓ » quand il ne reste rien", () => {
    const props = buildWidgetProps({ ...plan, tasks: plan.tasks.map((t) => ({ ...t, done: true })) }, [], "09:00");
    expect(texts(layout(props, env("accessoryRectangular")))).toContain("Tout est fait ✓");
  });
});
