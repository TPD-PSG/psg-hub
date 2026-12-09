import { useState } from "react";
import { View } from "react-native";
import { BackHeader, Body, Card, Divider, Empty, Label, SavedLine, T, Toggle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import type { NotifyKind, NotifySettings } from "@/lib/meTypes";

// The same choices as My notifications › Settings in the Hub. What shows in the Hub also pops up on
// this phone, so "On your phone" is the Hub's "In the Hub" choice.
export default function NotificationChoices() {
  const s = useSaved<NotifySettings>("me-notify", "/api/notifications/settings");
  const [error, setError] = useState<string | null>(null);

  const change = async (k: NotifyKind, part: "hub" | "email", value: boolean) => {
    if (!s.data) return;
    setError(null);
    const next = { ...k, [part]: value };
    s.set({ ...s.data, kinds: s.data.kinds.map((x) => (x.key === k.key ? next : x)) });
    try {
      const r = await api<NotifySettings>("/api/notifications/settings", { method: "PUT", json: { kind: k.key, hub: next.hub, email: next.email, whatsapp: next.whatsapp, ...(k.teams !== undefined ? { teams: next.teams } : {}) } });
      s.set(r);
    } catch (e) { setError(errorText(e)); s.refresh(); }
  };

  const areas = [...new Set(s.data?.kinds.map((k) => k.area) ?? [])];
  return (
    <>
      <BackHeader title="Notifications" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error ?? error} />
        <T small muted>&quot;On your phone&quot; also shows it in the Hub&apos;s bell. Some can&apos;t be turned off: they&apos;re ones you have to act on.</T>
        {!s.data ? <Card><Empty>Loading…</Empty></Card> : areas.map((area) => (
          <View key={area} style={{ gap: 8 }}>
            <Label>{area}</Label>
            <Card style={{ paddingVertical: 4 }}>
              {s.data!.kinds.filter((k) => k.area === area).map((k, i) => (
                <View key={k.key}>
                  {i > 0 && <Divider />}
                  <T bold style={{ marginTop: 10 }}>{k.label}</T>
                  <Toggle label="On your phone" value={k.hub} onChange={(v) => change(k, "hub", v)} disabled={k.locked || !s.online} />
                  {s.data!.email && <Toggle label="By email" value={k.email} onChange={(v) => change(k, "email", v)} disabled={k.locked || !s.online} />}
                </View>
              ))}
            </Card>
          </View>
        ))}
      </Body>
    </>
  );
}
