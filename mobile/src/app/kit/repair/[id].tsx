import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Empty, ErrorText, Field, Label, SavedLine, Segments, T } from "@/components/ui";
import { HubImage } from "@/components/HubImage";
import { PhotoPicker, sendPhotos } from "@/components/KitParts";
import { useSaved } from "@/lib/session";
import { api, errorText } from "@/lib/api";
import { day } from "@/lib/crew";
import { gbp } from "@/lib/quotes";
import type { Photo } from "@/lib/photo";
import { REPAIR_SOURCE, closeBody, repairWhere, repairsKey, type Repair, type RepairList } from "@/lib/kit";

// One repair (stage 7l): the fault, the unit, the hire it came back damaged from, damage photos (add
// more here), and the steps: send it to a supplier and mark it back, mark it fixed (work done, cost, and
// who retested it, which records a pass on any check it failed) or write it off (the unit is retired).
// Charging the client and Finance flags stay on the Hub. Needs a signal.
type Step = "none" | "send" | "fixed" | "write_off" | "photos";

export default function KitRepair() {
  const { id, space } = useLocalSearchParams<{ id: string; space: string }>();
  const list = useSaved<RepairList>(repairsKey(space), `/api/spaces/${encodeURIComponent(space)}/rentals/repairs`);
  const [fresh, setFresh] = useState<Repair | null>(null);
  const from = list.data ? [...list.data.open, ...list.data.closed].find((r) => r.id === Number(id)) ?? null : null;
  const r = fresh && (!from || fresh.id === from.id) ? fresh : from;
  const [step, setStep] = useState<Step>("none");
  const [supplier, setSupplier] = useState("");
  const [workDone, setWorkDone] = useState("");
  const [cost, setCost] = useState("");
  const [retestBy, setRetestBy] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const act = async (json: Record<string, unknown>, said: string) => {
    setBusy(true); setError(null);
    try {
      setFresh(await api<Repair>(`/api/rentals/repairs/${id}`, { method: "PATCH", json }));
      setDone(said); setStep("none"); setSupplier(""); setWorkDone(""); setCost(""); setRetestBy("");
      list.refresh();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const addPhotos = async () => {
    if (!photos.length) { setError("Add a photo"); return; }
    setBusy(true); setError(null);
    try {
      await sendPhotos(photos, { repairId: Number(id) });
      setPhotos([]); setStep("none"); setDone("Photos added."); setFresh(null);
      await list.refresh();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const close = (action: "fixed" | "write_off") => {
    const b = closeBody(action, { workDone, cost, retestBy });
    if ("error" in b) { setError(b.error); return; }
    act(b.json, action === "fixed" ? "Marked fixed. It's back in service." : "Written off. The unit is retired.");
  };

  const open = r?.status === "open";
  const atSupplier = r?.where === "supplier" && !r.backAt;
  return (
    <>
      <BackHeader title="Repair" />
      <Body refreshing={list.loading && !!r} onRefresh={() => { setFresh(null); list.refresh(); }}>
        <SavedLine online={list.online} savedAt={list.savedAt} error={list.error} />
        {error && <ErrorText>{error}</ErrorText>}
        {!r ? <Card><Empty>{list.loading ? "Loading…" : "That repair isn't in this rentals space."}</Empty></Card> : (
          <>
            <Card>
              <T bold>{`${r.unit.product.name} ${r.unit.barcode}`}</T>
              <T>{r.fault}</T>
              <T muted small>{[`${REPAIR_SOURCE[r.source] ?? r.source} ${day(r.createdAt.slice(0, 10))}`, r.openedBy && `by ${r.openedBy.name}`, r.hire && `${r.hire.number}${r.hire.clientName ? ` (${r.hire.clientName})` : ""}`].filter(Boolean).join(" · ")}</T>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <Chip tone={r.status === "fixed" ? "ok" : open ? "warn" : "plain"}>{repairWhere(r)}</Chip>
                {r.where === "supplier" && r.sentAt && <Chip>{`Sent ${day(r.sentAt.slice(0, 10))}${r.backAt ? `, back ${day(r.backAt.slice(0, 10))}` : ""}`}</Chip>}
                {r.cost != null && <Chip>{`Cost ${gbp(r.cost)}`}</Chip>}
                {r.chargedAmount ? <Chip>{`Charged ${gbp(r.chargedAmount)}`}</Chip> : null}
              </View>
              {r.workDone ? <T small>{`Work done: ${r.workDone}`}</T> : null}
              {!open && r.closedAt ? <T small muted>{`Closed ${day(r.closedAt.slice(0, 10))}${r.closedBy ? ` by ${r.closedBy.name}` : ""}`}</T> : null}
              {open && <T small danger>{"In repair: it can't go out on a hire until it's fixed."}</T>}
            </Card>
            {done && <Card><T>{done}</T></Card>}

            <Label>{`Photos (${r.photos.length})`}</Label>
            <Card>
              {!r.photos.length ? <Empty>No photos yet.</Empty> : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {r.photos.map((p) => <HubImage key={p.id} path={`/api/rentals/photos/${p.id}`} size={88} />)}
                </View>
              )}
              {step === "photos" ? (
                <>
                  <PhotoPicker photos={photos} setPhotos={setPhotos} />
                  <Button label="Add these photos" icon="upload" onPress={addPhotos} busy={busy} disabled={!photos.length} />
                  <Button label="Cancel" kind="secondary" onPress={() => { setStep("none"); setPhotos([]); }} />
                </>
              ) : open && r.photos.length < 12 && <Button label="Add photos" kind="secondary" icon="camera" onPress={() => { setStep("photos"); setDone(null); }} />}
            </Card>

            {open && (
              <>
                <Label>What happens to it</Label>
                <Card>
                  <Segments value={step === "photos" ? "none" : step} onChange={(v) => { setStep(v); setError(null); setDone(null); }} options={[
                    ...(atSupplier ? [] : [{ value: "send" as Step, label: "Send out" }]),
                    { value: "fixed" as Step, label: "Fixed" },
                    { value: "write_off" as Step, label: "Write off" },
                  ]} />
                  {atSupplier && step === "none" && (
                    <>
                      <T small>{`It's at ${r.supplierName ?? "a supplier"}.`}</T>
                      <Button label="It's back from the supplier" icon="corner-down-left" onPress={() => act({ action: "back" }, "Marked back from the supplier.")} busy={busy} />
                    </>
                  )}
                  {step === "send" && (
                    <>
                      <Field label="Who's it going to?" value={supplier} onChangeText={setSupplier} placeholder="e.g. the maker's service centre" />
                      <Button label="Mark it sent" icon="truck" onPress={() => supplier.trim() ? act({ action: "send", supplierName: supplier.trim() }, `Marked sent to ${supplier.trim()}.`) : setError("Who's it going to?")} busy={busy} />
                    </>
                  )}
                  {step === "fixed" && (
                    <>
                      <Field label="Work done (optional)" value={workDone} onChangeText={setWorkDone} multiline placeholder="e.g. New lamp and fuse" />
                      <Field label="Cost (optional, £ ex VAT)" value={cost} onChangeText={setCost} keyboardType="decimal-pad" hint="Parts and labour" />
                      <Field label="Retested by (optional)" value={retestBy} onChangeText={setRetestBy} hint="If it failed a PAT test or inspection: who retested it. A pass is recorded." />
                      <Button label="Mark it fixed" icon="check" onPress={() => close("fixed")} busy={busy} />
                    </>
                  )}
                  {step === "write_off" && (
                    <>
                      <Field label="Why can't it be repaired?" value={workDone} onChangeText={setWorkDone} multiline />
                      <T small danger>Writing it off retires the unit: it comes off the kit you can hire.</T>
                      <Button label="Write it off" kind="danger" icon="x-circle" onPress={() => close("write_off")} busy={busy} />
                    </>
                  )}
                </Card>
                <T small muted>Charging the client for damage, and Finance flags, are on the Hub repair page.</T>
              </>
            )}
            <Button label="Back" kind="secondary" onPress={() => router.back()} />
          </>
        )}
      </Body>
    </>
  );
}
