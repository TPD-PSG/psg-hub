import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Vibration, View } from "react-native";
import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Row, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import type { HireView } from "@/lib/office";

// Scanning a hire (stage 7): point the camera at a kit barcode (or type it) to scan it out or check it in.
// The Hub's own scan route does the checking (a case brings its contents, nothing goes out twice, and the
// hire closes once everything's back). Needs a signal: each scan is checked as it happens. Checking in
// (stage 7l): a unit that came back damaged or missing is marked from the Checked in list, with photos.
type Mode = "out" | "in";
type Line = { ok: boolean; text: string; warn?: string | null };

export default function ScanHire() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [view, setView] = useState<HireView | null>(null);
  const [mode, setMode] = useState<Mode>("out");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [perm, askPerm] = useCameraPermissions();
  const last = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  const load = useCallback(async () => {
    try {
      const v = await api<HireView>(`/api/rentals/hires/${id}/warehouse`);
      setView(v); setError(null);
      setMode((m) => (v.hire.status === "out" && m === "out" && v.progress.toScan === 0 ? "in" : m));
    } catch (e) { setError(errorText(e)); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  // Back from marking a unit damaged or missing: show its new state
  const seen = useRef(false);
  useFocusEffect(useCallback(() => { if (seen.current) load(); seen.current = true; }, [load]));

  const scan = async (raw: string) => {
    const barcode = raw.trim();
    if (!barcode || busy) return;
    const now = Date.now();
    if (last.current.code === barcode && now - last.current.at < 2500) return; // the camera sees a code many times a second
    last.current = { code: barcode, at: now };
    setBusy(true);
    try {
      const r = await api<{ message: string; warning: string | null; view: HireView }>(`/api/rentals/hires/${id}/scan`, { json: { barcode, mode } });
      setView(r.view); setCode("");
      setLog((l) => [{ ok: true, text: r.message, warn: r.warning }, ...l].slice(0, 20));
      if (Platform.OS !== "web" && r.warning) Vibration.vibrate(150);
    } catch (e) {
      setLog((l) => [{ ok: false, text: `${barcode}: ${errorText(e)}` }, ...l].slice(0, 20));
      if (Platform.OS !== "web") Vibration.vibrate([0, 120, 80, 120]);
    }
    setBusy(false);
  };

  const startCamera = async () => {
    const p = perm?.granted ? perm : await askPerm();
    if (p.granted) setCamOn(true);
    else setError("The camera is switched off for this app. You can still type the barcode.");
  };

  const h = view?.hire, p = view?.progress;
  const back = (h?.units ?? []).filter((u) => u.backAt);
  return (
    <>
      <BackHeader title={h ? h.number : "Scan"} />
      <Body>
        {error && <ErrorText>{error}</ErrorText>}
        {!view ? <Card><Empty>{error ? "Couldn't open this hire." : "Loading…"}</Empty></Card> : (
          <>
            <Card>
              <T bold>{h!.title}</T>
              <T muted small>{[h!.clientName, h!.status === "out" ? "Out now" : h!.status === "returned" ? "All back" : "To go out"].filter(Boolean).join(" · ")}</T>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {p!.toScan > 0 ? <Chip tone="warn">{`${p!.toScan} still to scan out`}</Chip> : <Chip tone="ok">All scanned out</Chip>}
                {p!.outNow > 0 && <Chip>{`${p!.outNow} out`}</Chip>}
                {p!.allBack && <Chip tone="ok">All back in</Chip>}
              </View>
            </Card>
            <Segments value={mode} onChange={setMode} options={[{ value: "out", label: "Scan out" }, { value: "in", label: "Check in" }]} />
            <Card>
              {camOn ? (
                <>
                  <View style={{ height: 240, overflow: "hidden" }}>
                    <CameraView style={{ flex: 1 }} facing="back" onBarcodeScanned={busy ? undefined : (r) => scan(r.data)}
                      barcodeScannerSettings={{ barcodeTypes: ["code128", "code39", "code93", "qr", "ean13", "ean8", "datamatrix", "itf14", "upc_a"] }} />
                  </View>
                  <Button label="Stop the camera" kind="secondary" onPress={() => setCamOn(false)} />
                </>
              ) : <Button label="Scan with the camera" icon="camera" onPress={startCamera} />}
              <Field label="Or type the barcode" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} returnKeyType="go" onSubmitEditing={() => scan(code)} />
              <Button label={mode === "out" ? "Scan out" : "Check in"} kind="secondary" onPress={() => { last.current = { code: "", at: 0 }; scan(code); }} busy={busy} disabled={!code.trim()} />
            </Card>
            {log.length > 0 && (
              <>
                <Label>Just scanned</Label>
                <Card>
                  {log.map((l, i) => (
                    <View key={i} style={{ gap: 2 }}>
                      {i > 0 && <Divider />}
                      {l.ok ? <T small>{l.text}</T> : <T small danger>{l.text}</T>}
                      {l.warn && <T small muted>{l.warn}</T>}
                    </View>
                  ))}
                </Card>
              </>
            )}
            {p!.rows.length > 0 && (
              <>
                <Label>Kit list</Label>
                <Card>
                  {p!.rows.map((r, i) => (
                    <View key={r.productId} style={{ gap: 2 }}>
                      {i > 0 && <Divider />}
                      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                        <T style={{ flex: 1 }}>{r.name}</T>
                        <T bold>{mode === "in" ? `${r.back} of ${r.scanned} back` : `${r.scanned} of ${r.fromUs}`}</T>
                      </View>
                      {mode === "out" && r.toScan > 0 && r.shelves.length > 0 && <T muted small>On {r.shelves.join(", ")}</T>}
                    </View>
                  ))}
                </Card>
              </>
            )}
            {mode === "in" && back.length > 0 && (
              <>
                <Label>{`Checked in (${back.length})`}</Label>
                <Card>
                  <T small muted>Tap one to mark it damaged (with photos) or missing.</T>
                  {back.map((u, i) => (
                    <View key={u.id}>
                      {i > 0 && <Divider />}
                      <Row icon="package" title={`${u.unit.product.name} ${u.unit.barcode}`} sub={u.note} onPress={() => router.push(`/scan/unit/${u.id}?hire=${id}`)}
                        right={u.condition === "damaged" ? <Chip tone="danger">Damaged</Chip> : u.condition === "missing" ? <Chip tone="danger">Missing</Chip> : <Chip tone="ok">OK</Chip>} />
                    </View>
                  ))}
                </Card>
              </>
            )}
            <Button label="Refresh" kind="secondary" icon="refresh-cw" onPress={load} />
          </>
        )}
      </Body>
    </>
  );
}
