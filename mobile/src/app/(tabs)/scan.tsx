import { useRef, useState } from "react";
import { Platform, Vibration, View } from "react-native";
import { router } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { TabHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, Label, Row, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useMe } from "@/lib/session";
import { spaceOf, type Scanned } from "@/lib/tws";
import { day } from "@/lib/crew";

// Scan a piece's label (stage 8): the QR on a scenery label (or a stored piece's label) shows the piece,
// its weight, loading position and where it is, with Mark loaded. Needs a signal.
export default function Scan() {
  const me = useMe();
  const slug = spaceOf(me);
  const [camOn, setCamOn] = useState(false);
  const [perm, askPerm] = useCameraPermissions();
  const [code, setCode] = useState("");
  const [found, setFound] = useState<Scanned | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  const look = async (raw: string) => {
    const c = raw.trim();
    if (!c || busy) return;
    const now = Date.now();
    if (last.current.code === c && now - last.current.at < 2500) return;
    last.current = { code: c, at: now };
    setBusy(true); setError(null);
    try {
      const r = await api<Scanned>("/api/staff-app/tws/scan", { json: { code: c, space: slug } });
      setFound(r); setCamOn(false); setCode("");
      if (Platform.OS !== "web") Vibration.vibrate(60);
    } catch (e) {
      setError(errorText(e));
      if (Platform.OS !== "web") Vibration.vibrate([0, 120, 80, 120]);
    }
    setBusy(false);
  };

  const load = async (action: "loaded" | "unloaded") => {
    if (found?.kind !== "part") return;
    setBusy(true); setError(null);
    try {
      await api(`/api/piece-packages/${found.partId}`, { json: { action } });
      setFound({ ...found, state: action === "loaded" ? "loaded" : "packaged" });
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const startCamera = async () => {
    const p = perm?.granted ? perm : await askPerm();
    if (p.granted) { setCamOn(true); setFound(null); setError(null); }
    else setError("The camera is switched off for this app. You can still type the label's code.");
  };

  return (
    <>
      <TabHeader title="Scan" />
      <Body>
        {camOn ? (
          <Card>
            <View style={{ height: 300, borderRadius: 12, overflow: "hidden" }}>
              <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={(r) => look(r.data)} />
            </View>
            <T small muted>Point it at the QR code on the piece&apos;s label.</T>
            <Button kind="secondary" label="Stop the camera" onPress={() => setCamOn(false)} />
          </Card>
        ) : (
          <Button icon="maximize" label={found ? "Scan another" : "Scan a label"} onPress={startCamera} />
        )}
        {error && <ErrorText>{error}</ErrorText>}
        {found?.kind === "part" && (
          <Card>
            <H2>{found.piece}</H2>
            <T muted>{found.build}{found.itemNumber ? ` · item ${found.itemNumber}` : ""}</T>
            <Divider />
            <Row title="Weight" sub={found.weightKg != null ? `${found.weightKg} kg` : "Not weighed"} />
            <Row title="Loading position" sub={[found.loadingPosition, found.trailer ? `trailer ${found.trailer}` : null].filter(Boolean).join(", ") || "Not set"} />
            <Row title="Where it is" sub={found.where ?? "Not set"} />
            {found.packed && <Row title="Packed with" sub={found.packed} />}
            {found.dueOut && <Row title="Due out" sub={day(found.dueOut)} />}
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Chip tone={found.state === "loaded" ? "ok" : found.state === "packaged" ? "plain" : "warn"}>{found.state === "loaded" ? "Loaded" : found.state === "packaged" ? "Packaged, to load" : "Not packaged yet"}</Chip>
            </View>
            {found.state === "packaged" && <Button icon="truck" label="Mark loaded" busy={busy} onPress={() => load("loaded")} />}
            {found.state === "loaded" && <Button kind="secondary" label="Not loaded after all" busy={busy} onPress={() => load("unloaded")} />}
            <Button kind="secondary" label="The build's loading list" onPress={() => router.push(`/tws/loading/${found.jobId}`)} />
          </Card>
        )}
        {found?.kind === "stored" && (
          <Card>
            <H2>{found.name}{found.quantity > 1 ? ` × ${found.quantity}` : ""}</H2>
            {found.build && <T muted>{found.build}</T>}
            <Divider />
            <Row title="Where it is" sub={found.where} />
            <Row title="Weight" sub={found.weightKg != null ? `${found.weightKg} kg each` : "Not weighed"} />
            {found.notes && <Row title="Notes" sub={found.notes} />}
          </Card>
        )}
        {!found && !camOn && (
          <>
            <Label>Or type it</Label>
            <Card>
              <Field label="The label's code, if the camera won't read it" autoCapitalize="none" value={code} onChangeText={setCode} onSubmitEditing={() => look(code)} />
              <Button kind="secondary" label="Look it up" busy={busy} disabled={!code.trim()} onPress={() => look(code)} />
            </Card>
            <Card><Empty>Scenery labels printed since 9 Dec have a QR code. Reprint older ones from the build&apos;s Packaged stage to get it.</Empty></Card>
          </>
        )}
      </Body>
    </>
  );
}
