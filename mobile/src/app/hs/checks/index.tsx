import { useCallback, useRef, useState } from "react";
import { Platform, Vibration, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Label, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { day } from "@/lib/crew";
import { CHECKS_KEY, STATUS_LABEL, STATUS_TONE, checkIdFromCode, type ChecksData } from "@/lib/hsChecks";

// Site checks (stage 7k): the group's inspections and checks that are due, overdue or failed, open
// actions from failed checks, and a scanner for the QR label on the kit. TWS machine and Rentals kit
// checks are logged where they live (the TWS app, the Hub), so they aren't listed here. Saved for no signal.
export default function ChecksScreen() {
  const s = useSaved<ChecksData>(CHECKS_KEY, "/api/hs/checks");
  const x = s.data;
  const [camOn, setCamOn] = useState(false);
  const [perm, askPerm] = useCameraPermissions();
  const [scanError, setScanError] = useState<string | null>(null);
  const last = useRef("");
  const { online, refresh } = s;
  useFocusEffect(useCallback(() => { if (online) refresh(); }, [online, refresh]));

  const scanned = (code: string) => {
    if (code === last.current) return;
    last.current = code;
    const id = checkIdFromCode(code);
    if (!id) {
      setScanError("That QR isn't a check label. Check labels are printed from the check's page in the Hub.");
      if (Platform.OS !== "web") Vibration.vibrate([0, 120, 80, 120]);
      return;
    }
    if (Platform.OS !== "web") Vibration.vibrate(60);
    setCamOn(false); setScanError(null); last.current = "";
    router.push(`/hs/checks/${id}`);
  };
  const startCam = async () => {
    const p = perm?.granted ? perm : await askPerm();
    if (!p?.granted) return setScanError("The camera's turned off for this app: switch it on in Settings to scan labels.");
    last.current = ""; setScanError(null); setCamOn(true);
  };

  if (!x) return (<><BackHeader title="Site checks" /><Body><Card>{s.error ? <ErrorText>{s.error}</ErrorText> : <Empty>Loading…</Empty>}</Card></Body></>);
  const site = x.lines.filter((l) => l.source === "site" && l.id != null);
  const now = site.filter((l) => l.status !== "ok" && l.status !== "first");
  const later = site.filter((l) => l.status === "ok" || l.status === "first");
  const mine = x.actions.filter((a) => a.canClose);

  const line = (l: (typeof site)[number], i: number) => (
    <View key={l.key}>
      {i > 0 && <Divider />}
      <Row icon="clipboard" title={l.name}
        sub={[l.company, l.place, l.often, l.status === "failed" ? "failed last time" : l.due ? `due ${day(l.due)}` : null].filter(Boolean).join(" · ")}
        right={<Chip tone={STATUS_TONE[l.status]}>{STATUS_LABEL[l.status]}</Chip>}
        onPress={() => router.push(`/hs/checks/${l.id}`)} />
    </View>
  );

  return (
    <>
      <BackHeader title="Site checks" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {camOn ? (
          <Card>
            <View style={{ height: 320, overflow: "hidden" }}>
              <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={(r) => scanned(r.data)} />
            </View>
            <T small muted>Point it at the QR on the check&apos;s label.</T>
            <Button kind="secondary" label="Stop the camera" onPress={() => setCamOn(false)} />
          </Card>
        ) : (
          <Button icon="maximize" label="Scan a check label" onPress={startCam} />
        )}
        {scanError && <ErrorText>{scanError}</ErrorText>}

        {mine.length > 0 && (<>
          <Label>{`Actions from failed checks (${mine.length})`}</Label>
          <Card>
            {mine.map((a, i) => (
              <View key={a.recordId}>
                {i > 0 && <Divider />}
                <Row icon="alert-triangle" title={a.check} sub={[a.text, a.owner && `down to ${a.owner}`, a.due && `by ${day(a.due)}`].filter(Boolean).join(" · ")}
                  right={<Chip tone={a.overdue ? "danger" : "warn"}>{a.overdue ? "Late" : "Open"}</Chip>}
                  onPress={() => router.push(`/hs/checks/${a.checkId}`)} />
              </View>
            ))}
          </Card>
        </>)}

        <Label>{now.length ? `Due now (${now.length})` : "Due now"}</Label>
        <Card>
          {now.length === 0 ? <Empty>Nothing due or overdue.</Empty> : now.map(line)}
        </Card>

        {later.length > 0 && (<>
          <Label>Coming up</Label>
          <Card>{later.map(line)}</Card>
        </>)}
        {site.length === 0 && <T muted>No site checks set up for your companies yet. H&amp;S leads set them up in the Hub.</T>}
      </Body>
    </>
  );
}
