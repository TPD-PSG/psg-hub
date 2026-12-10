import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Row, Segments, T, Toggle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { dataUrl } from "@/lib/crew";
import { pickPhoto, type Photo } from "@/lib/photo";
import { ITEM_KINDS, MAX_ITEM_PHOTOS, whoFor, type BookingItems, type BookingRow, type Condition, type ItemKind } from "@/lib/availability";

const ON = ["confirmed", "live", "ending"];
type Form = { name: string; kind: ItemKind; quantity: string; spaceId: number | null; position: string; clientRef: string; lengthMm: string; widthMm: string; heightMm: string; weightKg: string; condition: Condition; conditionNote: string; highUnitOk: boolean; notes: string };
const EMPTY: Form = { name: "", kind: "scenery", quantity: "1", spaceId: null, position: "", clientRef: "", lengthMm: "", widthMm: "", heightMm: "", weightKg: "", condition: "good", conditionNote: "", highUnitOk: false, notes: "" };

// Add a stored item (stage 7c): pick the booking, then the item goes into one of its spaces on today's check-in,
// with a new SB- code, as Check in on the website does (the deposit must have cleared). Photos and condition
// go with it. Needs a signal.
export default function AddStorageItemScreen() {
  const [bookings, setBookings] = useState<BookingRow[] | null>(null);
  const [q, setQ] = useState("");
  const { booking } = useLocalSearchParams<{ booking?: string }>(); // opened from a booking: that one to start with
  const [bookingId, setBookingId] = useState<number | null>(booking && /^\d+$/.test(booking) ? Number(booking) : null);
  const [b, setB] = useState<BookingItems | null>(null);
  const [f, setF] = useState<Form>(EMPTY);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Form>) => setF({ ...f, ...p });

  useEffect(() => {
    let live = true;
    (async () => {
      try { const r = await api<{ bookings: BookingRow[] }>("/api/storage/bookings"); if (live) setBookings(r.bookings.filter((x) => ON.includes(x.status))); }
      catch (e) { if (live) setError(errorText(e)); }
    })();
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (bookingId == null) return;
    let live = true;
    (async () => {
      try {
        const r = await api<BookingItems>(`/api/storage/bookings/${bookingId}/items`);
        if (live) { setB(r); setError(null); setF((x) => ({ ...x, spaceId: r.booking.spaces.length === 1 ? r.booking.spaces[0].space.id : null })); }
      } catch (e) { if (live) setError(errorText(e)); }
    })();
    return () => { live = false; };
  }, [bookingId]);

  const save = async () => {
    if (!f.name.trim()) { setError("Give the item a name, e.g. Truck 2 wall."); return; }
    if (!f.spaceId) { setError("Pick which space it's going in."); return; }
    if ((f.condition === "marked" || f.condition === "damaged") && !f.conditionNote.trim()) { setError("Say what the marks or damage are."); return; }
    setBusy(true); setError(null);
    try {
      const r = await api<{ made: { id: number; code: string }[] }>(`/api/storage/bookings/${bookingId}/items`, {
        method: "POST",
        json: { ...f, photos: await Promise.all(photos.map(async (p) => ({ name: p.name, dataUrl: await dataUrl(p.uri, p.type) }))) },
      });
      router.replace(`/storage/item/${encodeURIComponent(r.made[0].code)}`);
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };

  const words = q.trim().toLowerCase();
  const list = (bookings ?? []).filter((x) => !words || [x.number, whoFor(x), x.production?.name, x.forWhat].some((v) => (v ?? "").toLowerCase().includes(words)));

  if (bookingId == null) return (
    <>
      <BackHeader title="Add an item" />
      <Body>
        <Card>
          <Field label="Which booking is it for?" value={q} onChangeText={setQ} placeholder="Client, show or ST- number" autoCorrect={false} />
          <T small muted>Confirmed and live bookings. Make or confirm a booking on the website first.</T>
        </Card>
        {error && <ErrorText>{error}</ErrorText>}
        <Card>
          {bookings && !list.length && <Empty>{bookings.length ? "No booking matches." : "No confirmed or live bookings."}</Empty>}
          {!bookings && !error && <Empty>Loading…</Empty>}
          {list.slice(0, 60).map((x, n) => (
            <View key={x.id}>
              {n > 0 && <Divider />}
              <Row title={`${x.number} · ${whoFor(x)}`} sub={[x.production?.name, x.forWhat, x.spaces.map((s) => s.space.code).join(", ")].filter(Boolean).join(" · ")} onPress={() => setBookingId(x.id)} />
            </View>
          ))}
        </Card>
      </Body>
    </>
  );

  const spaces = b?.booking.spaces.map((s) => s.space) ?? [];
  return (
    <>
      <BackHeader title="Add an item" />
      <Body>
        <Card>
          <T bold>{b ? `${b.booking.number} · ${whoFor(b.booking)}` : "Loading…"}</T>
          <Button label="Pick another booking" kind="secondary" onPress={() => { setBookingId(null); setB(null); }} />
        </Card>
        {b?.block ? <ErrorText>{b.block}</ErrorText> : b && (
          <>
            <Card>
              <Field label="What is it?" value={f.name} onChangeText={(v) => set({ name: v })} placeholder="e.g. Truck 2 wall" />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {(Object.keys(ITEM_KINDS) as ItemKind[]).map((k) => (
                  <Pressable key={k} onPress={() => set({ kind: k })} accessibilityRole="button" accessibilityState={{ selected: f.kind === k }}>
                    <Chip tone={f.kind === k ? "ok" : "plain"}>{ITEM_KINDS[k]}</Chip>
                  </Pressable>
                ))}
              </View>
              <Field label="How many" value={f.quantity} onChangeText={(v) => set({ quantity: v })} keyboardType="number-pad" />
              <Field label="Their label or piece number (optional)" value={f.clientRef} onChangeText={(v) => set({ clientRef: v })} autoCorrect={false} />
            </Card>
            <Label>Where it goes</Label>
            <Card>
              {spaces.length ? <Segments<string> value={String(f.spaceId ?? "")} onChange={(v) => set({ spaceId: Number(v) })} options={spaces.map((s) => ({ value: String(s.id), label: s.code }))} /> : <Empty>This booking has no spaces.</Empty>}
              <Field label="Where in the space (optional)" value={f.position} onChangeText={(v) => set({ position: v })} placeholder="e.g. Back left" />
              {spaces.some((s) => s.stackedOnId != null) && <Toggle label="OK for a high unit" sub="The top box of a double stack only takes items marked OK" value={f.highUnitOk} onChange={(v) => set({ highUnitOk: v })} />}
            </Card>
            <Label>Size (optional)</Label>
            <Card>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Length mm" value={f.lengthMm} onChangeText={(v) => set({ lengthMm: v })} keyboardType="number-pad" /></View>
                <View style={{ flex: 1 }}><Field label="Width mm" value={f.widthMm} onChangeText={(v) => set({ widthMm: v })} keyboardType="number-pad" /></View>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Height mm" value={f.heightMm} onChangeText={(v) => set({ heightMm: v })} keyboardType="number-pad" /></View>
                <View style={{ flex: 1 }}><Field label="Weight kg" value={f.weightKg} onChangeText={(v) => set({ weightKg: v })} keyboardType="decimal-pad" /></View>
              </View>
            </Card>
            <Label>Condition</Label>
            <Card>
              <Segments<Condition> value={f.condition} onChange={(v) => set({ condition: v })} options={[{ value: "good", label: "Good" }, { value: "marked", label: "Marked" }, { value: "damaged", label: "Damaged" }]} />
              <Field label={f.condition === "good" ? "Condition note (optional)" : "What the marks or damage are"} value={f.conditionNote} onChangeText={(v) => set({ conditionNote: v })} multiline />
              <Field label="Notes (optional)" value={f.notes} onChangeText={(v) => set({ notes: v })} multiline />
            </Card>
            <Label>{`Photos (${photos.length} of ${MAX_ITEM_PHOTOS})`}</Label>
            <Card>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {photos.map((p, n) => (
                  <Pressable key={p.uri} onPress={() => setPhotos(photos.filter((_, j) => j !== n))} accessibilityRole="button" accessibilityLabel="Photo: tap to take it off">
                    <Image source={{ uri: p.uri }} style={{ width: 72, height: 72, borderRadius: 8 }} />
                  </Pressable>
                ))}
              </View>
              {photos.length > 0 && <T small muted>Tap a photo to take it off.</T>}
              {photos.length < MAX_ITEM_PHOTOS && <Button kind="secondary" icon="camera" label="Take or add a photo" onPress={async () => { const p = await pickPhoto(); if (p) setPhotos([...photos, p]); }} />}
            </Card>
            {error && <ErrorText>{error}</ErrorText>}
            <Button label="Check it in" icon="check" busy={busy} onPress={save} />
            <T small muted>It gets the next SB- code and goes on today&apos;s check-in. Print its label from the website.</T>
          </>
        )}
        {!b && error && <ErrorText>{error}</ErrorText>}
      </Body>
    </>
  );
}
