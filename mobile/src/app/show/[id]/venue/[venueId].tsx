import { useState } from "react";
import { Linking, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Empty, ErrorText, H2, Label, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { callNumber, openMaps, span } from "@/lib/crew";
import { openShowFile, showKey, type Pair, type ShowView } from "@/lib/show";

// A show's venue (stage 4): address and directions, stage door, getting in and parking, the stage, emergency
// info, venue contacts and the documents the office chose. Saved for no signal.
export default function VenueScreen() {
  const { id, venueId } = useLocalSearchParams<{ id: string; venueId: string }>();
  const s = useSaved<ShowView>(showKey(id), `/api/crew-app/shows/${id}`);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const v = s.data?.venues.find((y) => String(y.id) === venueId);
  if (!v) return (<><BackHeader title="Venue" /><Body><SavedLine online={s.online} savedAt={s.savedAt} error={s.error} /><Card><Empty>{s.data ? "This venue isn't on the show any more." : "Loading…"}</Empty></Card></Body></>);

  const pairs = (rows: Pair[]) => rows.map((p) => (
    <View key={p.label} style={{ gap: 2 }}><T small muted>{p.label}</T><T>{p.value}</T></View>
  ));
  const open = async (d: { id: number; name: string; mime: string }) => {
    setOpening(d.id); setError(null);
    try { await openShowFile(id, "venueDoc", d.id, d.name, d.mime); } catch (e) { setError(e instanceof Error ? e.message : "That didn't open."); }
    setOpening(null);
  };
  return (
    <>
      <BackHeader title={v.name} />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{v.name}</H2>
          {v.stops.length > 0 && <T muted>{v.stops.map((st) => span(st.from, st.to)).join(", ")}</T>}
          <T muted>{v.address ?? "No address on file: ask the office."}</T>
          <Button icon="navigation" label="Directions" onPress={() => openMaps(v.address ? `${v.name}, ${v.address}` : v.name)} />
          {v.phone && <Button kind="secondary" icon="phone" label={`Call the venue (${v.phone})`} onPress={() => callNumber(v.phone!)} />}
        </Card>

        {(v.stageDoor || v.stageDoorPhone) && (<>
          <Label>Stage door</Label>
          <Card>
            {v.stageDoor && <T>{v.stageDoor}</T>}
            {v.stageDoor && <Button kind="secondary" icon="navigation" label="Directions to the stage door" onPress={() => openMaps(v.stageDoor!)} />}
            {v.stageDoorPhone && <Button kind="secondary" icon="phone" label={`Call stage door (${v.stageDoorPhone})`} onPress={() => callNumber(v.stageDoorPhone!)} />}
          </Card>
        </>)}

        <Label>Getting in</Label>
        <Card>{v.access.length ? pairs(v.access) : <Empty>No get-in details yet.</Empty>}</Card>

        <Label>Parking</Label>
        <Card>{v.parking ? <T>{v.parking}</T> : <Empty>No parking notes yet.</Empty>}</Card>

        <Label>Technical</Label>
        <Card>{v.technical.length ? pairs(v.technical) : <Empty>No technical details yet.</Empty>}</Card>

        {v.emergency.length > 0 && (<><Label>Emergency info</Label><Card>{pairs(v.emergency)}</Card></>)}

        <Label>Venue contacts</Label>
        <Card>
          {v.contacts.length === 0 && <Empty>No contacts yet.</Empty>}
          {v.contacts.map((c, i) => (
            <Row key={i} icon="user" title={c.name} sub={[c.role, c.phone ?? c.email].filter(Boolean).join(" · ")}
              onPress={c.phone ? () => callNumber(c.phone!) : c.email ? () => Linking.openURL(`mailto:${c.email}`).catch(() => null) : undefined} />
          ))}
        </Card>

        <Label>Documents</Label>
        <Card>
          {v.documents.length === 0 && <Empty>None shared for crew.</Empty>}
          {v.documents.map((d) => <Row key={d.id} icon="paperclip" title={d.name} sub={opening === d.id ? "Opening…" : "Open"} onPress={() => open(d)} />)}
          {error && <ErrorText>{error}</ErrorText>}
        </Card>
      </Body>
    </>
  );
}
