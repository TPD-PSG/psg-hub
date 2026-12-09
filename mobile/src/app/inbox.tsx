import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { BackHeader, Body, Button, Card, Divider, Empty, SavedLine, T } from "@/components/ui";
import { api } from "@/lib/api";
import { readCache, writeCache } from "@/lib/cache";
import { whenLabel } from "@/lib/format";
import { useOnline } from "@/lib/session";
import { theme } from "@/lib/theme";
import type { Notice } from "@/lib/types";

/** Notifications (mockup "Everyone: notifications"): the same list as the Hub's bell. */
export default function Inbox() {
  const online = useOnline();
  const [items, setItems] = useState<Notice[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const c = await readCache<{ items: Notice[]; next: number | null }>("inbox");
    if (c) { setItems((cur) => cur ?? c.data.items); setSavedAt(c.savedAt); }
    try {
      const r = await api<{ items: Notice[]; next: number | null }>("/api/notifications?page=1");
      setItems(r.items); setNext(r.next); setSavedAt(new Date().toISOString());
      await writeCache("inbox", r);
    } catch { /* no signal: the saved list stays */ }
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const more = async () => {
    if (!next) return;
    const r = await api<{ items: Notice[]; next: number | null }>(`/api/notifications?page=1&before=${next}`).catch(() => null);
    if (r) { setItems((cur) => [...(cur ?? []), ...r.items]); setNext(r.next); }
  };
  const open = (n: Notice) => {
    if (n.read) return;
    setItems((cur) => cur?.map((x) => (x.id === n.id ? { ...x, read: true } : x)) ?? null);
    api(`/api/notifications/${n.id}/read`, { method: "PUT" }).catch(() => null);
  };
  const readAll = async () => {
    setItems((cur) => cur?.map((x) => ({ ...x, read: true })) ?? null);
    await api("/api/notifications", { method: "PUT" }).catch(() => null);
  };
  const unread = items?.filter((n) => !n.read).length ?? 0;

  return (
    <>
      <BackHeader title="Notifications" />
      <Body refreshing={loading} onRefresh={load}>
        <SavedLine online={online} savedAt={savedAt} />
        {unread > 0 && online && <Button kind="secondary" label={`Mark all ${unread} as read`} onPress={readAll} />}
        <Card style={{ paddingVertical: 4 }}>
          {items === null ? <Empty>Loading…</Empty> : items.length === 0 ? <View style={{ paddingVertical: 12 }}><Empty>Nothing yet. When the Hub has something for you, it shows here and pops up on your phone.</Empty></View> : items.map((n, i) => (
            <View key={n.id}>
              {i > 0 && <Divider />}
              <Pressable onPress={() => open(n)} accessibilityRole="button" accessibilityLabel={`${n.read ? "" : "New: "}${n.title}`}
                style={{ flexDirection: "row", gap: 10, paddingVertical: 12, alignItems: "flex-start" }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: n.read ? "transparent" : theme.primary }} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: n.read ? "500" : "800" }}>{n.title}</Text>
                  {n.body ? <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }} numberOfLines={3}>{n.body}</Text> : null}
                </View>
                <Text style={{ color: theme.muted, fontSize: 12 }}>{whenLabel(n.createdAt)}</Text>
              </Pressable>
            </View>
          ))}
        </Card>
        {next && <Button kind="secondary" label="Show older" onPress={more} />}
        <T small muted>Each one also pops up on your phone. Choose which in Me › Notifications.</T>
      </Body>
    </>
  );
}
