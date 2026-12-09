import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, Label, Row, T, Toggle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved, useSession } from "@/lib/session";
import { pushState, registerForPush, type PushState } from "@/lib/push";
import { whenLabel } from "@/lib/format";
import type { Device } from "@/lib/meTypes";

export default function PhoneScreen() {
  const { faceId } = useSession();
  const d = useSaved<{ devices: Device[] }>("me-devices", "/api/app/v1/devices");
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => { pushState().then(setPush); }, []);

  const end = (x: Device) => Alert.alert(`Sign out ${x.name ?? "that phone"}?`, "It will need a new code to sign in again. Use this for a lost or old phone.", [
    { text: "Cancel", style: "cancel" },
    { text: "Sign it out", style: "destructive", onPress: async () => {
      try { await api(`/api/app/v1/devices/${x.id}`, { method: "DELETE" }); d.refresh(); } catch (e) { Alert.alert("Not signed out", errorText(e)); }
    } },
  ]);

  return (
    <>
      <BackHeader title="This phone" />
      <Body refreshing={d.loading && !!d.data} onRefresh={d.refresh}>
        <Card>
          {faceId.available
            ? <Toggle label={`Unlock with ${faceId.label}`} sub="Asked when the app opens, and after 15 minutes away" value={faceId.on} onChange={(v) => { faceId.set(v); }} />
            : <Row title={faceId.label} sub="Set up Face ID or a fingerprint in your phone's settings to use it here." />}
          <Divider />
          <Row title="Notifications on this phone" sub={push === "on" ? "On" : push === "off" ? "Off: turn them on in your phone's settings" : "Not available yet on this phone"}
            right={<Chip tone={push === "on" ? "ok" : "warn"}>{push === "on" ? "On" : "Off"}</Chip>} />
          {push === "off" && <Button kind="secondary" label="Turn on notifications" onPress={async () => setPush(await registerForPush())} />}
        </Card>
        <Label>Phones signed in as you</Label>
        <Card>
          {!d.data ? <Empty>Loading…</Empty> : d.data.devices.map((x, i) => (
            <View key={x.id}>
              {i > 0 && <Divider />}
              <Row title={`${x.name ?? (x.platform === "android" ? "Android phone" : "iPhone")}${x.thisPhone ? " (this one)" : ""}`}
                sub={`${x.app === "tws" ? "TWS Hub" : "PSG Hub"} · last used ${whenLabel(x.lastUsedAt)}`}
                onPress={x.thisPhone ? undefined : () => end(x)} />
            </View>
          ))}
        </Card>
        <T small muted>Lost a phone? Sign it out here, or ask an admin to.</T>
      </Body>
    </>
  );
}
