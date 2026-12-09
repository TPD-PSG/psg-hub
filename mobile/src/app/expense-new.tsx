import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { BackHeader, Body, Button, Card, DateField, Divider, Empty, ErrorText, Field, Label, Row, Segments, T, Toggle } from "@/components/ui";
import { api, errorText, isOffline } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { useSaved } from "@/lib/session";
import { pickPhoto, type Photo } from "@/lib/photo";
import { dataUrl, day, money2, todayIso, type ExpenseData } from "@/lib/crew";

// Add an expense (stage 3): the job it was for, train / mileage (worked out at the Hub's rate) / other,
// and a photo of the receipt. With no signal it's saved with the photo and sent later.
type Kind = "train" | "mileage" | "other";

export default function NewExpense() {
  const { pick } = useLocalSearchParams<{ pick?: string }>();
  const s = useSaved<ExpenseData>("crew-expenses", "/api/crew-app/expenses");
  const [chosen, setPickId] = useState<number | null>(null);
  const [kind, setKind] = useState<Kind>("train");
  const [f, setF] = useState({ description: "", amount: "", fromPlace: "", toPlace: "", miles: "", returnTrip: true, date: null as string | null });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = s.data;
  // The job from the shift it was opened from, else the first; the date its last day so far
  const pickId = chosen ?? (d?.shifts.find((y) => String(y.pickId) === pick) ?? d?.shifts[0])?.pickId ?? null;

  if (!d) return (<><BackHeader title="Add an expense" /><Body><Card><Empty>Loading…</Empty></Card></Body></>);
  const shift = d.shifts.find((x) => x.pickId === pickId);
  const date = f.date ?? shift?.dates.filter((dt) => dt <= todayIso()).pop() ?? "";
  const miles = Number(f.miles);
  const mileTotal = miles > 0 ? Math.round(miles * (f.returnTrip ? 2 : 1) * d.mileRate * 100) / 100 : null;

  const send = async () => {
    if (!shift) return setError("Choose the job it was for");
    if (kind !== "mileage" && !photo) return setError("Add a photo of the receipt");
    setBusy(true); setError(null);
    const receipt = photo && kind !== "mileage" ? { name: photo.name, dataUrl: await dataUrl(photo.uri, photo.type) } : null;
    const json = kind === "mileage"
      ? { pickId: shift.pickId, kind, fromPlace: f.fromPlace, toPlace: f.toPlace, miles: f.miles, returnTrip: f.returnTrip, date: date || null, receipt }
      : { pickId: shift.pickId, kind, description: f.description, amount: f.amount, date: date || null, receipt };
    try {
      s.set(await api<ExpenseData>("/api/crew-app/expenses", { json }));
      router.back();
    } catch (e) {
      if (isOffline(e)) {
        await enqueue({ label: `Expense: ${kind === "mileage" ? "mileage" : f.description || kind}, ${shift.job}`, method: "POST", path: "/api/crew-app/expenses", json });
        router.back();
      } else setError(errorText(e));
    }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Add an expense" />
      <Body>
        <Label>The job it was for</Label>
        <Card>
          {d.shifts.map((x, i) => (
            <View key={x.pickId}>
              {i > 0 && <Divider />}
              <Row title={x.job} sub={`${x.role}${x.dates.length ? ` · ${day(x.dates[0])}` : ""}`} right={x.pickId === pickId ? <T bold>✓</T> : undefined} onPress={() => { setPickId(x.pickId); setF({ ...f, date: null }); }} />
            </View>
          ))}
        </Card>
        <Segments value={kind} onChange={setKind} options={[{ value: "train", label: "Train" }, { value: "mileage", label: "Mileage" }, { value: "other", label: "Other" }]} />
        <Card>
          {kind === "mileage" ? (
            <>
              <Field label="From" value={f.fromPlace} onChangeText={(v) => setF({ ...f, fromPlace: v })} placeholder="e.g. Home, Leeds" />
              <Field label="To" value={f.toPlace} onChangeText={(v) => setF({ ...f, toPlace: v })} placeholder="e.g. the venue" />
              <Field label="Miles, one way" value={f.miles} onChangeText={(v) => setF({ ...f, miles: v })} keyboardType="decimal-pad" />
              <Toggle label="There and back" value={f.returnTrip} onChange={(v) => setF({ ...f, returnTrip: v })} />
              <T small muted>{mileTotal != null ? `${money2(mileTotal)} at ${Math.round(d.mileRate * 100)}p a mile.` : `Paid at ${Math.round(d.mileRate * 100)}p a mile. No receipt needed.`}</T>
            </>
          ) : (
            <>
              <Field label={kind === "train" ? "From and to" : "What it was for"} value={f.description} onChangeText={(v) => setF({ ...f, description: v })} placeholder={kind === "train" ? "e.g. London to Manchester" : "e.g. Parking at the venue"} maxLength={200} />
              <Field label="How much (£)" value={f.amount} onChangeText={(v) => setF({ ...f, amount: v })} keyboardType="decimal-pad" />
              {photo ? <Image source={{ uri: photo.uri }} style={{ width: "100%", height: 200 }} contentFit="contain" accessibilityLabel="Your receipt" /> : null}
              <Button kind="secondary" icon="camera" label={photo ? "Change the receipt photo" : "Add a photo of the receipt"} onPress={async () => { const x = await pickPhoto(); if (x) setPhoto(x); }} />
            </>
          )}
          <DateField label="Date (optional)" value={date} onChange={(v) => setF({ ...f, date: v })} />
        </Card>
        <ErrorText>{error}</ErrorText>
        <Button label="Send" onPress={send} busy={busy} />
        <T small muted>Whoever runs the job is told. You can take it back until it&apos;s approved.</T>
      </Body>
    </>
  );
}
