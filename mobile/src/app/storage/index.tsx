import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Row, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { BOOKING_STATUS, CONDITIONS, CONDITION_TONE, CURRENT, ITEM_KINDS, itemCodeFrom, spanText, whoFor, type BookingRow, type ItemList } from "@/lib/availability";

type Where = "in" | "out";

// Storage (stage 7c): find a stored item by its code, name, the client's own label, the client or the booking,
// or scan its label; add a new item; and see which spaces are free. Uses the Hub's own Storage routes, so
// it's for staff with Storage. Needs a signal.
export default function StorageScreen() {
  const [q, setQ] = useState("");
  const [where, setWhere] = useState<Where>("in");
  const [d, setD] = useState<ItemList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [perm, askPerm] = useCameraPermissions();
  const scanned = useRef(false);
  const [bookings, setBookings] = useState<BookingRow[] | null>(null);
  const [allBookings, setAllBookings] = useState(false);

  // Current bookings (confirmed, live, notice given), to open one and see what's in it
  useEffect(() => {
    let live = true;
    (async () => {
      try { const r = await api<{ bookings: BookingRow[] }>("/api/storage/bookings"); if (live) setBookings(r.bookings.filter((x) => CURRENT.includes(x.status))); }
      catch (e) { if (live) setError(errorText(e)); }
    })();
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await api<ItemList>(`/api/storage/items?q=${encodeURIComponent(q.trim())}${where === "out" ? "&out=1" : ""}`);
        if (live) { setD(r); setError(null); }
      } catch (e) { if (live) setError(errorText(e)); }
      if (live) setBusy(false);
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q, where]);

  const startCamera = async () => {
    const p = perm?.granted ? perm : await askPerm();
    if (p.granted) { scanned.current = false; setCamOn(true); }
  };
  const open = (raw: string) => {
    const code = itemCodeFrom(raw);
    if (!code || scanned.current) return;
    scanned.current = true;
    setCamOn(false);
    router.push(`/storage/item/${encodeURIComponent(code)}`);
  };

  const items = d?.items ?? [];
  return (
    <>
      <BackHeader title="Storage" />
      <Body>
        <Card>
          <Row icon="plus-square" title="Add an item" sub="Check something into a booking's space, with photos and its condition" onPress={() => router.push("/storage/add")} />
          <Divider />
          <Row icon="grid" title="What's free" sub="Containers, bays, racking and cages for your dates" onPress={() => router.push("/availability/storage")} />
        </Card>
        <Label>{`Current bookings${bookings ? ` (${bookings.length})` : ""}`}</Label>
        <Card>
          {!bookings && <Empty>Loading…</Empty>}
          {bookings && !bookings.length && <Empty>No confirmed or live bookings.</Empty>}
          {(bookings ?? []).slice(0, allBookings ? 200 : 8).map((x, n) => (
            <View key={x.id}>
              {n > 0 && <Divider />}
              <Row title={`${x.number} · ${whoFor(x)}`} sub={[x.spaces.map((s) => s.space.code).join(", "), spanText(x.startDate, x.endDate), x.production?.name].filter(Boolean).join(" · ")}
                right={<Chip tone={BOOKING_STATUS[x.status]?.tone ?? "plain"}>{BOOKING_STATUS[x.status]?.label ?? x.status}</Chip>}
                onPress={() => router.push(`/storage/booking/${x.id}`)} />
            </View>
          ))}
          {bookings && bookings.length > 8 && <Button label={allBookings ? "Show fewer" : `Show all ${bookings.length}`} kind="secondary" onPress={() => setAllBookings(!allBookings)} />}
        </Card>
        <Label>Scan a label</Label>
        <Card>
          {camOn ? (
            <>
              <View style={{ height: 260, borderRadius: 8, overflow: "hidden" }}>
                <CameraView style={{ flex: 1 }} facing="back" onBarcodeScanned={(r) => open(r.data)}
                  barcodeScannerSettings={{ barcodeTypes: ["qr", "code128", "code39", "datamatrix", "ean13"] }} />
              </View>
              <Button label="Stop the camera" kind="secondary" onPress={() => setCamOn(false)} />
            </>
          ) : <Button label="Scan an item's label" icon="camera" onPress={startCamera} />}
          {perm && !perm.granted && !perm.canAskAgain && <T small muted>The camera is turned off for this app in the phone&apos;s Settings.</T>}
        </Card>
        <Label>Find an item</Label>
        <Card>
          <Field label="Search" value={q} onChangeText={setQ} placeholder="SB- code, name, their label, client or booking" autoCorrect={false} />
          <Segments<Where> value={where} onChange={setWhere} options={[{ value: "in", label: `In storage${d ? ` (${d.counts.in})` : ""}` }, { value: "out", label: `Out${d ? ` (${d.counts.out})` : ""}` }]} />
        </Card>
        {error && <ErrorText>{error}</ErrorText>}
        {d && (
          <Card>
            {!items.length && <Empty>{busy ? "Looking…" : q.trim() ? `Nothing matching “${q.trim()}”.` : where === "in" ? "Nothing in storage yet." : "Nothing is out."}</Empty>}
            {items.slice(0, 100).map((i, n) => (
              <View key={i.id} style={{ gap: 4 }}>
                {n > 0 && <Divider />}
                <Row title={`${i.code} · ${i.name}`} sub={[ITEM_KINDS[i.kind as keyof typeof ITEM_KINDS] ?? i.kind, i.quantity > 1 ? `× ${i.quantity}` : null, whoFor(i.booking), i.space ? `${i.space.code}${i.position ? `, ${i.position}` : ""}` : null].filter(Boolean).join(" · ")}
                  right={<Chip tone={CONDITION_TONE[i.condition] ?? "plain"}>{CONDITIONS[i.condition as keyof typeof CONDITIONS] ?? i.condition}</Chip>}
                  onPress={() => router.push(`/storage/item/${encodeURIComponent(i.code)}`)} />
              </View>
            ))}
            {items.length > 100 && <T small muted>{`Showing 100 of ${items.length}. Search to narrow it down.`}</T>}
          </Card>
        )}
      </Body>
    </>
  );
}
