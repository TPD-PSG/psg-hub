import { useCallback, useRef, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Row, SavedLine, Segments, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { day } from "@/lib/crew";
import { CHECK_STATE_LABEL, CHECK_STATE_TONE, REPAIR_SOURCE, dueDay, inspectionsKey, repairWhere, repairsKey, worstState, type Inspections, type RepairList } from "@/lib/kit";
import type { Rentals } from "@/lib/office";

// Kit repairs and checks (stage 7l, 11 Dec 2026), for staff of a rentals space: open repairs, units
// whose inspections (PAT, LOLER…) are failed, overdue, never done or due soon, and a unit look-up by its
// barcode (camera or typed) to record a check or report a fault. The lists are kept for no signal.
type Tab = "repairs" | "checks";
const CODES = ["code128", "code39", "code93", "qr", "ean13", "ean8", "datamatrix", "itf14", "upc_a"] as const;

export default function Kit() {
  const spaces = useSaved<Rentals>("staff-rentals", "/api/staff-app/rentals");
  const list = spaces.data?.spaces ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const space = picked ?? list[0]?.slug ?? null;
  const [tab, setTab] = useState<Tab>("repairs");
  const repairs = useSaved<RepairList>(space ? repairsKey(space) : "kit-repairs", space ? `/api/spaces/${space}/rentals/repairs` : null);
  const checks = useSaved<Inspections>(space ? inspectionsKey(space) : "kit-inspections", space ? `/api/spaces/${space}/rentals/inspections` : null);
  const [code, setCode] = useState("");
  const [camOn, setCamOn] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [perm, askPerm] = useCameraPermissions();
  const seen = useRef(false);
  const lastLook = useRef(0);
  const { refresh: r1 } = repairs, { refresh: r2 } = checks;
  useFocusEffect(useCallback(() => { if (seen.current) { r1(); r2(); } seen.current = true; }, [r1, r2]));

  const look = (raw: string) => {
    const c = raw.trim();
    if (!c || !space) return;
    if (Date.now() - lastLook.current < 1500) return; // the camera sees a code many times a second
    lastLook.current = Date.now();
    setCamOn(false); setCode("");
    router.push(`/kit/unit?space=${encodeURIComponent(space)}&code=${encodeURIComponent(c)}`);
  };
  const startCamera = async () => {
    const p = perm?.granted ? perm : await askPerm();
    if (p.granted) { setCamOn(true); setCamError(null); }
    else setCamError("The camera is switched off for this app. You can still type the barcode.");
  };

  const rp = repairs.data, ck = checks.data;
  return (
    <>
      <BackHeader title="Kit repairs and checks" />
      <Body refreshing={(repairs.loading || checks.loading) && !!rp} onRefresh={() => { repairs.refresh(); checks.refresh(); }}>
        <SavedLine online={repairs.online} savedAt={repairs.savedAt} error={repairs.error ?? checks.error ?? spaces.error} />
        {!spaces.data ? <Card><Empty>Loading…</Empty></Card> : !list.length ? <Card><Empty>{"You can't open a rentals space."}</Empty></Card> : (
          <>
            {list.length > 1 && <Segments value={space!} onChange={setPicked} options={list.map((s) => ({ value: s.slug, label: s.name }))} />}
            <Card>
              <T bold>Look up a unit</T>
              <T small muted>Scan its barcode to record a PAT test or inspection, or report a fault.</T>
              {camOn ? (
                <>
                  <View style={{ height: 220, overflow: "hidden" }}>
                    <CameraView style={{ flex: 1 }} facing="back" onBarcodeScanned={(r) => look(r.data)} barcodeScannerSettings={{ barcodeTypes: [...CODES] }} />
                  </View>
                  <Button label="Stop the camera" kind="secondary" onPress={() => setCamOn(false)} />
                </>
              ) : <Button label="Scan a barcode" icon="maximize" onPress={startCamera} />}
              {camError && <ErrorText>{camError}</ErrorText>}
              <Field label="Or type the barcode" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} returnKeyType="go" onSubmitEditing={() => look(code)} />
              {code.trim() ? <Button label="Look it up" kind="secondary" onPress={() => look(code)} /> : null}
            </Card>
            <Segments value={tab} onChange={setTab} options={[
              { value: "repairs", label: rp ? `Repairs (${rp.open.length})` : "Repairs" },
              { value: "checks", label: ck ? `Checks (${ck.rows.length})` : "Checks" },
            ]} />
            {tab === "repairs" ? (
              !rp ? <Card><Empty>Loading…</Empty></Card> : (
                <>
                  <Label>Open repairs</Label>
                  <Card>
                    {!rp.open.length ? <Empty>Nothing in repair.</Empty> : rp.open.map((r, i) => (
                      <View key={r.id}>
                        {i > 0 && <Divider />}
                        <Row icon="tool" title={`${r.unit.product.name} ${r.unit.barcode}`}
                          sub={[r.fault, `${REPAIR_SOURCE[r.source] ?? r.source} ${day(r.createdAt.slice(0, 10))}`, r.hire && r.hire.number].filter(Boolean).join(" · ")}
                          right={<Chip tone={r.where === "supplier" && !r.backAt ? "plain" : "warn"}>{repairWhere(r)}</Chip>}
                          onPress={() => router.push(`/kit/repair/${r.id}?space=${encodeURIComponent(space!)}`)} />
                      </View>
                    ))}
                  </Card>
                  {rp.closed.length > 0 && (
                    <>
                      <Label>Recently closed</Label>
                      <Card>
                        {rp.closed.slice(0, 10).map((r, i) => (
                          <View key={r.id}>
                            {i > 0 && <Divider />}
                            <Row icon="tool" title={`${r.unit.product.name} ${r.unit.barcode}`} sub={[r.workDone ?? r.fault, r.closedAt && day(r.closedAt.slice(0, 10))].filter(Boolean).join(" · ")}
                              right={<Chip tone={r.status === "fixed" ? "ok" : "plain"}>{repairWhere(r)}</Chip>}
                              onPress={() => router.push(`/kit/repair/${r.id}?space=${encodeURIComponent(space!)}`)} />
                          </View>
                        ))}
                      </Card>
                    </>
                  )}
                </>
              )
            ) : (
              !ck ? <Card><Empty>Loading…</Empty></Card> : (
                <>
                  <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                    {ck.counts.failed > 0 && <Chip tone="danger">{`${ck.counts.failed} failed`}</Chip>}
                    {ck.counts.overdue > 0 && <Chip tone="warn">{`${ck.counts.overdue} overdue`}</Chip>}
                    {ck.counts.never > 0 && <Chip tone="warn">{`${ck.counts.never} never done`}</Chip>}
                    {ck.counts.soon > 0 && <Chip>{`${ck.counts.soon} due in 30 days`}</Chip>}
                    <Chip>{`${ck.counts.units} unit${ck.counts.units === 1 ? "" : "s"} with checks`}</Chip>
                  </View>
                  <Label>Needs a check</Label>
                  <Card>
                    {!ck.rows.length ? <Empty>Every check is in date.</Empty> : ck.rows.slice(0, 100).map((r, i) => {
                      const due = r.checks.filter((c) => c.state !== "ok");
                      const worst = worstState(due);
                      return (
                        <View key={r.unit.id}>
                          {i > 0 && <Divider />}
                          <Row icon="zap" title={`${r.unit.product.name} ${r.unit.barcode}`}
                            sub={[due.map((c) => `${c.name}: ${CHECK_STATE_LABEL[c.state].toLowerCase()}${c.nextDue && c.state !== "never" && c.state !== "failed" ? ` ${dueDay(c.nextDue)}` : ""}`).join(", "), r.unit.outOn && `out on ${r.unit.outOn}`, r.unit.location].filter(Boolean).join(" · ")}
                            right={<Chip tone={CHECK_STATE_TONE[worst]}>{CHECK_STATE_LABEL[worst]}</Chip>}
                            onPress={() => look(r.unit.barcode)} />
                        </View>
                      );
                    })}
                  </Card>
                  {ck.rows.length > 100 && <T small muted>{`The first 100 of ${ck.rows.length}. The rest are on the Hub's Inspections page.`}</T>}
                </>
              )
            )}
          </>
        )}
      </Body>
    </>
  );
}
