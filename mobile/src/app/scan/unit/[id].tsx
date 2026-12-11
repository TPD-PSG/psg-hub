import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Empty, ErrorText, Field, Label, Segments, T } from "@/components/ui";
import { HubImage } from "@/components/HubImage";
import { api, errorText } from "@/lib/api";
import type { Photo } from "@/lib/photo";
import { PhotoPicker, sendPhotos } from "@/components/KitParts";
import { conditionBody, type HireUnit } from "@/lib/kit";
import type { HireView } from "@/lib/office";

// How one unit came back from a hire (stage 7l): OK, damaged (say what's wrong; it goes into repair and
// can't go out again until it's fixed) or missing (marked lost). Damage photos go on the hire and the
// repair. An optional charge goes on the hire for the office to invoice. Needs a signal, like scanning.
type Condition = "ok" | "damaged" | "missing";

export default function CheckInUnit() {
  const { id, hire } = useLocalSearchParams<{ id: string; hire: string }>();
  const [row, setRow] = useState<HireUnit | null>(null);
  const [hireNo, setHireNo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [condition, setCondition] = useState<Condition>("damaged");
  const [note, setNote] = useState("");
  const [charge, setCharge] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const v = await api<HireView>(`/api/rentals/hires/${hire}/warehouse`);
      const r = (v.hire.units ?? []).find((u) => u.id === Number(id)) ?? null;
      setHireNo(v.hire.number);
      setRow(r);
      if (r && r.condition && r.condition !== "ok") { setCondition(r.condition as Condition); setNote(r.note ?? ""); }
      setError(r ? null : "That unit isn't on this hire.");
    } catch (e) { setError(errorText(e)); }
  }, [hire, id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const save = async () => {
    const b = conditionBody({ condition, note, charge });
    if ("error" in b) { setError(b.error); return; }
    setBusy(true); setError(null);
    try {
      await api(`/api/rentals/hire-units/${id}`, { method: "PATCH", json: b.json });
      if (condition === "damaged") await sendPhotos(photos, { hireUnitId: Number(id) });
      setDone(condition === "damaged" ? "Marked damaged. It's gone into repair and can't go out until it's fixed." : condition === "missing" ? "Marked missing." : "Marked OK: it's back in service.");
      setPhotos([]);
      await load();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const u = row?.unit;
  return (
    <>
      <BackHeader title={hireNo || "Check in"} />
      <Body>
        {error && <ErrorText>{error}</ErrorText>}
        {!row ? <Card><Empty>{error ? "Couldn't open this unit." : "Loading…"}</Empty></Card> : (
          <>
            <Card>
              <T bold>{u!.product.name}</T>
              <T muted small>{[u!.barcode, u!.serial && `Serial ${u!.serial}`].filter(Boolean).join(" · ")}</T>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {!row.backAt ? <Chip tone="warn">Not checked in yet</Chip> : row.condition === "damaged" ? <Chip tone="danger">Damaged</Chip> : row.condition === "missing" ? <Chip tone="danger">Missing</Chip> : <Chip tone="ok">Back OK</Chip>}
                {row.photos.length > 0 && <Chip>{`${row.photos.length} photo${row.photos.length === 1 ? "" : "s"}`}</Chip>}
              </View>
              {row.note ? <T small>{row.note}</T> : null}
              {row.photos.length > 0 && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {row.photos.map((p) => <HubImage key={p.id} path={`/api/rentals/photos/${p.id}`} size={72} />)}
                </View>
              )}
            </Card>
            {done && <Card><T>{done}</T></Card>}
            <Label>How did it come back?</Label>
            <Card>
              <Segments value={condition} onChange={setCondition} options={[{ value: "ok", label: "OK" }, { value: "damaged", label: "Damaged" }, { value: "missing", label: "Missing" }]} />
              {condition !== "ok" && (
                <>
                  <Field label={condition === "damaged" ? "What's wrong with it?" : "Note (optional)"} value={note} onChangeText={setNote} multiline placeholder={condition === "damaged" ? "e.g. Cracked lens, bent yoke" : "e.g. Not in the case when it came back"} />
                  <Field label="Charge the client (optional, £ ex VAT)" value={charge} onChangeText={setCharge} keyboardType="decimal-pad" placeholder="Leave blank to decide later" hint="It goes on the hire for the office to invoice." />
                </>
              )}
              {condition === "damaged" && (
                <>
                  <Label>Damage photos</Label>
                  <PhotoPicker photos={photos} setPhotos={setPhotos} />
                </>
              )}
              {condition === "ok" && <T small muted>{"If it was marked damaged by mistake, this puts it back in service and closes the repair (if no work's been done on it)."}</T>}
              <Button label={condition === "damaged" ? "Mark it damaged" : condition === "missing" ? "Mark it missing" : "Mark it OK"} icon="check" onPress={save} busy={busy} />
            </Card>
            <Button label="Back to the hire" kind="secondary" onPress={() => router.back()} />
          </>
        )}
      </Body>
    </>
  );
}
