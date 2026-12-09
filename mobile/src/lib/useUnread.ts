import { useCallback, useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import { useFocusEffect } from "expo-router";
import * as Notifications from "expo-notifications";
import { api } from "./api";
import type { Notice } from "./types";

/** How many unread notifications (for the bell), refreshed when a screen opens and when a push arrives. */
export function useUnread() {
  const [count, setCount] = useState(0);
  const load = useCallback(() => {
    api<{ items: Notice[] }>("/api/notifications?page=1&unread=1").then((r) => setCount(r.items.length)).catch(() => null);
  }, []);
  useFocusEffect(load);
  useEffect(() => {
    const a = Platform.OS === "web" ? { remove() {} } : Notifications.addNotificationReceivedListener(load);
    const b = AppState.addEventListener("change", (s) => { if (s === "active") load(); });
    return () => { a.remove(); b.remove(); };
  }, [load]);
  useEffect(() => { if (Platform.OS !== "web") Notifications.setBadgeCountAsync(count).catch(() => null); }, [count]);
  return count;
}
