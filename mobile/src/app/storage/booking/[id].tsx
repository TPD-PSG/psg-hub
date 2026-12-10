import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Label, Row, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { BOOKING_STATUS, CONDITIONS, CONDITION_TONE, ITEM_KINDS, MOVE_LABEL, SPACE_KIND, dayText, spanText, whoFor, type BookingDetail, type BookingStock } from "@/lib/availability";

type Where = "in" | "out";

// One storage booking (stage 7c, 10 Dec 2026): who it's for, its dates and spaces, and the items in it
// (tap one to open it), with Add an item for this booking. Read only: the booking itself is changed on
// the website. Needs a signal.
export default function StorageBookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [d, setD] = useState<BookingDetail | null>(null);
  const [st, setSt] = useState<BookingStock | null>(null);
  const [where, setWhere] = useState<Where>("in");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [a, b] = await Promise.all([api<BookingDetail>(`/api/storage/bookings/${id}`), api<BookingStock>(`/api/storage/bookings/${id}/items`)]);
      setD(a); setSt(b); setError(null);
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  }, [id]);
  // Fresh each time it's shown, so an item just added or changed is there
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const b = d?.booking;
  const status = b ? BOOKING_STATUS[b.status] ?? { label: b.status, tone: "plain" as const } : null;
  const items = st?.items ?? [];
  const inNow = items.filter((i) => i.status === "in"), outNow = items.filter((i) => i.status === "out");
  const shown = where === "in" ? inNow : outNow;
  const pieces = (list: typeof items) => list.reduce((n, i) => n + i.quantity, 0);

  return (
    <>
      <BackHeader title={b?.number ?? "Booking"} />
      <Body refreshing={busy && !!d} onRefresh={load}>
        {error && <ErrorText>{error}</ErrorText>}
        {!b && !error && <Empty>Loading…</Empty>}
        {b && status && (
          <>
            <Card>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <T bold style={{ flex: 1 }}>{whoFor(b)}</T>
                <Chip tone={status.tone}>{status.label}</Chip>
              </View>
              {(b.production?.name || b.forWhat) && <T muted>{[b.production?.name, b.forWhat].filter(Boolean).join(" · ")}</T>}
              <T>{b.endDate ? spanText(b.startDate, b.endDate) : `From ${dayText(b.startDate)}, rolling`}</T>
              {b.minWeeks ? <T small muted>{`At least ${b.minWeeks} week${b.minWeeks === 1 ? "" : "s"}${b.noticeWeeks ? `, ${b.noticeWeeks} week${b.noticeWeeks === 1 ? "" : "s"}' notice` : ""}`}</T> : null}
              {b.noticeGivenAt && <T small muted>{`Notice given ${dayText(b.noticeGivenAt)}`}</T>}
              {b.contactName && b.client && <T small muted>{`Contact: ${b.contactName}${b.contactEmail ? `, ${b.contactEmail}` : ""}`}</T>}
              {b.depositWeeks ? <T small muted>{b.depositClearedAt ? `Deposit cleared ${dayText(b.depositClearedAt)}` : "Deposit not cleared yet"}</T> : null}
            </Card>

            <Label>{`Spaces (${b.spaces.length})`}</Label>
            <Card>
              {!b.spaces.length && <Empty>No spaces on this booking.</Empty>}
              {b.spaces.map((s, n) => (
                <View key={s.spaceId} style={{ gap: 4 }}>
                  {n > 0 && <Divider />}
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <T bold style={{ flex: 1 }}>{s.space.code}</T>
                    <T small muted>{SPACE_KIND[s.space.kind] ?? s.space.kind}</T>
                  </View>
                  <T small muted>{`${inNow.filter((i) => i.spaceId === s.spaceId).length} item${inNow.filter((i) => i.spaceId === s.spaceId).length === 1 ? "" : "s"} in it`}</T>
                </View>
              ))}
            </Card>

            <Label>Items</Label>
            <Card>
              <Segments<Where> value={where} onChange={setWhere} options={[{ value: "in", label: `In storage (${inNow.length})` }, { value: "out", label: `Out (${outNow.length})` }]} />
              {shown.length > 0 && <T small muted>{`${pieces(shown)} piece${pieces(shown) === 1 ? "" : "s"}`}</T>}
              {!shown.length && <Empty>{where === "in" ? "Nothing in storage on this booking." : "Nothing is out."}</Empty>}
              {shown.map((i, n) => (
                <View key={i.id}>
                  {n > 0 && <Divider />}
                  <Row title={`${i.code} · ${i.name}`} sub={[ITEM_KINDS[i.kind as keyof typeof ITEM_KINDS] ?? i.kind, i.quantity > 1 ? `× ${i.quantity}` : null, i.clientRef, i.space ? `${i.space.code}${i.position ? `, ${i.position}` : ""}` : null].filter(Boolean).join(" · ")}
                    right={<Chip tone={CONDITION_TONE[i.condition] ?? "plain"}>{CONDITIONS[i.condition as keyof typeof CONDITIONS] ?? i.condition}</Chip>}
                    onPress={() => router.push(`/storage/item/${encodeURIComponent(i.code)}`)} />
                </View>
              ))}
            </Card>
            {st?.block ? <T small muted>{st.block}</T> : <Button label="Add an item to this booking" icon="plus" onPress={() => router.push(`/storage/add?booking=${b.id}`)} />}

            {!!st?.moves.length && (
              <>
                <Label>Recent moves</Label>
                <Card>
                  {st.moves.slice(0, 10).map((m, n) => (
                    <View key={m.id} style={{ gap: 2 }}>
                      {n > 0 && <Divider />}
                      <T bold>{`${MOVE_LABEL[m.direction] ?? m.direction} · ${dayText(m.date)}`}</T>
                      <T small muted>{[`${m.items.length} item${m.items.length === 1 ? "" : "s"}`, m.finishedAt ? null : "not finished", m.createdBy?.name ? `by ${m.createdBy.name}` : null].filter(Boolean).join(" · ")}</T>
                      {m.note && <T small>{m.note}</T>}
                    </View>
                  ))}
                </Card>
              </>
            )}
            {b.notes && (
              <>
                <Label>Notes</Label>
                <Card><T>{b.notes}</T></Card>
              </>
            )}
          </>
        )}
      </Body>
    </>
  );
}
