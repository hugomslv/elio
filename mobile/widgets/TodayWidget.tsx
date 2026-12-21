// Widget « To-do du jour » sur l'écran d'accueil et l'écran verrouillé (ELIO-25), avec expo-widgets.
//
// La fonction marquée 'widget' est transformée en texte au build puis exécutée dans l'extension du widget,
// hors de l'app : elle ne peut rien utiliser de ce qui est déclaré hors d'elle (ni constante, ni import
// autre que les composants @expo/ui), pas de hooks, pas d'async. Tout passe par `props` (lib/widgetData.ts).
// Ce fichier est aussi le « initialLayout » d'app.json : le widget s'affiche avant même le premier lancement.
// Il n'est chargé dans l'app que hors d'Expo Go (lib/widget.ts).

import { Button, HStack, Image, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  buttonStyle,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  opacity,
  padding,
  strikethrough,
  widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import type { WidgetProps } from "../lib/widgetData";

const TodayWidget = (props: WidgetProps, env: WidgetEnvironment) => {
  "widget";
  // DA v2 « Verre de nuit » : fond noir, cyan pour les tâches, violet pour les cours.
  const BG = "#050608";
  const INK = "#F2F5FA";
  const INK2 = "#A3ABBA";
  const INK3 = "#808899";
  const CYAN = "#3BE8FF";
  const VIOLET = "#A68BFF";

  const family = env.widgetFamily ?? "systemMedium";
  const lock = family === "accessoryRectangular";
  const limit = family === "systemSmall" || lock ? 3 : family === "systemMedium" ? 4 : 6;
  const shown = props.items.slice(0, limit);
  const hidden = props.items.length - shown.length + props.more;
  const left = props.items.filter((i) => i.kind === "task" && !i.done).length + props.more;
  const root = [widgetURL("elio://"), containerBackground(BG, "widget"), frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "topLeading" })];

  // Écran verrouillé : texte seul, iOS le teinte lui-même.
  if (lock) {
    if (!props.date) return <Text modifiers={[...root, font({ size: 13 })]}>Ouvre Elio</Text>;
    if (!shown.length) return <Text modifiers={[...root, font({ size: 13, weight: "semibold" })]}>Tout est fait ✓</Text>;
    return (
      <VStack alignment="leading" spacing={1} modifiers={root}>
        {shown.map((item) => (
          <HStack key={item.id} spacing={6}>
            <Text modifiers={[font({ size: 12, design: "monospaced" }), opacity(0.7)]}>{item.time}</Text>
            <Text modifiers={[font({ size: 13, weight: "medium" }), lineLimit(1), strikethrough({ isActive: item.done, pattern: "solid" })]}>{item.title}</Text>
          </HStack>
        ))}
      </VStack>
    );
  }

  const header = (
    <HStack spacing={6}>
      <Text modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle(CYAN)]}>Aujourd'hui</Text>
      <Spacer />
      {props.date && left > 0 ? (
        <Text modifiers={[font({ size: 11, design: "monospaced" }), foregroundStyle(INK3)]}>{left > 1 ? `${left} à faire` : "1 à faire"}</Text>
      ) : (
        <Text modifiers={[font({ size: 11 }), foregroundStyle(INK3)]}> </Text>
      )}
    </HStack>
  );

  if (!props.date) {
    return (
      <VStack alignment="leading" spacing={8} modifiers={[...root, padding({ all: 2 })]}>
        {header}
        <Spacer />
        <Text modifiers={[font({ size: 14, weight: "medium" }), foregroundStyle(INK2)]}>Ouvre Elio pour voir ta journée.</Text>
      </VStack>
    );
  }

  const parcels = family === "systemSmall" ? [] : props.parcels;
  const parcelLine =
    parcels.length > 0 ? (
      <HStack spacing={6}>
        <Image systemName="shippingbox" size={11} color={INK2} />
        <Text modifiers={[font({ size: 12 }), foregroundStyle(INK2), lineLimit(1)]}>
          {parcels.length > 1 ? `Colis : ${parcels.join(", ")}` : `Colis : ${parcels[0]}`}
        </Text>
      </HStack>
    ) : null;

  if (!shown.length) {
    return (
      <VStack alignment="leading" spacing={8} modifiers={[...root, padding({ all: 2 })]}>
        {header}
        <Spacer />
        <HStack spacing={8}>
          <Image systemName="checkmark.circle.fill" size={22} color={CYAN} />
          <Text modifiers={[font({ size: 17, weight: "semibold" }), foregroundStyle(INK)]}>Tout est fait</Text>
        </HStack>
        <Spacer />
        {parcelLine}
      </VStack>
    );
  }

  return (
    <VStack alignment="leading" spacing={family === "systemLarge" ? 10 : 7} modifiers={[...root, padding({ all: 2 })]}>
      {header}
      {shown.map((item) => {
        const color = item.kind === "task" ? CYAN : item.kind === "school" ? VIOLET : INK2;
        const label = (
          <HStack spacing={8}>
            <Image
              systemName={item.kind !== "task" ? "circle.fill" : item.done ? "checkmark.circle.fill" : "circle"}
              size={item.kind === "task" ? 16 : 7}
              color={color}
              modifiers={[frame({ width: 16 })]}
            />
            <Text modifiers={[font({ size: 11, design: "monospaced" }), foregroundStyle(INK3)]}>{item.time}</Text>
            <Text
              modifiers={[
                font({ size: 13, weight: "medium" }),
                foregroundStyle(item.done ? INK3 : INK),
                lineLimit(1),
                strikethrough({ isActive: item.done, pattern: "solid" }),
              ]}
            >
              {item.title}
            </Text>
            <Spacer />
          </HStack>
        );
        if (item.kind !== "task") return <HStack key={item.id}>{label}</HStack>;
        // Cocher depuis le widget (iOS 17) : la case change tout de suite, l'envoi au serveur attend l'app.
        return (
          <Button
            key={item.id}
            target={item.id}
            modifiers={[buttonStyle("plain")]}
            onPress={() => ({
              items: props.items.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i)),
              pending: [...props.pending.filter((t) => t.id !== item.id), { id: item.id, done: !item.done }],
            })}
          >
            {label}
          </Button>
        );
      })}
      <Spacer />
      {hidden > 0 ? (
        <Text modifiers={[font({ size: 11 }), foregroundStyle(INK3)]}>{hidden > 1 ? `+ ${hidden} autres` : "+ 1 autre"}</Text>
      ) : null}
      {parcelLine}
    </VStack>
  );
};

export default createWidget("TodayWidget", TodayWidget, { date: "", items: [], more: 0, parcels: [], pending: [] });
