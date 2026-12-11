import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, Label, Row, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useMe } from "@/lib/session";
import { day, todayIso } from "@/lib/crew";
import type { Photo } from "@/lib/photo";
import { PassFail, PhotoPicker, sendPhotos } from "@/components/KitParts";
import { CHECK_STATE_LABEL, CHECK_STATE_TONE, REPAIR_SOURCE, UNIT_STATUS, checkName, dueDay, repairWhere, type Repair, type UnitInfo } from "@/lib/kit";

// One rental unit by its barcode (stage 7l): what it is and where, each inspection it needs (PAT, LOLER…)
// with a pass or fail to record here, its open repairs, and Report a fault (with photos). A failed check
// or a fault puts it into repair: it can't go out on a hire until it's fixed. Needs a signal.
export default function KitUnit() {
  const { space, code } = useLocalSearchParams<{ space: string; code: string }>();
  const me = useMe();
  const [x, setX] = useState<UnitInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Recording a check
  const [checkId, setCheckId] = useState<number | null>(null);
  const [passed, setPassed] = useState<boolean | null>(null);
  const [doneBy, setDoneBy] = useState(me.name);
  const [doneOn, setDoneOn] = useState(todayIso());
  const [notes, setNotes] = useState("");
  // Reporting a fault
  const [reporting, setReporting] = useState(false);
  const [fault, setFault] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);

  const load = useCallback(async () => {
    try { setX(await api<UnitInfo>(`/api/staff-app/rentals/unit?space=${encodeURIComponent(space)}&code=${encodeURIComponent(code)}`)); setError(null); }
    catch (e) { setError(errorText(e)); }
  }, [space, code]);
  // Coming back (from a repair, say): fresh details, and the last message is out of date
  useFocusEffect(useCallback(() => { load(); return () => setDone(null); }, [load]));

  const record = async () => {
    if (passed === null) { setError("Did it pass or fail?"); return; }
    if (!doneBy.trim()) { setError("Who did it?"); return; }
    if (passed === false && !notes.trim()) { setError("Say what failed"); return; }
    setBusy(true); setError(null);
    try {
      const r = await api<{ message: string }>(`/api/spaces/${encodeURIComponent(space)}/rentals/inspections`, { json: { barcode: x!.unit.barcode, checkId, passed, doneBy: doneBy.trim(), doneAt: doneOn, notes: notes.trim() || null } });
      setDone(r.message); setCheckId(null); setPassed(null); setNotes("");
      await load();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const report = async () => {
    if (!fault.trim()) { setError("Say what's wrong with it"); return; }
    setBusy(true); setError(null);
    try {
      const r = await api<Repair>(`/api/spaces/${encodeURIComponent(space)}/rentals/repairs`, { json: { barcode: x!.unit.barcode, fault: fault.trim() } });
      await sendPhotos(photos, { repairId: r.id });
      setDone("Fault reported. It's in repair and can't go out until it's fixed."); setReporting(false); setFault(""); setPhotos([]);
      await load();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const u = x?.unit;
  const open = (r: Repair) => router.push(`/kit/repair/${r.id}?space=${encodeURIComponent(space)}`);
  return (
    <>
      <BackHeader title={u ? u.barcode : "Unit"} />
      <Body>
        {error && <ErrorText>{error}</ErrorText>}
        {!x ? <Card><Empty>{error ? "Couldn't find that unit." : "Loading…"}</Empty></Card> : (
          <>
            <Card>
              <T bold>{u!.product.name}</T>
              <T muted small>{[u!.barcode, u!.serial && `Serial ${u!.serial}`, u!.product.category].filter(Boolean).join(" · ")}</T>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <Chip tone={u!.status === "available" ? "ok" : "danger"}>{UNIT_STATUS[u!.status] ?? u!.status}</Chip>
                {u!.outOn && <Chip>{`Out on ${u!.outOn.number}`}</Chip>}
              </View>
              {u!.location ? <T small>{`Lives at ${u!.location}`}</T> : null}
              {u!.notes ? <T small muted>{u!.notes}</T> : null}
            </Card>
            {done && <Card><T>{done}</T></Card>}

            <Label>Inspections</Label>
            <Card>
              {!x.checks.length ? <Empty>{"This product doesn't need any checks. They're set on the product on the Hub's Kit page."}</Empty> : x.checks.map((c, i) => (
                <View key={c.checkId} style={{ gap: 8 }}>
                  {i > 0 && <Divider />}
                  <Row icon="zap" title={c.name}
                    sub={[c.lastDone ? `Last ${day(c.lastDone)}${c.doneBy ? ` by ${c.doneBy}` : ""}` : "Never done", c.nextDue && c.state !== "failed" && `next due ${dueDay(c.nextDue)}`, `every ${c.intervalMonths} month${c.intervalMonths === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
                    right={<Chip tone={CHECK_STATE_TONE[c.state]}>{CHECK_STATE_LABEL[c.state]}</Chip>}
                    onPress={() => { setCheckId(checkId === c.checkId ? null : c.checkId); setPassed(null); setDone(null); setError(null); }} />
                  {checkId === c.checkId && (
                    <View style={{ gap: 10 }}>
                      <PassFail value={passed} onChange={setPassed} />
                      <Field label="Done by" value={doneBy} onChangeText={setDoneBy} hint="You, or the contractor who tested it" />
                      <DateField label="Done on" value={doneOn} onChange={setDoneOn} />
                      <Field label={passed === false ? "What failed?" : "Notes (optional)"} value={notes} onChangeText={setNotes} multiline />
                      {passed === false && <T small danger>{"A fail puts it into repair. It can't go out until it's fixed and passes again."}</T>}
                      <Button label={passed === false ? "Record the fail" : "Record it"} icon="check" onPress={record} busy={busy} />
                    </View>
                  )}
                </View>
              ))}
              {x.checks.length > 0 && checkId === null && <T small muted>Tap a check to record a result.</T>}
            </Card>

            <Label>{`Open repairs (${x.repairs.length})`}</Label>
            <Card>
              {!x.repairs.length ? <Empty>No open repairs.</Empty> : x.repairs.map((r, i) => (
                <View key={r.id}>
                  {i > 0 && <Divider />}
                  <Row icon="tool" title={r.fault} sub={`${REPAIR_SOURCE[r.source] ?? r.source} ${day(r.createdAt.slice(0, 10))}${r.hire ? ` · ${r.hire.number}` : ""}`} right={<Chip tone="warn">{repairWhere(r)}</Chip>} onPress={() => open(r)} />
                </View>
              ))}
              {reporting ? (
                <View style={{ gap: 10 }}>
                  <Field label="What's wrong with it?" value={fault} onChangeText={setFault} multiline placeholder="e.g. Flickers when tilted" />
                  <PhotoPicker photos={photos} setPhotos={setPhotos} />
                  <Button label="Report the fault" icon="alert-triangle" onPress={report} busy={busy} />
                  <Button label="Cancel" kind="secondary" onPress={() => { setReporting(false); setFault(""); setPhotos([]); }} />
                </View>
              ) : u!.status !== "retired" && <Button label="Report a fault" kind="secondary" icon="alert-triangle" onPress={() => { setReporting(true); setDone(null); }} />}
            </Card>

            {x.history.length > 0 && (
              <>
                <Label>Recent results</Label>
                <Card>
                  {x.history.map((h, i) => (
                    <View key={h.id} style={{ gap: 2 }}>
                      {i > 0 && <Divider />}
                      <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <Chip tone={h.passed ? "ok" : "danger"}>{h.passed ? "Passed" : "Failed"}</Chip>
                        <T bold>{h.doneAt ? day(h.doneAt) : ""}</T>
                        <T small muted>{`${checkName(h)} · by ${h.doneBy}`}</T>
                      </View>
                      {h.notes ? <T small muted>{h.notes}</T> : null}
                    </View>
                  ))}
                </Card>
              </>
            )}
          </>
        )}
      </Body>
    </>
  );
}
