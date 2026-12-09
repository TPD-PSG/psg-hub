import { useEffect } from "react";
import { Platform } from "react-native";
import { Stack, router, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";
import { SessionProvider, useSession } from "@/lib/session";
import { theme } from "@/lib/theme";

/** Signed out or locked → the sign-in screen; signed in → the tabs. */
function Gate() {
  const { session } = useSession();
  const segments = useSegments();
  const onSignIn = segments[0] === "sign-in";
  useEffect(() => {
    if (session.status === "loading") return;
    const inside = session.status === "signedIn";
    if (!inside && !onSignIn) router.replace("/sign-in");
    if (inside && onSignIn) router.replace("/");
  }, [session.status, onSignIn]);

  // Tapping a notification opens the notifications list (each kind gets its own screen in later stages)
  useEffect(() => {
    if (session.status !== "signedIn" || Platform.OS === "web") return;
    Notifications.getLastNotificationResponseAsync().then((r) => {
      if (r?.notification) { router.push("/inbox"); Notifications.clearLastNotificationResponseAsync().catch(() => null); }
    }).catch(() => null);
    const tap = Notifications.addNotificationResponseReceivedListener(() => router.push("/inbox"));
    return () => tap.remove();
  }, [session.status]);
  return null;
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <StatusBar style="light" />
      <Gate />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }} />
    </SessionProvider>
  );
}
