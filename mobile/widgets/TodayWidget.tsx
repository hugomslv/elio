// Widget de l'écran d'accueil et de l'écran verrouillé (ELIO-25), au niveau de la planche depuis ELIO-47 :
// la to-do en moyen et en grand (« Ta to-do », compteur « 2 / 7 », cases à cocher, heure à droite),
// le prochain rendez-vous en petit (« Prochain », titre, horaire, puis l'élément suivant).
//
// La fonction marquée 'widget' est transformée en texte au build puis exécutée dans l'extension du widget,
// hors de l'app : elle ne peut rien utiliser de ce qui est déclaré hors d'elle (ni constante, ni import
// autre que les composants @expo/ui), pas de hooks, pas d'async. Tout passe par `props` (lib/widgetData.ts).
// Ce fichier est aussi le « initialLayout » d'app.json : le widget s'affiche avant même le premier lancement.
// Il n'est chargé dans l'app que hors d'Expo Go (lib/widget.ts).

import { Button, Capsule, HStack, Image, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  buttonStyle,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  kerning,
  lineLimit,
  opacity,
  padding,
  strikethrough,
  textCase,
  widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import type { WidgetProps } from "../lib/widgetData";

const TodayWidget = (props: WidgetProps, env: WidgetEnvironment) => {
  "widget";
  // DA v2 « Verre de nuit » : verre sombre (maquette : rgba(22,24,32,0.82) sur le fond d'écran),
  // cyan pour les tâches, violet pour les cours, gris pour le reste.
  const BG = "#161820";
  const INK = "#F2F5FA";
  const INK2 = "#A3ABBA";
  const INK3 = "#808899";
  const CYAN = "#3BE8FF";
  const VIOLET = "#A68BFF";
  const GREY = "#8A93A6";

  // Données écrites par une ancienne version de l'app (avant ELIO-47 : une seule liste « items »), gardées
  // jusqu'à ce que l'app les réécrive : on en tire les cases et le prochain élément plutôt qu'un widget vide.
  type LegacyItem = { id: string; title: string; time: string; kind: string; done: boolean };
  const legacy = (props as { items?: LegacyItem[] }).items ?? [];
  const tasks = props.tasks ?? legacy.filter((i) => i.kind === "task").map((i) => ({ id: i.id, title: i.title, time: i.time, done: i.done }));
  const next = props.next ?? legacy.filter((i) => !i.done).map((i) => ({ title: i.title, time: i.time, end: "", kind: i.kind }));
  const moreTasks = props.moreTasks ?? 0;
  const moreDone = props.moreDone ?? 0;
  const parcels = props.parcels ?? [];

  const family = env.widgetFamily ?? "systemMedium";
  const root = [widgetURL("elio://"), containerBackground(BG, "widget"), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "topLeading" })];
  const eyebrow = (label: string) => (
    <Text modifiers={[font({ size: 11, weight: "semibold", design: "monospaced" }), kerning(1.3), textCase("uppercase"), foregroundStyle(INK3)]}>{label}</Text>
  );

  // Écran verrouillé : texte seul, iOS le teinte lui-même. Les cases qui restent, avec leur heure.
  if (family === "accessoryRectangular") {
    const open = tasks.filter((t) => !t.done).slice(0, 3);
    if (!props.date) return <Text modifiers={[...root, font({ size: 13 })]}>Ouvre Elio</Text>;
    if (!open.length) return <Text modifiers={[...root, font({ size: 13, weight: "semibold" })]}>Tout est fait ✓</Text>;
    return (
      <VStack alignment="leading" spacing={1} modifiers={root}>
        {open.map((t) => (
          <HStack key={t.id} spacing={6}>
            <Text modifiers={[font({ size: 12, design: "monospaced" }), opacity(0.7)]}>{t.time}</Text>
            <Text modifiers={[font({ size: 13, weight: "medium" }), lineLimit(1)]}>{t.title}</Text>
          </HStack>
        ))}
      </VStack>
    );
  }

  // Petit : le prochain rendez-vous (maquette « Prochain · Gym · 18:00 », puis le suivant avec sa couleur).
  if (family === "systemSmall") {
    const [first, second] = next;
    const tint = (kind: string) => (kind === "task" ? CYAN : kind === "school" ? VIOLET : GREY);
    return (
      <VStack alignment="leading" spacing={6} modifiers={[...root, padding({ all: 2 })]}>
        {eyebrow("Prochain")}
        {!props.date ? (
          <Text modifiers={[font({ size: 14, weight: "medium" }), foregroundStyle(INK2)]}>Ouvre Elio pour voir ta journée.</Text>
        ) : first ? (
          <VStack alignment="leading" spacing={6}>
            <Text modifiers={[font({ size: 20, weight: "semibold" }), foregroundStyle(INK), lineLimit(2)]}>{first.title}</Text>
            <Text modifiers={[font({ size: 12.5, weight: "medium" }), foregroundStyle(INK2)]}>{first.end ? `${first.time} – ${first.end}` : first.time}</Text>
          </VStack>
        ) : (
          <VStack alignment="leading" spacing={6}>
            <Text modifiers={[font({ size: 20, weight: "semibold" }), foregroundStyle(INK)]}>Journée libre</Text>
            <Text modifiers={[font({ size: 12.5, weight: "medium" }), foregroundStyle(INK2)]}>Plus rien de prévu</Text>
          </VStack>
        )}
        <Spacer />
        {second ? (
          <HStack spacing={6}>
            <Capsule modifiers={[frame({ width: 3, height: 16 }), foregroundStyle(tint(second.kind))]} />
            <Text modifiers={[font({ size: 12, weight: "medium" }), foregroundStyle(INK3), lineLimit(1)]}>{`${second.time} ${second.title}`}</Text>
          </HStack>
        ) : null}
      </VStack>
    );
  }

  // Moyen et grand : « Ta to-do », le compteur faites / total, les cases.
  const large = family === "systemLarge";
  const limit = large ? 8 : 4;
  // Trop de cases : d'abord celles qui restent à faire, dans l'ordre de la journée.
  const keep = [...tasks.filter((t) => !t.done), ...tasks.filter((t) => t.done)].slice(0, limit).map((t) => t.id);
  const shown = tasks.filter((t) => keep.includes(t.id));
  const hidden = tasks.length - shown.length + moreTasks;
  const done = tasks.filter((t) => t.done).length + moreDone;
  const total = tasks.length + moreTasks;

  const header = (
    <HStack spacing={8}>
      <Image systemName="circle.fill" size={14} color={CYAN} />
      <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(INK)]}>Ta to-do</Text>
      <Spacer />
      {props.date && total > 0 ? (
        <Text modifiers={[font({ size: 12, weight: "semibold", design: "monospaced" }), foregroundStyle(CYAN)]}>{`${done} / ${total}`}</Text>
      ) : null}
    </HStack>
  );

  if (!props.date || !shown.length) {
    return (
      <VStack alignment="leading" spacing={8} modifiers={[...root, padding({ all: 2 })]}>
        {header}
        <Spacer />
        {!props.date ? (
          <Text modifiers={[font({ size: 14, weight: "medium" }), foregroundStyle(INK2)]}>Ouvre Elio pour voir ta journée.</Text>
        ) : (
          <HStack spacing={8}>
            <Image systemName="checkmark.circle.fill" size={20} color={CYAN} />
            <Text modifiers={[font({ size: 15, weight: "semibold" }), foregroundStyle(INK)]}>Rien à cocher aujourd'hui</Text>
          </HStack>
        )}
        <Spacer />
      </VStack>
    );
  }

  return (
    <VStack alignment="leading" spacing={large ? 8 : 5} modifiers={[...root, padding({ all: 2 })]}>
      {header}
      {shown.map((task) => (
        // Cocher depuis le widget (iOS 17) : la case change tout de suite, l'envoi au serveur attend l'app.
        <Button
          key={task.id}
          target={task.id}
          modifiers={[buttonStyle("plain")]}
          onPress={() => ({
            tasks: tasks.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)),
            pending: [...(props.pending ?? []).filter((t) => t.id !== task.id), { id: task.id, done: !task.done }],
          })}
        >
          <HStack spacing={9} modifiers={[frame({ minHeight: 24 })]}>
            <Image systemName={task.done ? "checkmark.circle.fill" : "circle"} size={18} color={task.done ? CYAN : INK3} />
            <Text
              modifiers={[
                font({ size: 13.5, weight: "medium" }),
                foregroundStyle(task.done ? INK3 : INK),
                lineLimit(1),
                strikethrough({ isActive: task.done, pattern: "solid" }),
              ]}
            >
              {task.title}
            </Text>
            <Spacer />
            <Text modifiers={[font({ size: 11, weight: "medium", design: "monospaced" }), foregroundStyle(INK3)]}>{task.time}</Text>
          </HStack>
        </Button>
      ))}
      {large ? <Spacer /> : null}
      {large && hidden > 0 ? (
        <Text modifiers={[font({ size: 11 }), foregroundStyle(INK3)]}>{hidden > 1 ? `+ ${hidden} autres` : "+ 1 autre"}</Text>
      ) : null}
      {large && parcels.length > 0 ? (
        <HStack spacing={6}>
          <Image systemName="shippingbox" size={11} color={INK2} />
          <Text modifiers={[font({ size: 12 }), foregroundStyle(INK2), lineLimit(1)]}>{`Colis : ${parcels.join(", ")}`}</Text>
        </HStack>
      ) : null}
    </VStack>
  );
};

export default createWidget("TodayWidget", TodayWidget, { date: "", tasks: [], moreTasks: 0, moreDone: 0, next: [], parcels: [], pending: [] });
