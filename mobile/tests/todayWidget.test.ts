import { describe, expect, it, vi } from "vitest";
import type { WidgetEnvironment } from "expo-widgets";
import { buildWidgetProps, EMPTY_WIDGET, type WidgetProps } from "../lib/widgetData";
import type { TodayPlan } from "../lib/types";

// Le rendu natif n'existe pas ici : composants et modificateurs deviennent de simples marqueurs,
// et createWidget renvoie la fonction du widget pour l'appeler comme le fait l'extension.
vi.mock("@expo/ui/swift-ui", () => ({ Button: "Button", HStack: "HStack", Image: "Image", Spacer: "Spacer", Text: "Text", VStack: "VStack" }));
vi.mock("@expo/ui/swift-ui/modifiers", () => {
  const mod = (name: string) => (...args: unknown[]) => ({ name, args });
  return Object.fromEntries(
    ["buttonStyle", "containerBackground", "font", "foregroundStyle", "frame", "lineLimit", "opacity", "padding", "strikethrough", "widgetURL"].map((n) => [n, mod(n)]),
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
  events: [{ title: "Maths", time: "08:15", end: "10:00", kind: "school" }],
  tasks: [
    { id: "a", title: "Réviser", time: "10:30", durationMin: 60, done: false },
    { id: "c", title: "Courses", time: "07:30", durationMin: 30, done: false },
  ],
};

describe("widget To-do du jour", () => {
  it("affiche les tâches et ouvre Aujourd'hui au toucher", () => {
    const root = layout(buildWidgetProps(plan, [], "09:00"), env("systemMedium"));
    expect(texts(root)).toEqual(expect.arrayContaining(["Courses", "Maths", "Réviser", "2 à faire"]));
    expect(root.props.modifiers).toContainEqual({ name: "widgetURL", args: ["elio://"] });
  });

  it("dit « Tout est fait » quand il ne reste rien", () => {
    const props = buildWidgetProps({ ...plan, events: [], tasks: [] }, [], "09:00");
    expect(texts(layout(props, env("systemSmall")))).toContain("Tout est fait");
    expect(texts(layout(props, env("accessoryRectangular")))).toContain("Tout est fait ✓");
  });

  it("invite à ouvrir Elio sans données", () => {
    expect(texts(layout(EMPTY_WIDGET, env("systemLarge")))).toContain("Ouvre Elio pour voir ta journée.");
  });

  it("cocher une tâche la marque faite et la met en file pour le serveur", () => {
    const props = buildWidgetProps(plan, [], "09:00");
    const button = walk(layout(props, env("systemMedium"))).find((n) => n.type === "Button" && n.props.target === "a")!;
    const next = (button.props.onPress as () => Pick<WidgetProps, "items" | "pending">)();
    expect(next.items.find((i) => i.id === "a")?.done).toBe(true);
    expect(next.pending).toEqual([{ id: "a", done: true }]);
    // Décocher ensuite remplace l'entrée en file au lieu d'en ajouter une.
    const again = walk(layout({ ...props, ...next }, env("systemMedium"))).find((n) => n.type === "Button" && n.props.target === "a")!;
    expect((again.props.onPress as () => Pick<WidgetProps, "pending">)().pending).toEqual([{ id: "a", done: false }]);
  });

  it("les cours ne se cochent pas, et l'écran verrouillé n'a pas de bouton", () => {
    const props = buildWidgetProps(plan, [], "09:00");
    const buttons = walk(layout(props, env("systemLarge"))).filter((n) => n.type === "Button");
    expect(buttons.map((b) => b.props.target)).toEqual(["c", "a"]);
    expect(walk(layout(props, env("accessoryRectangular"))).some((n) => n.type === "Button")).toBe(false);
  });

  it("montre au plus 3 lignes sur le petit widget et compte le reste", () => {
    const many = { ...plan, events: [], tasks: Array.from({ length: 5 }, (_, i) => ({ id: `t${i}`, title: `T${i}`, time: `1${i}:00`, durationMin: 5, done: false })) };
    const root = layout(buildWidgetProps(many, [], "09:00"), env("systemSmall"));
    expect(walk(root).filter((n) => n.type === "Button")).toHaveLength(3);
    expect(texts(root)).toContain("+ 2 autres");
  });
});
