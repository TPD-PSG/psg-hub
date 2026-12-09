import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Empty, H2, Label, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { callNumber, day, openMaps, type Stay } from "@/lib/crew";

// Your stay (stage 3, added 9 Dec): your own hotel from the booking's Accommodation section. Hotel,
// address with Directions, Call hotel, check in and out, nights, booking ref, who booked it, breakfast,
// van parking, the office's notes, and who else from the crew is there. Saved for no signal.
export default function StayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<{ stays: Stay[] }>("crew-stays", "/api/crew-app/stays");
  const x = s.data?.stays.find((y) => String(y.id) === id);
  if (!x) return (<><BackHeader title="Your stay" /><Body><SavedLine online={s.online} savedAt={s.savedAt} error={s.error} /><Card><Empty>{s.data ? "This stay isn't booked for you any more." : "Loading…"}</Empty></Card></Body></>);
  const line = (label: string, value: string) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}><T muted>{label}</T><T bold style={{ flexShrink: 1, textAlign: "right" }}>{value}</T></View>
  );
  return (
    <>
      <BackHeader title="Your stay" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{x.hotel}</H2>
          {x.address ? <T muted>{x.address}</T> : <T muted>No address on file: ask the office.</T>}
          <Button icon="navigation" label="Directions" onPress={() => openMaps(x.address ? `${x.hotel}, ${x.address}` : x.hotel)} />
          {x.phone ? <Button kind="secondary" icon="phone" label={`Call hotel (${x.phone})`} onPress={() => callNumber(x.phone!)} /> : null}
        </Card>
        <Card>
          {line("Check in", day(x.checkIn))}
          {line("Check out", day(x.checkOut))}
          {line("Nights", String(x.nights))}
          {line("Booking ref", x.ref ?? "Not given yet")}
          {x.bookedBy ? line("Booked by", x.bookedBy) : null}
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Chip tone={x.breakfast ? "ok" : "plain"}>{x.breakfast ? "Breakfast included" : "No breakfast"}</Chip>
            {x.vanParking && <Chip tone="ok">Van parking</Chip>}
          </View>
        </Card>
        {x.notes && (<><Label>From the office</Label><Card><T>{x.notes}</T></Card></>)}
        <Label>{x.others.length ? `Also staying (${x.others.length})` : "Also staying"}</Label>
        <Card>{x.others.length ? x.others.map((o, i) => <T key={i}><T bold>{o.name}</T> <T muted>· {o.role}</T></T>) : <Empty>Nobody else from the crew on these nights.</Empty>}</Card>
        <Card><Row icon="calendar" title={x.job} sub={`${x.role} · open the shift`} onPress={() => router.push(`/shift/${x.pickId}`)} /></Card>
        <T small muted>Saved on this phone, so you can find it with no signal. If the hotel can&apos;t find your booking, call the office.</T>
      </Body>
    </>
  );
}
