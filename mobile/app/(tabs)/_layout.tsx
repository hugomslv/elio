import { Tabs } from "expo-router";
import { Dock } from "../../components/Dock";
import { StreakWatcher } from "../../components/streak/StreakWatcher";
import { useTheme } from "../../theme";

/** Quatre onglets ; Elio, au centre de la barre, ouvre l'écran Parler. */
export default function TabsLayout() {
  const p = useTheme();
  return (
    <>
      <StreakWatcher />
      <Tabs tabBar={(props) => <Dock {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: p.bg } }}>
        <Tabs.Screen name="index" options={{ title: "Aujourd'hui" }} />
        <Tabs.Screen name="agenda" options={{ title: "Agenda" }} />
        <Tabs.Screen name="people" options={{ title: "Personnes" }} />
        <Tabs.Screen name="notes" options={{ title: "Notes" }} />
        {/* La to-do complète, ouverte depuis Aujourd'hui : la barre reste visible, sans onglet à elle. */}
        <Tabs.Screen name="todo" options={{ title: "Ta to-do", href: null }} />
      </Tabs>
    </>
  );
}
