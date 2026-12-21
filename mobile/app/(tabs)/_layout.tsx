import { Tabs } from "expo-router";
import { Dock } from "../../components/Dock";
import { useTheme } from "../../theme";

export default function TabsLayout() {
  const p = useTheme();
  return (
    <Tabs tabBar={(props) => <Dock {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: p.bg } }}>
      <Tabs.Screen name="index" options={{ title: "Aujourd'hui" }} />
      <Tabs.Screen name="mail" options={{ title: "Courrier" }} />
      <Tabs.Screen name="people" options={{ title: "Personnes" }} />
      <Tabs.Screen name="notes" options={{ title: "Notes" }} />
      <Tabs.Screen name="settings" options={{ title: "Réglages" }} />
    </Tabs>
  );
}
