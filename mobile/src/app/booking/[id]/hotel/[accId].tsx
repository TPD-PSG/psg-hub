import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, Label, Row, Segments, T, Toggle } from "@/components/ui";
import { theme as t } from "@/lib/theme";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { dayRange } from "@/lib/format";
import { gbp } from "@/lib/quotes";
import { hotelPlace, newStay, nights, PAID_BY, stayCost, stayKey, type Accommodation, type StayRow } from "@/lib/stays";

// One hotel on a crew booking (stage 7g): its details (kept in the Hub's shared Hotels directory), breakfast,
// van parking, who pays, notes, and the people staying with check-in, check-out, booking ref and rate a night.
// accId "new" adds a hotel: one from the Hotels directory, or a new one typed in (saved to the directory).
// Saving needs signal. Each person sees their own stay in the crew app (no rates).
type Draft = {
  name: string; phone: string; address: string; city: string; postcode: string;
  breakfast: boolean; vanParking: boolean; paidBy: "" | "us" | "client"; notes: string; stays: (StayRow & { rate: string })[];
};
const blank: Omit<Draft, "stays"> = { name: "", phone: "", address: "", city: "", postcode: "", breakfast: false, vanParking: false, paidBy: "", notes: "" };

export default function Hotel() {
  const { id, accId } = useLocalSearchParams<{ id: string; accId: string }>();
  const adding = accId === "new";
  const a = useSaved<Accommodation>(stayKey(id), `/api/crew/plans/${id}/accommodation`);
  const acc = a.data;
  const block = acc && !adding ? acc.blocks.find((b) => String(b.id) === accId) ?? null : null;
  const canEdit = !!acc?.canEdit;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [find, setFind] = useState("");
  const [typing, setTyping] = useState(false);
  const [newHotel, setNewHotel] = useState({ ...blank });
  const [adder, setAdder] = useState(false);
  const [removeAsk, setRemoveAsk] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // The form: what's saved, until something is changed
  const saved: Draft | null = block ? {
    name: block.hotel.name, phone: block.hotel.phone ?? "", address: block.hotel.address ?? "", city: block.hotel.city ?? "", postcode: block.hotel.postcode ?? "",
    breakfast: block.breakfast, vanParking: block.vanParking, paidBy: block.paidBy ?? "", notes: block.notes ?? "",
    stays: block.stays.map((s) => ({ ...s, rate: s.ratePerNight == null ? "" : String(s.ratePerNight) })),
  } : null;
  const d = dirty && draft ? draft : saved;
  const edit = (p: Partial<Draft>) => { if (!d) return; setDraft({ ...d, ...p }); setDirty(true); setNote(null); };
  const setStay = (i: number, p: Partial<Draft["stays"][number]>) => edit({ stays: d!.stays.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const nameOf = (pickId: number) => acc?.people.find((x) => x.pickId === pickId);

  // Add a hotel: from the directory (hotelId) or typed in
  const add = async (body: Record<string, unknown>) => {
    setBusy("add"); setError(null);
    try {
      const r = await api<Accommodation & { added: number }>(`/api/crew/plans/${id}/accommodation`, { json: body });
      a.set(r);
      router.replace(`/booking/${id}/hotel/${r.added}`);
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const save = async () => {
    if (!d || !block) return;
    const bad = d.stays.find((s) => nights(s.checkIn, s.checkOut) < 1);
    if (bad) { setError(`${nameOf(bad.pickId)?.name ?? "Someone"}: check-out must be after check-in`); return; }
    const rateBad = d.stays.find((s) => s.rate.trim() && !(Number(s.rate) >= 0));
    if (rateBad) { setError(`${nameOf(rateBad.pickId)?.name ?? "Someone"}: the rate a night is a number of pounds`); return; }
    setBusy("save"); setError(null); setNote(null);
    try {
      const r = await api<Accommodation>(`/api/crew/plans/${id}/accommodation/${block.id}`, {
        method: "PUT",
        json: {
          hotel: { name: d.name, phone: d.phone, address: d.address, city: d.city, postcode: d.postcode },
          breakfast: d.breakfast, vanParking: d.vanParking, paidBy: d.paidBy || null, notes: d.notes,
          stays: d.stays.map((s) => ({ pickId: s.pickId, checkIn: s.checkIn, checkOut: s.checkOut, bookingRef: s.bookingRef, ratePerNight: s.rate.trim() === "" ? null : Number(s.rate) })),
        },
      });
      setDirty(false); setDraft(null); a.set(r); setNote("Saved. Each person sees their own stay in the crew app.");
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const remove = async () => {
    if (!block) return;
    setBusy("remove"); setError(null);
    try {
      const r = await api<Accommodation>(`/api/crew/plans/${id}/accommodation/${block.id}`, { method: "DELETE" });
      a.set(r); router.back();
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  // ---- Adding a hotel ----
  if (adding) {
    const q = find.trim().toLowerCase();
    const hits = q && acc ? acc.hotels.filter((h) => `${h.name} ${h.city ?? ""} ${h.postcode ?? ""}`.toLowerCase().includes(q)).slice(0, 12) : [];
    return (
      <>
        <BackHeader title="Add a hotel" />
        <Body>
          {!acc ? <Card><Empty>Loading…</Empty></Card> : !canEdit ? <Card><Empty>Only people with the Crew area can add hotels.</Empty></Card> : (
            <>
              <Card>
                <Field label="Find a hotel in the Hotels directory" value={find} onChangeText={setFind} placeholder="Name, town or postcode" autoCorrect={false} />
                {q && !hits.length && <T small muted>No hotel in the directory matches. Add it below.</T>}
                {hits.map((h) => (
                  <View key={h.id}>
                    <Divider />
                    <Row icon="home" title={h.name} sub={[h.city, h.postcode].filter(Boolean).join(" · ") || null} onPress={() => add({ hotelId: h.id })} />
                  </View>
                ))}
              </Card>
              <ErrorText>{error}</ErrorText>
              {!typing ? (
                <Button kind="secondary" icon="plus" label="A hotel that isn't in the directory" onPress={() => setTyping(true)} />
              ) : (
                <Card>
                  <Label>New hotel</Label>
                  <T small muted>Saved to the Hotels directory too, so the next booking can pick it.</T>
                  <Field label="Name" value={newHotel.name} onChangeText={(v) => setNewHotel({ ...newHotel, name: v })} />
                  <Field label="Phone" value={newHotel.phone} onChangeText={(v) => setNewHotel({ ...newHotel, phone: v })} keyboardType="phone-pad" />
                  <Field label="Address" value={newHotel.address} onChangeText={(v) => setNewHotel({ ...newHotel, address: v })} />
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <View style={{ flex: 1 }}><Field label="Town" value={newHotel.city} onChangeText={(v) => setNewHotel({ ...newHotel, city: v })} /></View>
                    <View style={{ flex: 1 }}><Field label="Postcode" value={newHotel.postcode} onChangeText={(v) => setNewHotel({ ...newHotel, postcode: v })} autoCapitalize="characters" /></View>
                  </View>
                  <Button icon="check" label="Add this hotel" busy={busy === "add"} disabled={!newHotel.name.trim()}
                    onPress={() => add({ hotel: { name: newHotel.name, phone: newHotel.phone, address: newHotel.address, city: newHotel.city, postcode: newHotel.postcode } })} />
                </Card>
              )}
            </>
          )}
        </Body>
      </>
    );
  }

  // ---- One hotel ----
  const notOn = acc && d ? acc.people.filter((x) => !d.stays.some((s) => s.pickId === x.pickId)) : [];
  return (
    <>
      <BackHeader title={block?.hotel.name ?? "Hotel"} />
      <Body refreshing={a.loading && !!acc} onRefresh={() => { if (!dirty) a.refresh(); }}>
        {!acc ? <Card><Empty>Loading…</Empty></Card> : !block || !d ? <Card><Empty>This hotel isn&apos;t on the booking any more.</Empty></Card> : !canEdit ? (
          // Look only (Productions can see, only the Crew area changes it)
          <>
            <Card>
              <T bold>{block.hotel.name}</T>
              {!!hotelPlace(block.hotel) && <T small muted>{hotelPlace(block.hotel)}</T>}
              {block.hotel.phone && <Row icon="phone" title={block.hotel.phone} onPress={() => Linking.openURL(`tel:${block.hotel.phone!.replace(/\s/g, "")}`)} />}
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                {block.breakfast && <Chip>Breakfast</Chip>}
                {block.vanParking && <Chip>Van parking</Chip>}
                {block.paidBy && <Chip>{PAID_BY[block.paidBy]}</Chip>}
              </View>
              {block.notes && <T small>{block.notes}</T>}
            </Card>
            <Label>Staying</Label>
            <Card>
              {!block.stays.length ? <Empty>No one yet.</Empty> : block.stays.map((s, i) => (
                <View key={i}>
                  {i > 0 && <Divider />}
                  <Row icon="moon" title={nameOf(s.pickId)?.name ?? "Someone"} sub={`${dayRange(s.checkIn, s.checkOut)} · ${nights(s.checkIn, s.checkOut)} nights${s.bookingRef ? ` · ref ${s.bookingRef}` : ""}`} />
                </View>
              ))}
            </Card>
          </>
        ) : (
          <>
            <Card>
              <Field label="Hotel name" value={d.name} onChangeText={(v) => edit({ name: v })} />
              <Field label="Phone" value={d.phone} onChangeText={(v) => edit({ phone: v })} keyboardType="phone-pad" />
              <Field label="Address" value={d.address} onChangeText={(v) => edit({ address: v })} />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}><Field label="Town" value={d.city} onChangeText={(v) => edit({ city: v })} /></View>
                <View style={{ flex: 1 }}><Field label="Postcode" value={d.postcode} onChangeText={(v) => edit({ postcode: v })} autoCapitalize="characters" /></View>
              </View>
              <T small muted>The hotel&apos;s details are kept in the Hotels directory, shared with productions.</T>
              <Toggle label="Breakfast included" value={d.breakfast} onChange={(v) => edit({ breakfast: v })} />
              <Toggle label="Van parking" value={d.vanParking} onChange={(v) => edit({ vanParking: v })} />
              <Label>Who pays</Label>
              <Segments value={d.paidBy} onChange={(v) => edit({ paidBy: v })} options={[{ value: "", label: "Not said" }, { value: "us", label: "We pay" }, { value: "client", label: "Client pays" }]} />
              <Field label="Notes for the crew" value={d.notes} onChangeText={(v) => edit({ notes: v })} multiline placeholder="e.g. Late check-in arranged" />
            </Card>

            <Label>Staying</Label>
            <Card>
              {!d.stays.length && <Empty>No one yet. Add the people staying here.</Empty>}
              {d.stays.map((s, i) => {
                const who = nameOf(s.pickId), n = nights(s.checkIn, s.checkOut), cost = stayCost({ ...s, ratePerNight: s.rate.trim() === "" ? null : Number(s.rate) || 0 });
                return (
                  <View key={`${s.pickId}-${i}`} style={{ gap: 6 }}>
                    {i > 0 && <Divider />}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <T bold>{who?.name ?? "Someone no longer on the booking"}</T>
                        {who && <T small muted>{who.role}</T>}
                      </View>
                      <Pressable onPress={() => edit({ stays: d.stays.filter((_, j) => j !== i) })} accessibilityRole="button" accessibilityLabel={`Take ${who?.name ?? "them"} off this hotel`} hitSlop={8}>
                        <Feather name="trash-2" size={20} color={t.danger} />
                      </Pressable>
                    </View>
                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <View style={{ flex: 1 }}><DateField label="Check in" value={s.checkIn} onChange={(v) => setStay(i, { checkIn: v })} /></View>
                      <View style={{ flex: 1 }}><DateField label="Check out" value={s.checkOut} onChange={(v) => setStay(i, { checkOut: v })} /></View>
                    </View>
                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <View style={{ flex: 1 }}><Field label="Booking ref" value={s.bookingRef ?? ""} onChangeText={(v) => setStay(i, { bookingRef: v || null })} autoCapitalize="characters" autoCorrect={false} /></View>
                      <View style={{ flex: 1 }}><Field label="£ a night" value={s.rate} onChangeText={(v) => setStay(i, { rate: v })} keyboardType="decimal-pad" placeholder="Optional" /></View>
                    </View>
                    <T small muted>{n >= 1 ? `${n} night${n === 1 ? "" : "s"}${cost != null ? ` · ${gbp(cost)}` : ""}` : "Check-out must be after check-in"}</T>
                  </View>
                );
              })}
              {adder ? (
                <>
                  <Divider />
                  {!notOn.length ? <T small muted>Everyone on the booking is at this hotel.</T> : notOn.map((x) => (
                    <Row key={x.pickId} icon="user-plus" title={x.name} sub={x.role} onPress={() => { edit({ stays: [...d.stays, { ...newStay(x.pickId, acc.firstDay, acc.lastDay), rate: "" }] }); setAdder(false); }} />
                  ))}
                  <Button kind="secondary" label="Done" onPress={() => setAdder(false)} />
                </>
              ) : (
                <Button kind="secondary" icon="user-plus" label="Add someone staying" onPress={() => setAdder(true)} disabled={!acc.people.length} />
              )}
              {!acc.people.length && <T small muted>Pick people on the booking first, then add their stays.</T>}
            </Card>

            <ErrorText>{error}</ErrorText>
            {note && <T small muted>{note}</T>}
            <Button icon="check" label="Save changes" onPress={save} busy={busy === "save"} disabled={!dirty || !d.name.trim()} />
            {!removeAsk ? (
              <Button kind="danger" icon="x" label="Take this hotel off the booking" onPress={() => setRemoveAsk(true)} />
            ) : (
              <Card>
                <T bold>Take {block.hotel.name} off this booking?</T>
                <T small muted>Its stays go too, and the crew no longer see them. The Hotels directory keeps the hotel.</T>
                <Button kind="danger" label="Yes, take it off" onPress={remove} busy={busy === "remove"} />
                <Button kind="secondary" label="Keep it" onPress={() => setRemoveAsk(false)} />
              </Card>
            )}
          </>
        )}
      </Body>
    </>
  );
}
