import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Row, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { APP } from "@/lib/variant";
import { ASSET_STATUS, ASSET_TYPES, assetCodeFrom, assetDay, company, makeModel, whereText, type AssetList, type MyKit } from "@/lib/assets";

// Assets (stage 11a, 19 Dec 2026): company kit that isn't for hire. The kit you have (sign for anything
// not signed yet), scan an asset's label, or search the register. Your kit is saved for no signal; the
// scan and search need it. PSG and TWS staff, as on the website.
export default function AssetsScreen() {
  const mine = useSaved<MyKit>("assets-mine", "/api/assets/mine");
  const [q, setQ] = useState("");
  const [d, setD] = useState<AssetList | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [perm, askPerm] = useCameraPermissions();
  const scanned = useRef(false);
  const seen = useRef(false);
  const { refresh } = mine;
  useFocusEffect(useCallback(() => { if (seen.current) refresh(); seen.current = true; }, [refresh]));

  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) return;
    let live = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try { const r = await api<AssetList>(`/api/assets?q=${encodeURIComponent(s)}`); if (live) { setD(r); setError(null); } }
      catch (e) { if (live) setError(errorText(e)); }
      if (live) setBusy(false);
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  const startCamera = async () => {
    const p = perm?.granted ? perm : await askPerm();
    if (p.granted) { scanned.current = false; setCamOn(true); }
  };
  const open = (raw: string) => {
    const code = assetCodeFrom(raw);
    if (!code || scanned.current) return;
    scanned.current = true;
    setCamOn(false);
    router.push(`/assets/${encodeURIComponent(code)}`);
  };

  const kit = mine.data?.kit ?? [];
  const unsigned = kit.filter((k) => !k.signedAt && !k.cage).length;
  const list = d?.assets ?? [];
  return (
    <>
      <BackHeader title="Assets" />
      <Body refreshing={mine.loading && !!mine.data} onRefresh={mine.refresh}>
        <SavedLine online={mine.online} savedAt={mine.savedAt} error={mine.error} />
        <Label>{`Kit you have${mine.data ? ` (${kit.length})` : ""}`}</Label>
        <Card>
          {!mine.data && <Empty>Loading…</Empty>}
          {mine.data && !kit.length && <Empty>Nothing is signed out to you.</Empty>}
          {unsigned > 0 && <T small>{`${unsigned === 1 ? "One item needs" : `${unsigned} items need`} your signature: open it to sign for it.`}</T>}
          {kit.map((k, n) => (
            <View key={k.id}>
              {n > 0 && <Divider />}
              <Row title={`${k.asset.number} · ${k.asset.name}`}
                sub={[makeModel(k.asset), company(k.asset.entity), k.cage ? "From the tool cage" : `Since ${assetDay(k.issuedAt)}`, k.dueBack ? `back by ${assetDay(k.dueBack)}` : null].filter(Boolean).join(" · ")}
                right={k.cage ? <Chip>Cage</Chip> : k.signedAt ? <Chip tone="ok">Signed</Chip> : <Chip tone="warn">Sign for it</Chip>}
                onPress={() => router.push(`/assets/${encodeURIComponent(k.asset.number)}`)} />
            </View>
          ))}
        </Card>

        <Label>Scan a label</Label>
        <Card>
          {camOn ? (
            <>
              <View style={{ height: 260, borderRadius: 8, overflow: "hidden" }}>
                <CameraView style={{ flex: 1 }} facing="back" onBarcodeScanned={(r) => open(r.data)} barcodeScannerSettings={{ barcodeTypes: ["qr", "code128", "code39"] }} />
              </View>
              <Button label="Stop the camera" kind="secondary" onPress={() => setCamOn(false)} />
            </>
          ) : <Button label="Scan an asset's label" icon="camera" onPress={startCamera} />}
          {perm && !perm.granted && !perm.canAskAgain && <T small muted>The camera is turned off for this app in the phone&apos;s Settings.</T>}
        </Card>

        <Label>Find an asset</Label>
        <Card>
          <Field label="Search" value={q} onChangeText={setQ} placeholder="A- number, name, make, serial or who has it" autoCorrect={false} autoCapitalize="none" />
        </Card>
        {error && <ErrorText>{error}</ErrorText>}
        {q.trim().length >= 2 && (
          <Card>
            {!d && <Empty>Looking…</Empty>}
            {d && !list.length && <Empty>{busy ? "Looking…" : `Nothing matching “${q.trim()}”.`}</Empty>}
            {list.slice(0, 50).map((a, n) => (
              <View key={a.id}>
                {n > 0 && <Divider />}
                <Row title={`${a.number} · ${a.name}`} sub={[ASSET_TYPES[a.type] ?? a.type, makeModel(a), whereText(a)].filter(Boolean).join(" · ")}
                  right={<Chip tone={ASSET_STATUS[a.status]?.tone ?? "plain"}>{ASSET_STATUS[a.status]?.label ?? a.status}</Chip>}
                  onPress={() => router.push(`/assets/${encodeURIComponent(a.number)}`)} />
              </View>
            ))}
            {list.length > 50 && <T small muted>{`Showing 50 of ${list.length}. Search to narrow it down.`}</T>}
          </Card>
        )}
        <Label>Company kit</Label>
        <Card>
          <Row icon="truck" title="Kit out on shows" sub="Scan kit out to a show or site, and back at the get-out" onPress={() => router.push("/assets/out")} />
          <Divider />
          <Row icon="check-circle" title="Stock check" sub="The yearly count: scan everything, place by place" onPress={() => router.push("/assets/count")} />
          {APP === "tws" && (<><Divider /><Row icon="lock" title="Tool cage" sub="Sign a tool out to yourself, and put it back" onPress={() => router.push("/assets/cage")} /></>)}
        </Card>
      </Body>
    </>
  );
}
