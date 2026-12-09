import { Tabs } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSession } from "@/lib/session";
import { ALL_TABS, tabsFor } from "@/lib/tabs";
import { theme } from "@/lib/theme";
import { APP } from "@/lib/variant";

export default function TabsLayout() {
  const { session } = useSession();
  const shown = new Set(session.status === "signedIn" ? tabsFor(session.me) : []);
  const active = APP === "tws" ? "#6E4512" : theme.primary;
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: active,
      tabBarInactiveTintColor: theme.muted,
      tabBarStyle: { backgroundColor: theme.panel, borderTopColor: theme.border },
      tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
    }}>
      {ALL_TABS.map((tab) => (
        <Tabs.Screen key={tab.key} name={tab.key} options={{
          title: tab.title,
          href: shown.has(tab.key) ? undefined : null,
          tabBarIcon: ({ color, size }) => <Feather name={tab.icon} size={size - 2} color={color as string} />,
        }} />
      ))}
    </Tabs>
  );
}
